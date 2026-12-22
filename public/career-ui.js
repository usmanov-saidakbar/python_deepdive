// Your path to Strong Middle: Junior → Middle → Strong Middle, with the days left
// if you finish each day's checklist. There is no placement survey: everyone
// starts on the Junior path and recorded work moves them along it.
// The estimates replay the daily plan forward (CareerPlan.forecast), which takes a
// few hundred milliseconds, so they run in a worker; the card keeps the last
// result until the new one arrives, and unchanged inputs are not recomputed.
const careerForecast={key:'',report:null,error:'',worker:undefined,pending:0};
function careerForecastInputs(){
  const problems=plan.problems.map(p=>({id:p.id,platform:p.platform,track:p.track,topic:p.topic,difficulty:p.difficulty,skills:p.skills,minutes:p.minutes,careerStage:p.careerStage,sortKey:p.sortKey}));
  const {notes,...rest}=progress;
  return {catalog,problems,progress:trackPlan?{...rest,track:trackPlan}:rest,state:competenceState,today:todayIso()};
}
function requestCareerForecast(){
  const inputs=careerForecastInputs();const s=inputs.state;
  const key=JSON.stringify([inputs.today,inputs.problems.length,inputs.progress,s.domains,s.labs,s.projects,s.attempts,s.activity]);
  if(key===careerForecast.key)return;
  careerForecast.key=key;careerForecast.error='';const id=++careerForecast.pending;
  const done=(report,error)=>{if(id!==careerForecast.pending)return;careerForecast.report=report;careerForecast.error=error||'';const el=document.getElementById('career-path');if(el)drawCareerPath(el);};
  if(careerForecast.worker===undefined){try{careerForecast.worker=typeof Worker==='function'?new Worker('forecast-worker.js'):null;}catch{careerForecast.worker=null;}
    careerForecast.worker?.addEventListener('message',e=>careerForecast.onmessage?.(e.data));
    // If the worker cannot start, compute on the page instead of waiting forever.
    careerForecast.worker?.addEventListener('error',()=>{careerForecast.worker=null;careerForecast.key='';renderCareerPath();});}
  if(careerForecast.worker){careerForecast.onmessage=m=>{if(m.id===id)done(m.report,m.error);};careerForecast.worker.postMessage({id,...inputs});}
  else setTimeout(()=>{try{done(CareerPlan.estimates(inputs.catalog,inputs.progress,inputs.state,inputs.today,inputs.problems));}catch(e){done(null,e.message);}},0);
}
function renderCareerPath(){
  const el=document.getElementById('career-path');if(!el)return;
  if(competenceState?.levels)requestCareerForecast();
  drawCareerPath(el);
}
// Share of a level's topics and problems already done (topics count at Can explain).
function levelCompletion(id,m){
  const level=competenceState?.levels?.tracks.find(t=>t.id==='data-engineering')?.levels.find(l=>l.id===id);
  if(!level||!m||m.topicsLeft===null)return null;
  const scope=CareerPlan.levelScope(catalog,plan.problems,level);
  const total=scope.topics.length+scope.problems.length;
  return total?Math.max(0,Math.min(1,1-(m.topicsLeft+m.problemsLeft)/total)):1;
}
function drawCareerPath(el){
  const report=careerForecast.report,profile=progress.profile;
  const shortDate=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const years=Math.round((report?.horizon||1826)/365);
  const perWeek=Number(profile.daysPerWeek)||5;
  el.innerHTML=`<div class="path-head"><h2>Your path to Strong Middle</h2><span class="path-meta">${perWeek} study days a week · days left if you finish each day’s checklist · <a href="#settings">Change</a></span></div><div class="path-steps"></div>`;
  const row=el.querySelector('.path-steps');
  [['junior','Junior'],['middle','Middle'],['strong-middle','Strong Middle']].forEach(([id,title],index)=>{
    const m=report?.milestones.find(x=>x.id===id);
    const reached=m?.days===0;
    const step=document.createElement('div');step.className='path-step'+(m?.next?' next':'')+(reached?' reached':'');
    const status=!competenceState?.levels?'—':careerForecast.error?'—':!m?'…':reached?'Reached':m.days===null?`${years}+ years`:`${m.days} day${m.days===1?'':'s'}`;
    const lines=[];
    if(!competenceState?.levels)lines.push('Estimate available when checkpoints load');
    else if(careerForecast.error)lines.push('Estimate unavailable right now');
    else if(!m)lines.push('Calculating…');
    else if(!reached){
      if(m.date)lines.push(`By ${shortDate(m.date)}`);
      lines.push(`${m.topicsLeft} topic${m.topicsLeft===1?'':'s'} · ${m.problemsLeft} problem${m.problemsLeft===1?'':'s'} left`);
      if(report.recentPace!==null)lines.push(report.recentPace>0?`At your recent pace: ${m.recentDays===null?`${years}+ years`:`${m.recentDays} days`}`:'No finished checklists in the last two weeks yet.');
    }else if(m.earned)lines.push('Requirements met');
    const pct=levelCompletion(id,m);
    step.innerHTML=`<div class="path-step-top"><span class="path-dot">${reached?'✓':index+1}</span><strong>${title}</strong>${m?.next?'<span class="pill">Now</span>':''}</div><div class="path-status">${escapeHtml(status)}</div>${lines.map(l=>`<small>${escapeHtml(l)}</small>`).join('')}${pct===null?'':`<div class="path-bar" role="progressbar" aria-label="${title} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct*100)}"><span style="width:${Math.round(pct*100)}%"></span></div>`}`;
    row.appendChild(step);
  });
  // The data engineering track runs alongside the levels: one step per study day, the Data Warehouse roadmap, then
  // the Spark course, then Zillacode, then the Databricks roadmap, then the Web APIs roadmap.
  if(trackPlan){
    const total=trackPlan.days.length,left=TrackPlan.left(trackPlan,progress.checked),r=report?.roadmap;
    const finished=left===0;
    const step=document.createElement('div');step.className='path-step track-step'+(finished?' reached':'');
    const status=finished?'Done':careerForecast.error?'—':!r?'…':r.days===null?`${years}+ years`:`${r.days} day${r.days===1?'':'s'}`;
    const lines=[];
    if(!finished&&r){
      if(r.date)lines.push(`By ${shortDate(r.date)}`);
      const zillacodeLeft=trackSources.zillacode.problems.filter(p=>!progress.checked[TrackPlan.problemKey(p.number)]).length;
      const parts=[['blockm',`Data Warehouse: ${TrackPlan.left(trackPlan,progress.checked,'blockm')} of ${TrackPlan.total(trackPlan,'blockm')} days left`],
        ['spark',`Spark course: ${TrackPlan.left(trackPlan,progress.checked,'spark')} of ${TrackPlan.total(trackPlan,'spark')} days left`],
        ['zillacode',`Zillacode: ${zillacodeLeft} of ${trackSources.zillacode.problems.length} problems left`],
        ['databricks',`Databricks: ${TrackPlan.left(trackPlan,progress.checked,'databricks')} of ${TrackPlan.total(trackPlan,'databricks')} days left`],
        ['apis',`Web APIs: ${TrackPlan.left(trackPlan,progress.checked,'apis')} of ${TrackPlan.total(trackPlan,'apis')} days left`]];
      for(const [part,text] of parts){const p=r.parts?.[part];lines.push(!p||!p.left?`${text.split(':')[0]}: done`:p.date?`${text}, by ${shortDate(p.date)}`:text);}
      if(report.recentPace>0&&r.recentDays!==null)lines.push(`At your recent pace: ${r.recentDays} days`);
    }else if(finished)lines.push('Data Warehouse, Spark course, Zillacode, Databricks and Web APIs done');
    const pct=Math.round((total-left)/total*100);
    step.innerHTML=`<div class="path-step-top"><span class="path-dot">${finished?'✓':'+'}</span><strong>Data Warehouse → Spark → Zillacode → Databricks → Web APIs</strong></div><div class="path-status">${escapeHtml(status)}</div>${lines.map(l=>`<small>${escapeHtml(l)}</small>`).join('')}<div class="path-bar" role="progressbar" aria-label="Data engineering track progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`;
    row.appendChild(step);
  }
  const detail=document.createElement('details');detail.className='level-details';detail.innerHTML='<summary>How the estimates work</summary><p>Each study day has one big topic (an hour or more) or two small ones, plus four problems; due re-solves take at most two of the four. The data engineering track adds one step to each study day until it is done: the Data Warehouse roadmap of the Innowise course (31 days, 7 hours each after a 90-minute setup day), then the Spark course (15 days, 1 to 4 hours each), then Zillacode (52 problems, four a day, easiest first), then the Databricks roadmap (15 days, 4 to 7 hours each), then the Web APIs roadmap (13 days, 6 to 7 hours each). It runs alongside the levels and does not move them. We follow that plan forward, one study day at a time, at your study days per week, and assume every task is finished: each topic’s Learn, Apply and Explain sessions, every problem of the level and the re-solves that bring problems back, and checks, labs and project reviews that pass the first time (projects get an hour each study day).</p><p>The real rules apply: a second knowledge check at least 7 days after the first, checks older than 90 days taken again, and projects in order (about 35, 60, 60 and 80 hours). A level is reached when its requirements are met and all its topics and problems are done. Recent pace replays the same plan at the share of checklists you actually finished over the last two weeks.</p><p>Junior: a tested Python/SQL pipeline. Middle: independent delivery and operations. Strong Middle: reliable distributed delivery, recovery and a defended capstone. These are learning benchmarks, not a job-level certification.</p>';
  el.appendChild(detail);
}
