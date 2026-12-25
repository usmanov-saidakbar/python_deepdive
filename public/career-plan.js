(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./prep-engine'),require('./level-rules'),require('./deadline-plan'),require('./track-plan'));else root.CareerPlan=factory(root.PrepEngine,root.LevelRules,root.DeadlinePlan,root.TrackPlan);})(globalThis,function(engine,rules,deadlines,trackPlan){
  function phase(state){return state?.levels?.tracks.find(t=>t.id==='data-engineering')?.levels.find(l=>!l.earned)?.id||'strong-middle';}
  const DAY_MS=86400000;
  const between=(v,min,max,fallback)=>Math.max(min,Math.min(max,Number.isFinite(Number(v))&&Number(v)>0?Number(v):fallback));
  // Authored build effort per reviewed project, in hours.
  const PROJECT_HOURS={warehouse:35,batch:60,events:60,'northbank-defense':80};
  const solved=log=>(log||[]).some(e=>e?.[1]==='ok'||e?.[1]==='easy');

  // Planning profile for a level goal: topics of unmet requirements (plus any
  // extra topics) get priority, and the target never hides an advanced topic
  // that a check requires.
  function goalProgress(progress,level,areas,levelOf,extraSkills=[]){
    const prepared=progress;
    const skills=[...new Set([...level.requirements.filter(r=>!r.passed).flatMap(r=>r.skills||[]),...extraSkills])];
    const target=Math.max(Number(progress.profile?.target)||2,level.stage,...skills.map(id=>levelOf(id)||1));
    return {...prepared,profile:{...prepared.profile,target,focusAreas:areas,prioritySkills:skills,requiredSkills:skills}};
  }

  // A project checkpoint is open-ended work: it gets one hour on each study day
  // until its authored hours are spent.
  const PROJECT_BLOCK_MINUTES=60;
  // One day's checklist: the daily topics and four problems (PrepEngine.dailyPlan),
  // plus the level's next checkpoint once its topics are familiar. Today's
  // checklist and the forecast both use this, so the forecast follows the plan you see.
  //
  // A deadline project (DeadlinePlan) comes first: while it has work left and its
  // deadline hasn't passed, the day is that project's tasks and nothing else.
  //
  // Otherwise, while the data engineering track (TrackPlan, passed as planning.track: AWS, Data
  // Warehouse, Spark, Zillacode, Databricks and Web APIs, in the order of TrackPlan.PARTS) has
  // unfinished days, the next one is added after the topic and the problems.
  function deadlineTask(p,t){
    return {type:'deadline',projectId:p.id,taskId:t.id,minutes:t.minutes,
      reason:`${p.short} comes first: due ${p.dueText}. The regular plan resumes when it is done.`};
  }
  function dayPlan(catalog,problems,planning,proposed,today){
    const project=deadlines?.tasksFor(planning,today);
    if(project){
      const p=project.project;
      const tasks=project.tasks.map(t=>deadlineTask(p,t));
      return {tasks,minutes:tasks.reduce((n,t)=>n+t.minutes,0),dueCount:0,needs:[],project:p.id};
    }
    const base=engine.dailyPlan(catalog,problems,planning,today);
    const action=readyForCheck(proposed,catalog,planning,problems,today)?proposed:null;
    let plan=base;
    if(action){
      const minutes=action.kind==='project'?PROJECT_BLOCK_MINUTES:Number(action.minutes)||15;
      const tasks=[{type:'checkpoint',action,minutes,reason:action.reason},...base.tasks];
      plan={...base,tasks,minutes:base.minutes+minutes};
    }
    const day=trackPlan?.nextDay(planning.track,planning.checked);
    return day?{...plan,tasks:[...plan.tasks,trackTask(day)],minutes:plan.minutes+day.minutes}:plan;
  }
  // Why a track day is in the plan, by its part.
  const TRACK_REASONS={
    awsBasics:'The basics of AWS, Terraform, Iceberg, Glue, DMS, zero-ETL and Azure DevOps come first in the data engineering track: a setup day and 8 days, one per study day. Then the Data Warehouse roadmap, because it is graded.',
    blockm:'The Data Warehouse module of the Innowise course comes right after the AWS basics: one Data Warehouse roadmap day per study day. Then AWS in depth, the Spark course, Zillacode, Production, Databricks and Web APIs.',
    aws:'After the Data Warehouse roadmap: AWS in depth and its capstone, one AWS roadmap day per study day. Then the Spark course, Zillacode, Production, Databricks and Web APIs.',
    spark:'After the AWS and Data Warehouse roadmaps: one Spark course day per study day, then Zillacode, then the Production, Databricks and Web APIs roadmaps.',
    zillacode:'After the Spark course: four Zillacode problems a day, easiest first, then the Production, Databricks and Web APIs roadmaps.',
    production:'After the Spark course and Zillacode: one Production roadmap day per study day. Airflow on call, ClickHouse, Kafka, streaming, data quality, Kubernetes and a migration: what job posts ask of a strong middle engineer. Then the Databricks and Web APIs roadmaps.',
    databricks:'After the Production roadmap: one Databricks roadmap day per study day, then the Web APIs roadmap.',
    apis:'The last part of the data engineering track: one Web APIs roadmap day per study day.',
  };
  function trackTask(day){
    return {type:'track',track:day.track,dayKey:day.key,label:day.label,title:day.title,minutes:day.minutes,
      ...(day.problems?{problems:[...day.problems]}:{}),reason:TRACK_REASONS[trackPlan.partOf(day)]};
  }

  // A data engineering level's content: its topics (catalog level up to the
  // level's stage, plus every topic its checks and projects use) and every
  // problem built only on those topics.
  function levelScope(catalog,problems,level){
    const required=new Set(level.requirements.flatMap(r=>r.skills||[]));
    const topics=catalog.skills.filter(s=>s.level<=level.stage||required.has(s.id)).map(s=>s.id);
    const inScope=new Set(topics);
    return {topics,problems:problems.filter(p=>!p.past&&p.skills?.length&&p.skills.every(id=>inScope.has(id))&&(!p.careerStage||p.careerStage<=level.stage))};
  }

  // Days until each data engineering level is reached, found by following the
  // daily plan forward and completing every task on every study day:
  //  - every topic of the level is studied in sessions of its own: Learn (its
  //    lessons and reading), then Apply and Explain;
  //  - every problem of the level is solved once, and every review the
  //    scheduler brings back is done (rated "Solved"), four problems a day;
  //  - checks, labs and project reviews pass first time, with the server's
  //    rules: a second check 7+ days after the first, evidence older than 90
  //    days re-checked, labs on distinct variants, projects in order (one hour
  //    of project work per study day).
  // Returns per level the calendar days from today (null: not within the
  // horizon) and today's remaining topics and problems.
  function forecast(catalog,problems,progress,state,today,options={}){
    const track=state?.levels?.tracks?.find(t=>t.id==='data-engineering');
    if(!track||!state.policy)return null;
    const perWeek=Math.min(7,between(options.daysPerWeek??progress.profile?.daysPerWeek,0.05,7,5));
    const horizon=options.horizon||1826;
    const policy=state.policy,fresh=policy.freshDays*DAY_MS,gap=policy.retentionDays*DAY_MS;
    const levelOf=new Map(catalog.skills.map(s=>[s.id,s.level]));
    const pool=[...problems];
    const prog={...progress,log:{...progress.log},lessons:{...progress.lessons},skills:{...progress.skills},checked:{...progress.checked}};
    const sim={serverTime:state.serverTime,policy,domains:state.domains.map(d=>({...d})),labs:state.labs.map(l=>({...l})),projects:state.projects.map(p=>({...p}))};
    // Domain evidence: real passed checks (3/3, unassisted) from recent attempts,
    // then simulated ones. Untouched domains keep their real status until it ages out.
    const real=new Map(state.domains.map(d=>[d.id,{...d}])),passes=new Map(),realUntil=new Map(),touched=new Set();
    for(const d of state.domains){
      const own=(state.attempts||[]).filter(a=>a.kind==='quiz'&&a.domainId===d.id);
      const days=own.filter(a=>a.passed&&!a.assisted).map(a=>a.completedAt).sort((a,b)=>a-b);
      while(days.length<(d.passes||0))days.push(state.serverTime);
      passes.set(d.id,days);
      realUntil.set(d.id,Math.max(state.serverTime,...own.map(a=>a.completedAt))+fresh);
    }
    function updateEvidence(now){
      for(const d of sim.domains){
        if(!touched.has(d.id)&&now<=realUntil.get(d.id)){Object.assign(d,real.get(d.id));continue;}
        const ps=passes.get(d.id).filter(t=>t<=now&&now-t<=fresh),n=ps.length;
        const retention=n>=2&&ps[n-1]-ps[0]>=gap;
        Object.assign(d,{correct:Math.min(6,3*n),distinct:Math.min(6,3*n),accuracy:n?1:0,knowledgePass:n>=2,retention,fresh:n>0,passes:n,wrongSkills:[],nextCheckAt:n&&!retention?ps[0]+gap:null});
        d.passed=d.knowledgePass&&retention;
      }
      for(const p of sim.projects){p.unlocked=p.requires.every(id=>sim.projects.find(x=>x.id===id)?.passed);if(!p.unlocked)p.passed=false;}
    }
    const scopes=new Map(track.levels.map(l=>[l.id,levelScope(catalog,problems,l)]));
    const reached=new Map(),start=new Map(),projectLeft=new Map();
    let lastOffset=0,roadmapStart=null,roadmapEnd=null;
    const partStart={},partEnd={};
    for(let k=0;;k++){
      const offset=Math.floor(k*7/perWeek);
      const date=engine.addDays(today,offset),now=k?(engine.dayNumber(date)+0.5)*DAY_MS:state.serverTime;
      sim.serverTime=now;updateEvidence(now);
      const levels=rules.learningLevels(sim).tracks.find(t=>t.id==='data-engineering').levels;
      const evidence=engine.knowledge(catalog.skills,pool,prog,date);
      const left=id=>{const s=scopes.get(id);return {topics:s.topics.filter(t=>(evidence.get(t)?.level||0)<3),problems:s.problems.filter(p=>!solved(prog.log[p.id]))};};
      if(!k){
        for(const l of levels){const r=left(l.id);start.set(l.id,{topics:r.topics.length,problems:r.problems.length});}
        roadmapStart=trackPlan?.left(prog.track,prog.checked)||0;
        for(const part of trackPlan?.PARTS||[])partStart[part]=trackPlan.left(prog.track,prog.checked,part);
      }
      for(const l of levels){if(reached.has(l.id))continue;const r=left(l.id);if(l.earned&&!r.topics.length&&!r.problems.length)reached.set(l.id,k?lastOffset:0);else break;}
      // The track's days run alongside the levels: keep planning until they are done too.
      const roadmapLeft=trackPlan?.left(prog.track,prog.checked)||0;
      if((reached.size===levels.length&&!roadmapLeft)||offset>horizon)break;
      const goal=levels.find(l=>!reached.has(l.id))||levels[levels.length-1],r=left(goal.id);
      // Plan toward the whole level: its unfinished topics and problems stay in scope.
      const planning=goalProgress(prog,goal,track.areas,id=>levelOf.get(id),[...r.topics,...r.problems.flatMap(p=>p.skills)]);
      const plan=dayPlan(catalog,pool,planning,goal.nextAction,date);
      for(const t of plan.tasks){
        if(t.type==='deadline'){prog.checked[taskKey(date,t)]={done:true,on:date};continue;}
        if(t.type==='track'){
          trackPlan.markDone(prog.checked,t,{done:true,on:date});
          const part=trackPlan.partOf(t);
          if(partEnd[part]===undefined&&!trackPlan.left(prog.track,prog.checked,part))partEnd[part]=offset;
          if(!trackPlan.left(prog.track,prog.checked))roadmapEnd=offset;
          continue;
        }
        if(t.type==='checkpoint'){
          const a=t.action;
          if(a.kind==='check'){passes.get(a.domainId).push(now);touched.add(a.domainId);}
          else if(a.kind==='lab'){const l=sim.labs.find(l=>l.id===a.labId);l.passes++;l.passed=l.passes>=policy.labPasses;}
          else if(a.kind==='project'){const rest=(projectLeft.get(a.projectId)??(PROJECT_HOURS[a.projectId]||40)*60)-t.minutes;projectLeft.set(a.projectId,rest);if(rest<=0)sim.projects.find(p=>p.id===a.projectId).passed=true;}
        }else if(t.type==='learn'){
          // As on Today: finishing a session marks its lessons done and records the stage reached.
          for(const l of t.lessons||[])prog.lessons[l.id]={status:'done',date,dirty:true};
          const level=evidence.get(t.skill.id)?.level||0;
          prog.skills[t.skill.id]={level:t.revisit?level:Math.max(level,t.stage),date};
        }else if(t.problem){
          const id=t.problem.id;
          const log=(prog.log[id]||[]).filter(e=>e[0]!==date),shown=engine.state(log,t.problem.difficulty,date).due;
          log.push(shown?[date,'ok',null,shown]:[date,'ok']);prog.log[id]=log;
          if(t.type==='apply'&&!pool.some(p=>p.id===id))pool.push(t.problem);
        }
      }
      lastOffset=offset;
    }
    // The track: its unfinished days now, and the calendar day the last one is planned, in all and per
    // part (TrackPlan.PARTS; days 0 for a part already finished).
    const parts=Object.fromEntries(Object.entries(partStart).map(([part,left])=>[part,{left,days:left?partEnd[part]??null:0}]));
    const roadmap=roadmapStart?{left:roadmapStart,days:roadmapEnd,parts}:null;
    return {levels:track.levels.map(l=>({id:l.id,days:reached.has(l.id)?reached.get(l.id):null,...start.get(l.id)})),roadmap,daysPerWeek:perWeek,horizon};
  }

  // Is a saved checklist task finished? Shared by the pace estimate and Today.
  // A project task is done once, whichever day it was planned for.
  // A track task's key is its day's mark ("spark:d3", "databricks:d3"); a Zillacode set is done when
  // its problems are ticked (TrackPlan.isDone). Old saved plans have "databricks" tasks keyed "d3".
  function taskKey(date,t){return t.type==='deadline'?`deadline:${t.projectId}:${t.taskId}`:t.type==='track'?t.dayKey:t.type==='databricks'?'databricks:'+t.dayKey:`routine:${date}:${t.type}:${t.action?.id||t.lessonId||t.skillId||t.problemId}`;}
  function estimates(catalog,progress,state,today,problems=catalog.problems){
    const days=Math.round(between(progress.profile?.daysPerWeek,1,7,5));
    // Recent pace needs a week of history: days since the first saved checklist.
    const first=Object.keys(progress.routines||{}).filter(d=>Number.isFinite(engine.dayNumber(d))).sort()[0];
    const elapsed=first?engine.dayNumber(today)-engine.dayNumber(first):0;
    const window=Math.min(14,Math.max(0,elapsed));let finishedDays=0;
    // Scored checks finished on a date ("check:<domain>", "lab:<lab>"), by local calendar day.
    const checks=new Map();
    for(const a of state?.activity||[]){
      const d=new Date(a.completedAt),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      const id=a.kind==='lab'?'lab:'+a.labId:a.domainId?'check:'+a.domainId:'diagnostic';
      if(!checks.has(date))checks.set(date,new Set());checks.get(date).add(id);
    }
    if(window>=7)for(const [date,routine]of Object.entries(progress.routines||{})){
      const age=engine.dayNumber(today)-engine.dayNumber(date);if(age<1||age>window)continue;
      let planned=0,done=0;
      for(const t of routine.tasks||[]){
        // The track runs alongside the levels; it doesn't count toward the pace that reaches them.
        if(t.type==='track'||t.type==='databricks')continue;
        const minutes=Math.max(0,Number(t.minutes)||0);planned+=minutes;
        // Any rating completes a problem (as on Today), including "Needed help": the time was spent.
        const checked=progress.checked?.[taskKey(date,t)]||t.lessonId&&progress.lessons?.[t.lessonId]?.status==='done'&&progress.lessons[t.lessonId].date===date||t.problemId&&(progress.log?.[t.problemId]||[]).some(e=>e[0]===date)
          ||t.action&&checks.get(date)?.has(t.action.id);
        if(checked)done+=minutes;
      }
      // Each day counts the share of its own checklist that was finished.
      if(planned>0)finishedDays+=done/planned;
    }
    // Recent pace: finished checklists per calendar day (1 = every day).
    const recent=window>=7?finishedDays/window:null;
    const planned=forecast(catalog,problems,progress,state,today,{daysPerWeek:days});
    // Recent pace keeps the same daily plan and changes how often it happens.
    const pace=recent>0?forecast(catalog,problems,progress,state,today,{daysPerWeek:Math.min(7,7*recent)}):null;
    const tracks=state?.levels?.tracks.find(t=>t.id==='data-engineering');
    const milestones=[{id:'junior',title:'Junior'},{id:'middle',title:'Middle'},{id:'strong-middle',title:'Strong Middle'}].map(m=>{
      const level=tracks?.levels.find(l=>l.id===m.id);
      const p=planned?.levels.find(l=>l.id===m.id),r=pace?.levels.find(l=>l.id===m.id);
      return {...m,earned:!!level?.earned,days:p?p.days:null,date:p&&p.days!==null?engine.addDays(today,p.days):null,topicsLeft:p?.topics??null,problemsLeft:p?.problems??null,
        recentDays:r?r.days:null,next:phase(state)===m.id};
    });
    // The track alongside the levels: days left, the date of its last day, and at the recent pace; the
    // same for each of its parts.
    const dated=r=>({left:r.left,days:r.days,date:r.days===null?null:engine.addDays(today,r.days)});
    const roadmap=planned?.roadmap?{...dated(planned.roadmap),recentDays:pace?.roadmap?pace.roadmap.days:null,
      parts:Object.fromEntries(Object.entries(planned.roadmap.parts).map(([part,r])=>[part,dated(r)]))}:null;
    return {days,window,recentPace:recent,horizon:planned?.horizon??null,milestones,roadmap};
  }
  function readyForCheck(action,catalog,progress,problems,today){
    if(!action||action.kind==='wait'||action.kind==='maintenance')return false;
    const evidence=engine.knowledge(catalog.skills,problems,progress,today);
    const skills=action.skills||[];
    return skills.length>0&&skills.every(id=>evidence.get(id)?.level>=1);
  }
  return {phase,goalProgress,dayPlan,deadlineTask,trackTask,levelScope,forecast,estimates,readyForCheck,taskKey,PROJECT_BLOCK_MINUTES};
});
