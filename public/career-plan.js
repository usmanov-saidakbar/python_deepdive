(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./prep-engine'));else root.CareerPlan=factory(root.PrepEngine);})(globalThis,function(engine){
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
  function estimates(catalog,progress,state,today){
    const minutes=Math.max(15,Math.min(180,Number(progress.profile?.minutes)||60));
    const days=Math.max(1,Math.min(7,Number(progress.profile?.daysPerWeek)||5));
    const configured=minutes*days/7;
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
    const familiar=new Set(baselineSkills(onboarding));
    const knowledge=engine.knowledge(catalog.skills,[],effectiveProgress(progress),today);
    const tracks=state?.levels?.tracks.find(t=>t.id==='data-engineering');
    const projects=[['warehouse',35],['batch',60],['events',60],['northbank-defense',80]];
    const milestones=[{id:'junior',title:'Junior',stage:1,projects:1},{id:'middle',title:'Middle',stage:2,projects:2},{id:'strong-middle',title:'Strong Middle',stage:3,projects:4}].map(m=>{
      const level=tracks?.levels.find(l=>l.id===m.id);
      const required=new Set(level?.requirements.flatMap(r=>r.skills||[])||[]);
      const skills=catalog.skills.filter(s=>s.level<=m.stage||required.has(s.id));
      let hours=0;
      for(const s of skills){
        const k=knowledge.get(s.id);const effort=({1:12,2:22,3:32})[s.level]||22;
        let credit=familiar.has(s.id)?0.15:0;
        if(k.total)credit=Math.max(credit,Math.min(0.4,k.watched.length/k.total*0.4));
        if(k.level>=1)credit=Math.max(credit,0.2);
        const domain=state?.domains.find(d=>d.skills.includes(s.id));
        if(domain?.knowledgePass)credit=Math.max(credit,0.6);
        if(domain?.passed)credit=0.8;
        hours+=effort*(1-credit);
      }
      for(const [id,effort]of projects.slice(0,m.projects))if(!state?.projects.find(p=>p.id===id)?.passed)hours+=effort;
      const earned=!!level?.earned;if(earned)hours=0;
      const range=rate=>rate>0?{low:earned?0:Math.ceil(hours*60/rate),high:earned?0:Math.ceil(hours*1.6*60/rate)}:null;
      return {...m,earned,hours:Math.ceil(hours),planned:range(configured),recent:recent===null?null:range(recent),next:phase(state)===m.id};
    });
    return {minutes,days,window,recentMinutes:recent,milestones};
  }
  function readyForCheck(action,catalog,progress,problems,today){
    if(!action||action.kind==='wait'||action.kind==='maintenance')return false;
    const evidence=engine.knowledge(catalog.skills,problems,effectiveProgress(progress),today);
    const skills=action.skills||[];
    return skills.length>0&&skills.every(id=>evidence.get(id)?.level>=1);
  }
  return {questions,baselineSkills,effectiveProgress,phase,estimates,readyForCheck};
});
