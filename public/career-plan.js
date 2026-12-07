(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./prep-engine'),require('./level-rules'));else root.CareerPlan=factory(root.PrepEngine,root.LevelRules);})(globalThis,function(engine,rules){
  const questions=[
    {id:'python',prompt:'Python: what does sum([2, 3, 4]) return?',choices:['9','234','3',"I don’t know yet"],answer:0,skill:'python-core'},
    {id:'sql',prompt:'SQL: which clause filters individual rows before grouping?',choices:['ORDER BY','WHERE','HAVING',"I don’t know yet"],answer:1,skill:'sql-basics'},
    {id:'quality',prompt:'A source sends the same order twice. What should a daily revenue pipeline do?',choices:['Count both rows','Keep the larger amount','Use an order identifier to avoid double counting',"I don’t know yet"],answer:2,skill:'data-quality'},
    {id:'python-mutable',prompt:'Python: b = a copies a list reference. What happens when b.append(4) runs?',choices:['a changes too','Only b changes','Both lists become empty',"I don’t know yet"],answer:0,skill:'python-memory'},
    {id:'python-generator',prompt:'Which approach keeps memory bounded for a large text file?',choices:['Read all lines into one list','Process one line at a time','Make a second copy first',"I don’t know yet"],answer:1,skill:'python-iterators'},
    {id:'python-default',prompt:'Why can a default list argument keep values from earlier calls?',choices:['Python recreates all defaults per call','Lists cannot be passed to functions','The default object is created when the function is defined',"I don’t know yet"],answer:2,skill:'python-parameters'},
    {id:'sql-null',prompt:'Which SQL condition finds a missing value?',choices:['value = NULL','value IS NULL','value = 0',"I don’t know yet"],answer:1,skill:'sql-basics'},
    {id:'sql-join',prompt:'One customer has three orders. A join from that customer to their orders normally produces how many rows?',choices:['1','2','3',"I don’t know yet"],answer:2,skill:'sql-basics'},
    {id:'sql-window',prompt:'Which SQL feature can number rows within each customer without collapsing the rows?',choices:['ROW_NUMBER with PARTITION BY','GROUP BY alone','SELECT DISTINCT alone',"I don’t know yet"],answer:0,skill:'sql-windows'},
    {id:'spark-lazy',prompt:'In Spark, when is a chain of lazy transformations normally executed?',choices:['When each line is typed','When an action requests a result','Only when the driver stops',"I don’t know yet"],answer:1,skill:'spark-dataframes'},
    {id:'pipeline-retry',prompt:'A daily pipeline is retried. What should an idempotent load do?',choices:['Append the same rows again','Delete all past data','Produce the same intended target state',"I don’t know yet"],answer:2,skill:'orchestration'},
    {id:'testing',prompt:'Which small test set is useful for a data transform?',choices:['Only one normal row','Normal rows, empty input, duplicates and nulls','Only the biggest available file',"I don’t know yet"],answer:1,skill:'python-testing'},
  ];
  const topics={python:['python-core','python-parameters'],sql:['sql-basics','sql-windows'],spark:['spark-dataframes']};
  function baselineSkills(b){
    const result=[];
    const groups=new Map();
    for(const q of questions){if(!Number.isInteger(b?.answers?.[q.id]))continue;const g=groups.get(q.skill)||{total:0,correct:0};g.total++;if(b.answers[q.id]===q.answer)g.correct++;groups.set(q.skill,g);}
    for(const [skill,g]of groups)if(g.correct/g.total>=0.75)result.push(skill);
    // Old surveys may contain only three answers; use untested self-reports provisionally.
    for(const [key,skills]of Object.entries(topics))if(Number(b?.[key])===2)for(const skill of skills)if(!groups.has(skill))result.push(skill);
    return [...new Set(result)];
  }
  function phase(state){return state?.levels?.tracks.find(t=>t.id==='data-engineering')?.levels.find(l=>!l.earned)?.id||'strong-middle';}
  function effectiveProgress(progress){
    const b=progress.profile?.onboarding;
    return {...progress,baselineFamiliarity:b?.version===1?baselineSkills(b):[]};
  }
  const DAY_MS=86400000;
  const between=(v,min,max,fallback)=>Math.max(min,Math.min(max,Number.isFinite(Number(v))&&Number(v)>0?Number(v):fallback));
  // Authored build effort per reviewed project, in hours.
  const PROJECT_HOURS={warehouse:35,batch:60,events:60,'northbank-defense':80};
  const solved=log=>(log||[]).some(e=>e?.[1]==='ok'||e?.[1]==='easy');

  // Planning profile for a level goal: topics of unmet requirements (plus any
  // extra topics) get priority, and the target never hides an advanced topic
  // that a check requires.
  function goalProgress(progress,level,areas,levelOf,extraSkills=[]){
    const prepared=effectiveProgress(progress);
    const skills=[...new Set([...level.requirements.filter(r=>!r.passed).flatMap(r=>r.skills||[]),...extraSkills])];
    const target=Math.max(Number(progress.profile?.target)||2,level.stage,...skills.map(id=>levelOf(id)||1));
    return {...prepared,profile:{...prepared.profile,target,focusAreas:areas,prioritySkills:skills,requiredSkills:skills}};
  }

  // One day's checklist: the level's next checkpoint (once its topics are
  // familiar) plus the learning plan for the minutes left. Today's checklist and
  // the forecast both use this, so the forecast follows the plan you see.
  function dayPlan(catalog,problems,planning,proposed,today){
    const budget=between(planning.profile?.minutes,15,180,60);
    const action=readyForCheck(proposed,catalog,planning,problems,today)?proposed:null;
    if(!action)return engine.dailyPlan(catalog,problems,planning,today);
    const checkMinutes=Math.min(budget,action.minutes);
    const tasks=[{type:'checkpoint',action,minutes:checkMinutes,reason:action.reason}];
    let remaining=budget-checkMinutes;
    if(remaining>=10){
      const base=engine.dailyPlan(catalog,problems,planning,today,{budget:remaining});
      for(const t of base.tasks){if(remaining<5)break;const minutes=Math.min(t.minutes,remaining);tasks.push({...t,minutes});remaining-=minutes;}
    }
    // Project work is open-ended: it also gets the minutes nothing else uses,
    // instead of a fixed 30-minute block while the rest of the day stays empty.
    if(action.kind==='project'&&remaining>0){tasks[0]={...tasks[0],minutes:tasks[0].minutes+remaining};remaining=0;}
    return {budget,tasks,used:budget-remaining};
  }

  // A data engineering level's content: its topics (catalog level up to the
  // level's stage, plus every topic its checks and projects use) and every
  // problem built only on those topics.
  function levelScope(catalog,problems,level){
    const required=new Set(level.requirements.flatMap(r=>r.skills||[]));
    const topics=catalog.skills.filter(s=>s.level<=level.stage||required.has(s.id)).map(s=>s.id);
    const inScope=new Set(topics);
    return {topics,problems:problems.filter(p=>p.skills?.length&&p.skills.every(id=>inScope.has(id))&&(!p.careerStage||p.careerStage<=level.stage))};
  }

  // Days until each data engineering level is reached, found by following the
  // daily plan forward and completing every task on every study day:
  //  - every topic of the level is learned: its lessons, then "Understood",
  //    "Applied" and "Can explain" (one learning block each);
  //  - every problem of the level is solved once, and every review the
  //    scheduler brings back is done (rated "Solved");
  //  - checks, labs and project reviews pass first time, with the server's
  //    rules: a second check 7+ days after the first, evidence older than 90
  //    days re-checked, labs on distinct variants, projects in order.
  // Returns per level the calendar days from today (null: not within the
  // horizon) and today's remaining topics and problems.
  function forecast(catalog,problems,progress,state,today,options={}){
    const track=state?.levels?.tracks?.find(t=>t.id==='data-engineering');
    if(!track||!state.policy)return null;
    const minutes=between(options.minutes??progress.profile?.minutes,15,180,60);
    const perWeek=Math.min(7,between(options.daysPerWeek??progress.profile?.daysPerWeek,0.05,7,5));
    const horizon=options.horizon||1826;
    const policy=state.policy,fresh=policy.freshDays*DAY_MS,gap=policy.retentionDays*DAY_MS;
    const levelOf=new Map(catalog.skills.map(s=>[s.id,s.level]));
    const pool=[...problems];
    const prog={...progress,profile:{...progress.profile,minutes},log:{...progress.log},lessons:{...progress.lessons},skills:{...progress.skills}};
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
    const reached=new Map(),start=new Map(),projectLeft=new Map(),lessonSpent=new Map(),partial=new Map();
    let lastOffset=0;
    for(let k=0;;k++){
      const offset=Math.floor(k*7/perWeek);
      const date=engine.addDays(today,offset),now=k?(engine.dayNumber(date)+0.5)*DAY_MS:state.serverTime;
      sim.serverTime=now;updateEvidence(now);
      const levels=rules.learningLevels(sim).tracks.find(t=>t.id==='data-engineering').levels;
      const evidence=engine.knowledge(catalog.skills,pool,effectiveProgress(prog),date);
      const left=id=>{const s=scopes.get(id);return {topics:s.topics.filter(t=>(evidence.get(t)?.level||0)<3),problems:s.problems.filter(p=>!solved(prog.log[p.id]))};};
      if(!k)for(const l of levels){const r=left(l.id);start.set(l.id,{topics:r.topics.length,problems:r.problems.length});}
      for(const l of levels){if(reached.has(l.id))continue;const r=left(l.id);if(l.earned&&!r.topics.length&&!r.problems.length)reached.set(l.id,k?lastOffset:0);else break;}
      if(reached.size===levels.length||offset>horizon)break;
      const goal=levels.find(l=>!reached.has(l.id)),r=left(goal.id);
      // Plan toward the whole level: its unfinished topics and problems stay in scope.
      const planning=goalProgress(prog,goal,track.areas,id=>levelOf.get(id),[...r.topics,...r.problems.flatMap(p=>p.skills)]);
      const plan=dayPlan(catalog,pool,planning,goal.nextAction,date);
      for(const t of plan.tasks){
        if(t.type==='checkpoint'){
          const a=t.action;
          if(a.kind==='check'){passes.get(a.domainId).push(now);touched.add(a.domainId);}
          else if(a.kind==='lab'){const l=sim.labs.find(l=>l.id===a.labId);l.passes++;l.passed=l.passes>=policy.labPasses;}
          else if(a.kind==='project'){const rest=(projectLeft.get(a.projectId)??(PROJECT_HOURS[a.projectId]||40)*60)-t.minutes;projectLeft.set(a.projectId,rest);if(rest<=0)sim.projects.find(p=>p.id===a.projectId).passed=true;}
        }else if(t.type==='learn'){
          if(t.lesson&&!t.revisit){const spent=(lessonSpent.get(t.lesson.id)||0)+t.minutes;lessonSpent.set(t.lesson.id,spent);prog.lessons[t.lesson.id]={status:spent>=(t.lesson.minutes||20)?'done':'in_progress',date,dirty:true};}
          else if(!t.lesson)prog.skills[t.skill.id]={level:Math.min(3,(evidence.get(t.skill.id)?.level||0)+1),date};
        }else if(t.problem){
          const id=t.problem.id,full=t.problem.minutes||20;
          if(t.partial){const spent=(partial.get(id)||0)+t.minutes;partial.set(id,spent);if(spent<full)continue;}
          const log=(prog.log[id]||[]).filter(e=>e[0]!==date),shown=engine.state(log,t.problem.difficulty,date).due;
          log.push(shown?[date,'ok',null,shown]:[date,'ok']);prog.log[id]=log;
          if(t.type==='apply'&&!pool.some(p=>p.id===id))pool.push(t.problem);
        }
      }
      lastOffset=offset;
    }
    return {levels:track.levels.map(l=>({id:l.id,days:reached.has(l.id)?reached.get(l.id):null,...start.get(l.id)})),minutes,daysPerWeek:perWeek,horizon};
  }

  function estimates(catalog,progress,state,today,problems=catalog.problems){
    const minutes=between(progress.profile?.minutes,15,180,60);
    const days=Math.round(between(progress.profile?.daysPerWeek,1,7,5));
    const onboarding=progress.profile?.onboarding;
    const elapsed=onboarding?.date?engine.dayNumber(today)-engine.dayNumber(onboarding.date):0;
    const window=Math.min(14,Math.max(0,elapsed));let completedMinutes=0;
    // Scored checks finished on a date ("check:<domain>", "lab:<lab>"), by local calendar day.
    const checks=new Map();
    for(const a of state?.activity||[]){
      const d=new Date(a.completedAt),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      const id=a.kind==='lab'?'lab:'+a.labId:a.domainId?'check:'+a.domainId:'diagnostic';
      if(!checks.has(date))checks.set(date,new Set());checks.get(date).add(id);
    }
    if(window>=7)for(const [date,routine]of Object.entries(progress.routines||{})){
      const age=engine.dayNumber(today)-engine.dayNumber(date);if(age<1||age>window)continue;
      let daily=0;
      for(const t of routine.tasks||[]){
        const key=`routine:${date}:${t.type}:${t.action?.id||t.lessonId||t.skillId||t.problemId}`;
        // Any rating completes a problem (as on Today), including "Needed help": the time was spent.
        const checked=progress.checked?.[key]||t.lessonId&&progress.lessons?.[t.lessonId]?.status==='done'&&progress.lessons[t.lessonId].date===date||t.problemId&&(progress.log?.[t.problemId]||[]).some(e=>e[0]===date)
          ||t.action&&checks.get(date)?.has(t.action.id);
        if(checked)daily+=Math.max(0,Number(t.minutes)||0);
      }
      // A day can count at most the budget it was planned with.
      completedMinutes+=Math.min(Number(routine.budget)>0?Number(routine.budget):minutes,daily);
    }
    const recent=window>=7?completedMinutes/window:null;
    const planned=forecast(catalog,problems,progress,state,today,{minutes,daysPerWeek:days});
    // Recent pace keeps the same daily plan and changes how often it happens; a
    // pace above the planned daily minutes means longer days instead.
    let pace=null;
    if(recent>0){const perWeek=Math.min(7,7*recent/minutes);pace=forecast(catalog,problems,progress,state,today,{minutes:perWeek<7?minutes:between(recent,15,180,minutes),daysPerWeek:perWeek});}
    const tracks=state?.levels?.tracks.find(t=>t.id==='data-engineering');
    const milestones=[{id:'junior',title:'Junior'},{id:'middle',title:'Middle'},{id:'strong-middle',title:'Strong Middle'}].map(m=>{
      const level=tracks?.levels.find(l=>l.id===m.id);
      const p=planned?.levels.find(l=>l.id===m.id),r=pace?.levels.find(l=>l.id===m.id);
      return {...m,earned:!!level?.earned,days:p?p.days:null,date:p&&p.days!==null?engine.addDays(today,p.days):null,topicsLeft:p?.topics??null,problemsLeft:p?.problems??null,
        recentDays:r?r.days:null,next:phase(state)===m.id};
    });
    return {minutes,days,window,recentMinutes:recent,horizon:planned?.horizon??null,milestones};
  }
  function readyForCheck(action,catalog,progress,problems,today){
    if(!action||action.kind==='wait'||action.kind==='maintenance')return false;
    const evidence=engine.knowledge(catalog.skills,problems,effectiveProgress(progress),today);
    const skills=action.skills||[];
    return skills.length>0&&skills.every(id=>evidence.get(id)?.level>=1);
  }
  return {questions,baselineSkills,effectiveProgress,phase,goalProgress,dayPlan,levelScope,forecast,estimates,readyForCheck};
});
