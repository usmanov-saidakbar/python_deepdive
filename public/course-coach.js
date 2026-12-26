let currentView = 'today';
let courseSyncError = '';
let readerLessonId = '';
let courseSaveChain = Promise.resolve();
let restoredTarget = '';
function restoreViewTarget() {
  const id=location.hash.slice(1);
  if(id===restoredTarget || !(id.startsWith('skill-')||id.startsWith('source-')))return;
  const target=document.getElementById(id);if(!target)return;
  restoredTarget=id;
  if(id.startsWith('source-')){target.open=true;openSources.add(id.slice(7));}
  requestAnimationFrame(()=>target.scrollIntoView());
}
const VIEW_NAMES = { today:'Today', exercises:'Local exercises', settings:'Settings' };
function routeView() {
  const hash = location.hash.slice(1);
  // Older links (bookmarks, other pages) to the removed views land on the closest one.
  const aliases = { learning:'today', practice:'today', progress:'today', activity:'today', 'practice-library':'today', reviews:'today', 'daily-plan':'today', 'skill-path':'exercises', competence:'exercises', assessments:'exercises', sources:'exercises', growth:'settings' };
  const view = VIEW_NAMES[hash] ? hash : aliases[hash] || (hash.startsWith('skill-')||hash.startsWith('source-') ? 'exercises' : 'today');
  currentView = view;
  document.querySelectorAll('[data-panel]').forEach(p => p.hidden=p.dataset.panel!==view);
  document.querySelectorAll('[data-view]').forEach(a => { a.classList.toggle('active',a.dataset.view===view); if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current'); });
  document.getElementById('view-label').textContent=VIEW_NAMES[view];
  document.title=VIEW_NAMES[view]+' · SaidakbaR * LMS';
  if(hash.startsWith('source-')||hash.startsWith('skill-'))restoreViewTarget();
  else if(aliases[hash]&&document.getElementById(hash))requestAnimationFrame(()=>document.getElementById(hash).scrollIntoView());
  else window.scrollTo(0,0);
}
function showView(view) {
  if(location.hash!=='#'+view)location.hash=view;
  currentView=view;
  document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==view);
}
window.addEventListener('hashchange',routeView);
document.querySelectorAll('[data-jump]').forEach(b=>b.addEventListener('click',()=>document.getElementById(b.dataset.jump)?.scrollIntoView({behavior:'smooth',block:'start'})));
routeView();

async function loadCourseProgress() {
  courseSyncError='';
  if(!email){progress.courseProgress={};return;}
  try {
    const res=await fetch(`/api/progress/${encodeURIComponent(email)}`);
    if(!res.ok)throw new Error('Could not load course progress');
    const data=await res.json();
    progress.courseProgress=Object.fromEntries(Object.entries(data).filter(([,status])=>['done','in_progress','not_watched'].includes(status)));
  } catch { courseSyncError='Course sync is unavailable. Your saved lesson progress is still used.'; }
}
// The data engineering track is part of the daily plan (TrackPlan), in the order of TrackPlan.PARTS: the AWS roadmap
// (/api/aws-roadmap, ticked on aws.html; its basics come first and the rest after the Data Warehouse roadmap), the
// Data Warehouse roadmap (/api/block-m-roadmap, ticked on data-warehouse.html), the Spark course (/api/roadmap, ticked
// on the Spark roadmap page), Zillacode's problems (/api/zillacode-problems, ticked here on Today), the Production
// roadmap (/api/production-roadmap, ticked on production.html), the Databricks
// roadmap (/api/databricks-roadmap, ticked on the Databricks page) and the Web APIs roadmap (/api/apis-roadmap,
// ticked on apis.html). A day finished on its page is mirrored into progress.checked ("aws:d3", "blockm:d3",
// "spark:d3", "production:d3", "databricks:d3", "apis:d3"), which is what the planner and the forecast read.
const emptyTicks=()=>({aws:{},blockm:{},spark:{},production:{},databricks:{},apis:{}});
let trackSources={},trackPlan=null,trackTicks=emptyTicks();
// Questions on what was learned (RecallPlan): the bank, once the sources and every page's ticks have loaded. Without
// all ticks it stays null: a question must never be asked, or dropped from today's list, because a page failed to load.
let recallBank=null;
async function loadTrackPlan(){
  trackSources={};trackPlan=null;trackTicks=emptyTicks();recallBank=null;
  try{
    const get=url=>fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.json();});
    const [aws,blockm,spark,zillacode,production,databricks,apis]=await Promise.all([get('/api/aws-roadmap'),get('/api/block-m-roadmap'),get('/api/roadmap'),get('/api/zillacode-problems'),get('/api/production-roadmap'),get('/api/databricks-roadmap'),get('/api/apis-roadmap')]);
    // All or none: planning a later part because an earlier one did not load would skip it.
    if(!aws?.days?.length||!blockm?.days?.length||!spark?.length||!zillacode?.problems?.length||!production?.days?.length||!databricks?.days?.length||!apis?.days?.length)throw new Error('track');
    trackSources={aws,blockm,spark,zillacode,production,databricks,apis};trackPlan=TrackPlan.build(trackSources);
    if(email&&trackPlan){
      // Only mirror marks when a page's ticks really loaded: failing to load them must not clear a mark.
      const pages=[['aws','/api/aws-roadmap-progress/'],['blockm','/api/block-m-roadmap-progress/'],['spark','/api/roadmap-progress/'],['production','/api/production-roadmap-progress/'],['databricks','/api/databricks-roadmap-progress/'],['apis','/api/apis-roadmap-progress/']];
      const ticks=await Promise.all(pages.map(([,url])=>fetch(url+encodeURIComponent(email)).then(r=>r.ok?r.json():null).catch(()=>null)));
      let changed=false;
      pages.forEach(([track],i)=>{if(!ticks[i])return;trackTicks[track]=ticks[i].checked||{};if(TrackPlan.syncMarks(track,trackSources[track],trackTicks[track],progress.checked,todayIso()))changed=true;});
      if(changed)persistProgress();
      if(ticks.every(Boolean))recallBank=RecallPlan.bank(trackSources);
    }
  }catch{trackSources={};trackPlan=null;trackTicks=emptyTicks();recallBank=null;}
}
// A planned track task's day, from its source: an AWS, Data Warehouse, Spark, Production, Databricks or Web APIs day, or a Zillacode set's problems.
function trackDayOf(t){
  if(t.track==='spark')return trackSources.spark?.find(d=>'spark:d'+d.day===t.dayKey)||null;
  if(TrackPlan.ROADMAP_TRACKS.includes(t.track))return trackSources[t.track]?.days.find(d=>t.track+':'+d.key===t.dayKey)||null;
  if(t.track==='zillacode'){const problems=(t.problems||[]).map(n=>trackSources.zillacode?.problems.find(p=>p.number===n));return problems.length&&problems.every(Boolean)?{problems}:null;}
  return null;
}
function lessonById(id){return (catalog.lessons||[]).find(l=>l.id===id);}
function getLessonStatus(lesson){return PrepEngine.lessonStatus(progress,lesson);}
function saveCourseStatus(lesson,status) {
  if(!email)return Promise.resolve();
  const target=email;
  courseSaveChain=courseSaveChain.then(async()=>{
    const url=`/api/progress/${encodeURIComponent(target)}`;
    const latest=await fetch(url);if(!latest.ok)throw new Error('load');
    const statuses=await latest.json();statuses[lesson.videoId]=status;
    const result=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(statuses)});
    if(!result.ok)throw new Error('save');
    if(target===email){progress.lessons[lesson.id].dirty=false;courseSyncError='';persistProgress();}
  }).catch(()=>{courseSyncError='Lesson saved here; course sync will retry when you update the lesson again.';renderCoachDetails();});
  return courseSaveChain;
}
function setLessonStatus(id,status) {
  const lesson=lessonById(id);if(!lesson)return;
  progress.lessons[id]={status,date:todayIso(),dirty:!!email};
  const activity=progress.activity[todayIso()]||={};if(status==='done')activity['lesson:'+id]='Lesson · '+id;else delete activity['lesson:'+id];
  progress.courseProgress[lesson.videoId]=status;
  saveCourseStatus(lesson,status);
}
function markLesson(id,status='done') {
  if(!lessonById(id))return;
  setLessonStatus(id,status);persistProgress();refresh();
}
async function openLesson(id) {
  const lesson=lessonById(id);if(!lesson)return;
  readerLessonId=id;
  const dialog=document.getElementById('lesson-reader');
  document.getElementById('reader-title').textContent=lesson.title;
  document.getElementById('reader-links').innerHTML=`<a href="${escapeHtml(lesson.videoUrl)}" target="_blank" rel="noopener">Watch course video ↗</a>${downloads(lesson.slides)}`;
  document.getElementById('reader-content').textContent='Loading your lesson…';
  if(!dialog.open)dialog.showModal();
  if(getLessonStatus(lesson)==='not_watched')markLesson(id,'in_progress');
  try{
    const res=await fetch(lesson.transcript);if(!res.ok)throw new Error('load');
    const body=await res.text();if(readerLessonId!==id)return;
    document.getElementById('reader-content').textContent=body;
    document.getElementById('reader-content').scrollTop=0;
  }catch{document.getElementById('reader-content').textContent='The transcript could not load. Try the course video link above, or close and reopen this lesson.';}
}
document.getElementById('close-reader').addEventListener('click',()=>document.getElementById('lesson-reader').close());
document.getElementById('reader-complete').addEventListener('click',()=>{
  document.getElementById('lesson-reader').close();markLesson(readerLessonId);
});
function routineTaskKey(task,date=task.date||todayIso()){return CareerPlan.taskKey(date,task);}
function invalidateRoutine(){delete progress.routines[todayIso()];}
function tomorrowIso(){return PrepEngine.addDays(todayIso(),1);}
// Saved checklists record the plan version and settings they were made with; a
// change from any path (another device, settings) replans. Ticks are kept by key.
const ROUTINE_VERSION=3;
function routineStamp(){return JSON.stringify([ROUTINE_VERSION,progress.profile.target,progress.profile.focus,progress.profile.levelGoal]);}
function serializeTask(t){
  return {type:t.type,skillId:t.skill?.id,lessonIds:t.lessons?.map(l=>l.id),stage:t.stage,size:t.size,problemId:t.problem?.id,action:t.action,projectId:t.projectId,taskId:t.taskId,minutes:t.minutes,reason:t.reason,exercise:t.exercise,revisit:t.revisit||false,
    track:t.track,dayKey:t.dayKey,label:t.label,title:t.type==='track'?t.title:undefined,problems:t.problems};
}
function serializeRoutine(daily,stamp){
  return {stamp,minutes:daily.minutes,createdAt:Date.now(),tasks:daily.tasks.map(serializeTask)};
}
function deadlineTask(t){
  const project=DeadlinePlan.PROJECTS.find(p=>p.id===t.projectId),task=project?.tasks.find(x=>x.id===t.taskId);
  return task?{project,task}:null;
}
// Tomorrow's plan, if today's plan gets finished: today's unfinished tasks are
// applied to a copy of the progress (as the forecast does), then tomorrow is planned.
function previewProgress(base,routine,date){
  const sim={...base,log:{...base.log},lessons:{...base.lessons},skills:{...base.skills},checked:{...base.checked}};
  const evidence=PrepEngine.knowledge(catalog.skills,plan.problems,sim,date);
  for(const t of routine.tasks){
    if(routineDone(t))continue;
    if(t.type==='deadline')sim.checked[routineTaskKey(t)]={done:true,on:date};
    else if(t.type==='track')TrackPlan.markDone(sim.checked,t,{done:true,on:date});
    else if(t.type==='learn'&&t.skill){
      for(const l of t.lessons)sim.lessons[l.id]={status:'done',date};
      const level=evidence.get(t.skill.id)?.level||0;
      sim.skills[t.skill.id]={level:t.revisit?level:Math.max(level,t.stage),date};
    }else if(t.problem)sim.log[t.problem.id]=[...(sim.log[t.problem.id]||[]),[date,'ok']];
  }
  return sim;
}
// The plan shown for a date: today's is saved once a day; tomorrow's is a
// preview until you work on it, then it is saved and kept as it is.
let previewRoutine=null;
function routineFor(date=todayIso()){
  const stamp=routineStamp(),today=todayIso();
  let stored=progress.routines[date];
  let changed=false;
  if(stored&&stored.stamp!==stamp)stored=null;
  // Plans saved before the Spark course and Zillacode joined the track have "databricks" tasks.
  if(stored?.tasks.some(t=>t.type==='databricks')){stored={...stored,tasks:stored.tasks.map(TrackPlan.fromLegacy)};if(!stored.preview){progress.routines[date]=stored;changed=true;}}
  if(!stored){
    if(date===today){
      stored=serializeRoutine(buildCompetenceRoutine(),stamp);
      progress.routines[date]=stored;
      for(const old of Object.keys(progress.routines).sort().slice(0,-90))delete progress.routines[old];
      changed=true;
    }else{
      const goal=learningGoalPlan(),current=routineFor(today);
      const daily=CareerPlan.dayPlan(catalog,plan.problems,previewProgress(goal.progress,current,today),goal.action,date);
      stored={...serializeRoutine(daily,stamp),preview:true};
      previewRoutine={date,stored};
    }
  }
  // Deadline work planned for earlier days and still open joins today's saved
  // plan (for example when tomorrow's plan was saved early and today's was not finished).
  if(date===today){
    const open=DeadlinePlan.tasksFor(progress,date);
    const have=new Set(stored.tasks.filter(t=>t.type==='deadline').map(t=>t.taskId));
    const late=open?open.tasks.filter(t=>!have.has(t.id)&&DeadlinePlan.plannedDate(open.project,t)<=date):[];
    if(late.length){
      const order=t=>t.type==='deadline'?open.project.tasks.findIndex(x=>x.id===t.taskId):Infinity;
      const tasks=[...stored.tasks,...late.map(t=>CareerPlan.deadlineTask(open.project,t))];
      stored={...stored,tasks:tasks.map((t,i)=>[t,i]).sort((a,b)=>order(a[0])-order(b[0])||a[1]-b[1]).map(x=>x[0])};
      stored.minutes=stored.tasks.reduce((n,t)=>n+(Number(t.minutes)||0),0);
      progress.routines[date]=stored;changed=true;
    }
  }
  // A saved plan may hold a problem that has left the pool since (LeetCode is for Python only). Each one not
  // solved on that day is swapped for the next problem of a fresh plan, so the day keeps its four problems.
  const left=t=>['practice','review'].includes(t.type)&&(!byId.has(t.problemId)||byId.get(t.problemId).past)&&!(progress.log[t.problemId]||[]).some(e=>e[0]===date);
  if(!stored.preview&&stored.tasks.some(left)){
    const goal=learningGoalPlan(),have=new Set(stored.tasks.map(t=>t.problemId));
    const next=CareerPlan.dayPlan(catalog,plan.problems,goal.progress,goal.action,date).tasks.filter(t=>t.problem&&!have.has(t.problem.id)).map(serializeTask);
    stored={...stored,tasks:stored.tasks.map(t=>left(t)?next.shift():t).filter(Boolean)};
    stored.minutes=stored.tasks.reduce((n,t)=>n+(Number(t.minutes)||0),0);progress.routines[date]=stored;changed=true;
  }
  // Today's track day: a plan saved without it (before the track loaded, or before it existed) gets it,
  // and an unfinished one that is no longer next (its day was finished elsewhere, or the order changed)
  // is swapped for the next. A finished one stays: one track day per study day. A deadline project day
  // has none.
  if(date===today&&trackPlan&&!stored.preview&&!stored.tasks.some(t=>t.type==='deadline')){
    const have=stored.tasks.find(t=>t.type==='track');
    if(!have||!TrackPlan.isDone(progress.checked,have)){
      const day=TrackPlan.nextDay(trackPlan,progress.checked),want=day?serializeTask(CareerPlan.trackTask(day)):null;
      if((have?.dayKey||null)!==(want?.dayKey||null)){
        stored={...stored,tasks:[...stored.tasks.filter(t=>t.type!=='track'),...(want?[want]:[])]};
        stored.minutes=stored.tasks.reduce((n,t)=>n+(Number(t.minutes)||0),0);progress.routines[date]=stored;changed=true;
      }
    }
  }
  // Give short topic exercises stable identities so they can be reviewed too.
  for(const task of stored.tasks.filter(t=>t.type==='apply')){
    const skill=skillById(task.skillId);if(!skill)continue;
    const problem=progress.exercises[task.problemId]||PrepEngine.applicationProblem(skill,null,task.exercise||skill.exercise);
    if(!stored.preview&&!progress.exercises[problem.id]){progress.exercises[problem.id]=problem;changed=true;}
    if(task.problemId!==problem.id){task.problemId=problem.id;changed=!stored.preview||changed;}
    if(!byId.has(problem.id)){byId.set(problem.id,problem);plan.problems.push(problem);}
  }
  if(changed)persistSoon();
  return {...stored,date,tasks:stored.tasks.map(t=>({...t,date,skill:skillById(t.skillId),lessons:(t.lessonIds||[]).map(lessonById).filter(Boolean),problem:byId.get(t.problemId),deadline:t.type==='deadline'?deadlineTask(t):null,trackDay:t.type==='track'?trackDayOf(t):null}))
    .filter(t=>t.skill||t.problem||t.action||t.deadline||t.trackDay).filter(t=>{
    if(!t.problem)return true;
    const st=stateOf(t.problem.id);
    // Keep completed work visible, but do not revive retired problems
    // from an older saved checklist after the scheduling rules change.
    return !st.retired||st.last?.[0]===today||st.last?.[0]===date;
  })};
}
function routineToday(){return routineFor(todayIso());}
// Working on tomorrow's preview saves it, so tomorrow opens with that work done.
function keepRoutine(date){
  if(date===todayIso()||progress.routines[date]?.stamp===routineStamp())return;
  if(previewRoutine?.date!==date)routineFor(date);
  const {preview,...stored}=previewRoutine.stored;
  for(const t of stored.tasks.filter(t=>t.type==='apply')){const p=byId.get(t.problemId);if(p&&!progress.exercises[p.id])progress.exercises[p.id]=p;}
  progress.routines[date]=stored;
}
function routineDone(task) {
  if(task.action&&task.action.kind!=='project')return competenceActionDone(task.action);
  if(task.type==='track')return TrackPlan.isDone(progress.checked,task);
  if(progress.checked[routineTaskKey(task)])return true;
  if(task.problem)return stateOf(task.problem.id).last?.[0]===(task.date||todayIso());
  return false;
}
const STAGE_ACTIONS=['','Mark as learned','Mark as applied','Mark as explained'];
const STAGE_DONE=['','Learned','Applied','Explained'];
// Finishing a topic session marks its lessons done and records the stage reached
// (Learn → Understood, Apply → Applied, Explain → Can explain). The previous state
// is kept with the tick, so "Undo" restores it exactly.
function finishTopic(task,evidenceText){
  keepRoutine(task.date);
  const id=task.skill.id,old=progress.skills[id]||null;
  const lessonsBefore={};
  for(const lesson of task.lessons)if(getLessonStatus(lesson)!=='done'){lessonsBefore[lesson.id]=getLessonStatus(lesson);setLessonStatus(lesson.id,'done');}
  const current=PrepEngine.knowledge(catalog.skills,plan.problems,progress,todayIso()).get(id)?.level||0;
  const level=task.revisit?current:Math.max(current,task.stage);
  progress.skills[id]={...(old||{}),level,date:todayIso(),evidence:evidenceText??old?.evidence??''};
  progress.checked[routineTaskKey(task)]={done:true,on:todayIso(),skillBefore:old,lessonsBefore};
  const activity=progress.activity[todayIso()]||={};activity['topic:'+id]=`${STAGE_DONE[task.stage]||'Studied'} · ${task.skill.title}`;
  persistProgress();refresh();
}
function undoTopic(task){
  const key=routineTaskKey(task),record=progress.checked[key],id=task.skill.id;
  if(record&&typeof record==='object'){
    if(record.skillBefore)progress.skills[id]=record.skillBefore;else delete progress.skills[id];
    for(const [lessonId,status]of Object.entries(record.lessonsBefore||{}))setLessonStatus(lessonId,status);
  }
  delete progress.checked[key];delete progress.activity[todayIso()]?.['topic:'+id];
  persistProgress();refresh();
}
function openPracticeFeedback(problem,task=null) {
  const ahead=task&&task.date&&task.date!==todayIso()?task:null;
  const dialog=document.getElementById('practice-feedback');
  document.getElementById('practice-feedback-problem').textContent=problem.title;
  document.getElementById('practice-feedback-hint').textContent=problem.difficulty==='Easy'
    ? 'Easy problem · Two “Easy for me” ratings, each on its re-solve date, end automatic re-solves.'
    : `${problem.difficulty} problem · Your rating and earlier attempts set the next re-solve date. Good re-solves move further apart.`;
  const options=document.getElementById('practice-feedback-options');options.innerHTML='';
  const today=todayIso(),current=stateOf(problem.id),ratedToday=current.last?.[0]===today;
  for(const result of ['help','hard','ok','easy']){
    const nextState=PrepEngine.state(logWithRating(problem.id,result),problem.difficulty,today);
    const button=document.createElement('button');button.type='button';button.className='practice-feedback-option';
    button.dataset.rating=result;
    button.setAttribute('aria-pressed',String(ratedToday&&current.last[1]===result));
    const label=document.createElement('strong');label.textContent=RESULTS[result];
    const next=document.createElement('span');next.textContent=reviewText(nextState,problem);
    button.append(label,next);
    button.addEventListener('click',()=>{
      dialog.close();
      if(ahead){keepRoutine(ahead.date);progress.checked[routineTaskKey(ahead)]={done:true,on:today};}
      rate(problem.id,result);
      [...document.querySelectorAll('#daily-plan [data-problem-id]')].find(row=>row.dataset.problemId===problem.id)?.querySelector('.problem-check')?.focus();
    });
    options.appendChild(button);
  }
  const remove=document.getElementById('practice-feedback-undo');remove.hidden=!ratedToday;
  remove.onclick=()=>{dialog.close();if(ahead)delete progress.checked[routineTaskKey(ahead)];undo(problem.id);};
  if(!dialog.open)dialog.showModal();
}
document.getElementById('practice-feedback-cancel').addEventListener('click',()=>document.getElementById('practice-feedback').close());

// ------------------------------------------------------------------ Today view
const SVG={
  check:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 4 13 8-13 8z"/></svg>',
  book:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>',
  shield:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>',
  download:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>',
  code:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5"/></svg>',
};
function areaTag(area){
  const cls={Python:'python','Advanced Python':'python',SQL:'sql',PySpark:'spark',Streaming:'spark','Data modeling':'model','Data quality':'model','BI / DAX':'model',Orchestration:'ops',Operations:'ops','System design':'ops'}[area]||'';
  return `<span class="tag${cls?' tag-'+cls:''}">${escapeHtml(area||'Practice')}</span>`;
}
function formatMinutes(m){m=Math.round(m);if(m<60)return m+' min';const h=Math.floor(m/60),r=m%60;return r?`${h} h ${r} min`:`${h} h`;}
function html(tag,className,inner){const el=document.createElement(tag);if(className)el.className=className;if(inner!==undefined)el.innerHTML=inner;return el;}
function planSection(title,pill,meta){
  const section=html('section','plan-section');
  section.appendChild(html('header','plan-section-head',`<h2>${escapeHtml(title)}</h2>${pill?`<span class="pill">${escapeHtml(pill)}</span>`:''}${meta?`<span class="muted">${escapeHtml(meta)}</span>`:''}`));
  return section;
}
function topicCard(task){
  const s=task.skill,done=routineDone(task),stage=task.stage||1;
  const card=html('article','topic-card'+(done?' done':''));card.dataset.skillId=s.id;
  const stageLabel=task.revisit?'Review':`${['','Learn','Apply','Explain'][stage]} · step ${stage} of 3`;
  card.appendChild(html('div','topic-top',`${areaTag(s.area)}<span class="stage-chip"><span class="stage-dots" aria-hidden="true">${[1,2,3].map(n=>`<i class="${n<=stage?'on':''}"></i>`).join('')}</span>${escapeHtml(stageLabel)}</span><span class="topic-time">${task.size==='big'?'Big topic':'Small topic'} · ~${formatMinutes(task.minutes)}</span>`));
  card.appendChild(html('h3','',escapeHtml(s.title)));
  card.appendChild(html('p','topic-why',escapeHtml(s.work)));
  const steps=html('ol','topic-steps');
  for(const lesson of task.lessons){
    const status=getLessonStatus(lesson),li=html('li',status==='done'?'done':status==='in_progress'?'started':'');
    const box=document.createElement('input');box.type='checkbox';box.checked=status==='done';box.setAttribute('aria-label',`Mark ${lesson.title} complete`);
    box.addEventListener('change',()=>markLesson(lesson.id,box.checked?'done':'not_watched'));
    const title=html('button','step-title');title.type='button';title.textContent=lesson.title;title.addEventListener('click',()=>openLesson(lesson.id));
    li.append(box,html('span','step-kind',SVG.play),title,html('span','step-meta',`${status==='in_progress'?'<b>Started</b> · ':''}${lesson.minutes||20} min`));
    const video=html('a','step-link','Video ↗');video.href=lesson.videoUrl;video.target='_blank';video.rel='noopener';video.setAttribute('aria-label','Watch '+lesson.title+' video');li.appendChild(video);
    steps.appendChild(li);
  }
  for(const r of s.resources||[]){
    const li=html('li','');const online=OnlineRuntime.resourceUrl(r.url);
    const link=html('a','step-title',escapeHtml(r.title)+' ↗');link.href=online||r.url;link.target='_blank';link.rel='noopener';
    li.append(html('span','step-kind',SVG.book),link,html('span','step-meta',stage===1&&!task.revisit?'Read':'Reference'));steps.appendChild(li);
  }
  if(steps.children.length)card.appendChild(steps);
  if(task.revisit||stage===1)card.appendChild(aiButtons('learn',{skill:s,lessons:skillLessons(s)}));
  let evidence=null;
  if(!task.revisit&&stage>=2){
    const box=html('div','topic-task',`<strong>${stage===2?'Build it':'Explain it'}</strong><p>${escapeHtml(stage===2?s.exercise:s.interview)}</p>`);
    const label=html('label','',stage===2?'What you built: a code link, result or short note':'Your explanation, in a few sentences');
    evidence=document.createElement('textarea');evidence.rows=3;evidence.value=progress.skills[s.id]?.evidence||'';evidence.disabled=done;
    evidence.addEventListener('input',()=>evidence.setCustomValidity(''));
    box.appendChild(aiButtons(stage===2?'build':'explain',{skill:s}));
    if(stage===2){const kit=html('p','kit-row');kit.appendChild(localKitLink('topic-'+s.id,'Download the exercise','button-secondary',s.title));box.appendChild(kit);}
    label.appendChild(evidence);box.appendChild(label);card.appendChild(box);
  }
  const actions=html('div','topic-actions');
  if(done){
    actions.appendChild(html('span','done-note',`${SVG.check.replace('<svg','<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"')}${task.revisit?'Reviewed':STAGE_DONE[stage]}`));
    const undoButton=html('button','link-btn','Undo');undoButton.type='button';undoButton.addEventListener('click',()=>undoTopic(task));actions.appendChild(undoButton);
  }else{
    const finish=html('button','button-primary',escapeHtml(task.revisit?'Mark as reviewed':STAGE_ACTIONS[stage]));finish.type='button';
    finish.addEventListener('click',()=>{
      if(evidence&&!evidence.value.trim()){evidence.setCustomValidity('Write what you built or how you would explain it first.');evidence.reportValidity();return;}
      finishTopic(task,evidence?evidence.value.trim():undefined);
    });
    actions.appendChild(finish);
  }
  const why=html('details','why',`<summary>Why this topic?</summary><p>${escapeHtml(task.reason||'')}</p>`);actions.appendChild(why);
  card.appendChild(actions);
  return card;
}
function problemRow(task,index){
  const p=task.problem,st=stateOf(p.id),ratedToday=st.last?.[0]===todayIso(),done=routineDone(task);
  const row=html('li','problem-row'+(done?' done':''));row.dataset.problemId=p.id;
  const check=html('button','problem-check',done?SVG.check:String(index+1));check.type='button';
  check.setAttribute('aria-label',(done?'Change rating for ':'Finish ')+p.title);check.addEventListener('click',()=>openPracticeFeedback(p,task));
  const body=html('div','problem-body');
  const external=!String(p.url||'').startsWith('#');
  const title=html('div','problem-title');const link=document.createElement('a');link.href=problemUrl(p);link.textContent=p.title;if(external){link.target='_blank';link.rel='noopener';}
  title.appendChild(link);body.appendChild(title);
  const kind=task.type==='review'?'<span class="kind-review">Re-solve</span>':task.type==='apply'?'<span class="kind-exercise">Exercise</span>':'<span class="kind-new">New</span>';
  const topic=skillById(p.skills?.[0]||p.topic);
  const meta=[kind,`<span class="diff diff-${String(p.difficulty).toLowerCase()}">${escapeHtml(p.difficulty)}</span>`,escapeHtml(p.platform||'LeetCode'),`~${p.minutes||20} min`,topic?escapeHtml(topic.title):''].filter(Boolean);
  body.appendChild(html('div','problem-meta',meta.join('<span class="sep">·</span>')));
  if(task.type==='apply'||p.platform==='Daily exercise')body.appendChild(html('p','problem-exercise',escapeHtml(task.exercise||p.body||topic?.exercise||'')));
  if(ratedToday){
    const status=html('div','problem-status',`<span class="rated">${escapeHtml(RESULTS[st.last[1]])}</span><span>${escapeHtml(reviewText(st,p))}</span>`);
    const change=html('button','link-btn','Change');change.type='button';change.addEventListener('click',()=>openPracticeFeedback(p,task));status.appendChild(change);body.appendChild(status);
  }
  const details=html('details','why checklist-reason',`<summary>Details</summary><p>${escapeHtml(task.reason||'')}</p>`);
  const ul=html('ul','list');ul.appendChild(renderProblem(p,{showTrack:true,showRatings:false}));details.appendChild(ul);body.appendChild(details);
  const actions=html('div','problem-actions');
  const online=OnlineRuntime.practice(p,skillById(p.topic)?.area);
  if(online){const solve=html('a','button-secondary',escapeHtml(online.label)+(online.external?'':' ↗'));solve.href=online.url;solve.target='_blank';solve.rel='noopener';actions.appendChild(solve);}
  else if(external){const open=html('a','button-secondary','Open ↗');open.href=problemUrl(p);open.target='_blank';open.rel='noopener';actions.appendChild(open);}
  const kit=localKitId(p);if(kit)actions.appendChild(localKitLink(kit,'Download','button-quiet',p.title));
  row.append(check,body,actions);
  return row;
}
function checkpointCard(task){
  const a=task.action,done=routineDone(task);
  const card=html('article','checkpoint-card'+(done?' done':''));
  const body=html('div','checkpoint-body',`<span class="mini-label">Level checkpoint · ~${formatMinutes(task.minutes)}</span><h3>${escapeHtml(a.title)}</h3><p>${escapeHtml(task.reason||a.reason||'')}</p>`);
  const actions=html('div','topic-actions');
  if(done&&a.kind!=='project')actions.appendChild(html('span','done-note','Done today'));
  else{const open=html('button','button-primary',a.kind==='project'?'Open project':a.kind==='lab'?'Start practical check':'Start check');open.type='button';open.addEventListener('click',()=>openCompetenceAction(a));actions.appendChild(open);}
  if(a.kind==='project'){
    const key=routineTaskKey(task),toggle=html('button','button-quiet',done?'Worked on it today ✓':'I worked on it today');toggle.type='button';
    toggle.setAttribute('aria-pressed',String(done));
    toggle.addEventListener('click',()=>{if(progress.checked[key])delete progress.checked[key];else{keepRoutine(task.date);progress.checked[key]={done:true,on:todayIso()};}persistProgress();refresh();});
    actions.appendChild(toggle);
  }
  body.appendChild(actions);
  card.append(html('div','checkpoint-icon',SVG.shield),body);
  return card;
}
// Deadline projects ship a starter kit (a ZIP to download) and each task's full
// description, verbatim from the assignment (scripts/build_shipfast_kit.py). The
// descriptions load once and fill every card that shows them.
const kitData=new Map(),kitLoads=new Map();
function withKit(project,el,render,waiting=''){
  if(kitData.has(project.id)){el.innerHTML=render(kitData.get(project.id));return;}
  el.innerHTML=waiting;
  if(!kitLoads.has(project.id))kitLoads.set(project.id,fetch(project.kit.details).then(r=>r.ok?r.json():null).catch(()=>null).then(kit=>{kitData.set(project.id,kit);return kit;}));
  kitLoads.get(project.id).then(kit=>{if(el.isConnected)el.innerHTML=render(kit);});
}
function kitParts(parts){
  return parts.map(p=>`<section class="deadline-part"><span class="deadline-source">${escapeHtml(p.source)}</span><h4>${InterviewMarkdown.inline(p.title)}</h4>${typeof p.code==='string'?`<pre class="md-code"><code>${escapeHtml(p.code)}</code></pre>`:`<div class="md">${InterviewMarkdown.render(p.markdown)}</div>`}</section>`).join('');
}
function kitDownload(project){
  const a=html('a','button-secondary deadline-download',`${SVG.download}<span>Download the starter kit (ZIP<span class="kit-size"></span>)</span>`);
  a.href=project.kit.zip;a.setAttribute('download','');
  a.title=`The ${project.kit.folder} folder: task docs, code stubs, tests, the mock API and the data. Unzip it and solve on your computer.`;
  withKit(project,a.querySelector('.kit-size'),kit=>kit?` · ${(kit.zip.bytes/1e6).toFixed(1)} MB`:'');
  return a;
}
// The in-site player for a deadline project (workspace.html?set=…): its docs, then each task with checks.
function playerLink(project,task,label='Solve in the browser'){
  const a=html('a','button-secondary player-link',`${SVG.code}<span>${escapeHtml(label)}</span>`);
  a.href=`/workspace.html?set=${encodeURIComponent(project.id)}${task&&/^t\d+$/.test(task.id)?'&task='+encodeURIComponent(task.id):''}`;
  a.title='Read the brief and solve the tasks one by one in this site: Python runs in your browser, with checks.';
  return a;
}
// Local exercise kits: /downloads/kits/<id>.zip (lib/local-kits.js) holds an exercise's full
// task, starter files and data. One index fetch gives every link its size.
let kitIndexLoad=null;
function kitIndex(){return kitIndexLoad||(kitIndexLoad=fetch('/downloads/kits/index.json').then(r=>r.ok?r.json():null).catch(()=>null));}
function kitBytes(bytes){return bytes>=1e6?`${(bytes/1e6).toFixed(1)} MB`:`${Math.max(1,Math.round(bytes/1e3))} KB`;}
function localKitLink(id,label,cls='button-quiet',name=''){
  const a=html('a',cls+' kit-link',`${SVG.download}<span>${escapeHtml(label)} (ZIP<span class="kit-size"></span>)</span>`);
  a.href=`/downloads/kits/${id}.zip`;a.setAttribute('download','');
  a.title='The full task, starter files and data, to solve on your computer. No answers inside.';
  if(name)a.setAttribute('aria-label',`Download ${name} as a ZIP`);
  kitIndex().then(index=>{const kit=id==='all'?index?.all:index?.kits?.find(k=>k.id===id);if(kit)a.querySelector('.kit-size').textContent=' · '+kitBytes(kit.bytes);});
  return a;
}
// The kit a practice item belongs to: its topic's exercise kit, or its interview set's.
function localKitId(p){
  const topic=/^lab:([\w-]+)$/.exec(p?.id||'')||/^daily:([\w-]+):work$/.exec(p?.id||'');
  if(topic)return 'topic-'+topic[1];
  const set=/^real:([\w-]+):/.exec(p?.id||'');
  return set?'set-'+set[1]:null;
}
// Deadline project task: what to do, its full description, what to learn first,
// how to check it locally, study buttons, and a done toggle.
function deadlineCard(task,{compact=false}={}){
  const {project,task:t}=task.deadline,done=routineDone(task),planned=DeadlinePlan.plannedDate(project,t);
  const card=html('article','topic-card deadline-card'+(done?' done':''));card.id=(compact?'deadline-task-':'deadline-')+t.id;card.dataset.taskId=t.id;
  const when=task.date&&planned!==task.date?`<span class="deadline-when">${planned<task.date?'From ':'Planned for '}${escapeHtml(shortDate(planned))}</span>`:compact?`<span class="deadline-when">Day ${t.day} · ${escapeHtml(shortDate(planned))}</span>`:'';
  card.appendChild(html('div','topic-top',`<span class="tag tag-deadline">${escapeHtml(project.short)}</span><span class="stage-chip">${escapeHtml(t.code)}${t.points?` · ${t.points} points`:''}</span>${when}<span class="topic-time">~${formatMinutes(t.minutes)}${t.module?` · <code>${escapeHtml(t.module)}</code>`:''}</span>`));
  card.appendChild(html('h3','',escapeHtml(t.code===t.title?t.title:`${t.code} · ${t.title}`)));
  card.appendChild(html('p','topic-why',escapeHtml(t.what)));
  const body=compact?html('details','deadline-more','<summary>Full task description, docs and study buttons</summary>'):card;
  if(compact)card.appendChild(body);
  if(t.id==='setup'&&project.kit){const row=body.appendChild(html('div','deadline-kit'));row.append(playerLink(project,t,'Read the brief and solve in the browser'),kitDownload(project));}
  // The full description is open on Today: it is the task. Without the kit, the short rules.
  const full=html('details','deadline-full',`<summary>Full task description <span class="muted">· ${t.points?'what the grader checks':'steps'}</span></summary>`);
  if(!compact&&!done)full.open=true;
  const text=full.appendChild(html('div','deadline-text'));
  const short=()=>`<div class="md">${InterviewMarkdown.render(t.rules)}</div>`;
  if(project.kit)withKit(project,text,kit=>kit?.tasks?.[t.id]?kitParts(kit.tasks[t.id]):`<p class="muted">The full description couldn't load; the short version:</p>${short()}`,'<p class="muted">Loading the full description…</p>');
  else text.innerHTML=short();
  body.appendChild(full);
  body.appendChild(html('div','deadline-learn',`<span class="mini-label">Learn first</span><ul>${t.learn.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul><p class="deadline-docs">${t.docs.map(d=>`<a href="${escapeHtml(d.url)}" target="_blank" rel="noopener">${escapeHtml(d.title)} ↗</a>`).join('')}</p>`));
  if(t.check)body.appendChild(html('p','deadline-check',`<span class="mini-label">Check it</span><code>${escapeHtml(t.check)}</code>`));
  body.appendChild(aiButtons('learn',{project,task:t}));
  if(t.points)body.appendChild(aiButtons('build',{project,task:t}));
  const actions=html('div','topic-actions');
  const key=routineTaskKey(task);
  if(done){
    actions.appendChild(html('span','done-note',`${SVG.check.replace('<svg','<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"')}Done`));
    const undoButton=html('button','link-btn','Undo');undoButton.type='button';undoButton.addEventListener('click',()=>{delete progress.checked[key];persistProgress();refresh();});actions.appendChild(undoButton);
  }else{
    if(project.kit&&t.points)actions.appendChild(playerLink(project,t));
    const finish=html('button','button-primary',`Mark ${escapeHtml(t.code)} done`);finish.type='button';
    finish.addEventListener('click',()=>{if(task.date)keepRoutine(task.date);progress.checked[key]={done:true,on:todayIso()};persistProgress();refresh();});
    actions.appendChild(finish);
  }
  card.appendChild(actions);
  return card;
}
// A day of the data engineering track: a Spark course day, a set of Zillacode problems, or a day of
// one of the day-by-day roadmaps.
function trackCard(task){return task.track==='zillacode'?zillacodeCard(task):task.track==='spark'?sparkCard(task):roadmapCard(task);}
const DONE_NOTE=()=>html('span','done-note',`${SVG.check.replace('<svg','<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"')}Done`);
// A Spark course day: done when its required items are ticked on the Spark roadmap page.
function sparkCard(task){
  const day=task.trackDay,done=routineDone(task);
  const count=TrackPlan.tally('spark',trackSources.spark,trackTicks.spark)[task.dayKey]||{total:0,ticked:0};
  const card=html('article','topic-card track-card'+(done?' done':''));card.dataset.dayKey=task.dayKey;
  card.appendChild(html('div','topic-top',`<span class="tag tag-spark">Spark course · Day ${day.day} of ${trackSources.spark.length}</span><span class="stage-chip">${count.ticked} of ${count.total} items ticked</span><span class="topic-time">~${formatMinutes(task.minutes)}</span>`));
  card.appendChild(html('h3','',escapeHtml(day.title)));
  card.appendChild(html('p','topic-why',escapeHtml(day.goal||'A day of the Spark course.')));
  const actions=html('div','topic-actions');
  if(done)actions.appendChild(DONE_NOTE());
  const open=html('a',done?'button-quiet':'button-primary',done?'Open the day':count.ticked?`Continue Day ${day.day}`:`Start Day ${day.day}`);open.href=`/roadmap.html#day-${day.day}`;
  actions.appendChild(open);
  if(!done)actions.appendChild(html('span','muted','Tick its items on the Spark roadmap page; the day completes when all are ticked (optional ones are not needed).'));
  card.appendChild(actions);
  return card;
}
// Four Zillacode problems, easiest first: solved in the local Zillacode app and ticked here.
function zillacodeCard(task){
  const problems=task.trackDay.problems,done=routineDone(task),date=task.date||todayIso();
  const solved=problems.filter(p=>progress.checked[TrackPlan.problemKey(p.number)]).length;
  const sets=TrackPlan.total(trackPlan,'zillacode');
  const card=html('article','topic-card track-card zillacode-card'+(done?' done':''));card.dataset.dayKey=task.dayKey;
  card.appendChild(html('div','topic-top',`<span class="tag tag-zillacode">Zillacode · ${escapeHtml(task.label)} of ${sets}</span><span class="stage-chip">${solved} of ${problems.length} solved</span><span class="topic-time">~${formatMinutes(task.minutes)}</span>`));
  card.appendChild(html('h3','',escapeHtml(task.title)));
  card.appendChild(html('p','topic-why',`Solve each one in PySpark in your local Zillacode until its tests pass, then tick it. Do it with AI closed: the Spark docs are enough. Not running? In your zillacode folder: <code>docker compose up</code>, then open <a href="${escapeHtml(trackSources.zillacode.app)}" target="_blank" rel="noopener">localhost:5173</a>.`));
  const list=html('ul','zillacode-list');
  for(const p of problems){
    const key=TrackPlan.problemKey(p.number),ticked=!!progress.checked[key];
    const row=html('li','zillacode-row'+(ticked?' done':''));
    const label=html('label','zillacode-check');
    const box=html('input');box.type='checkbox';box.checked=ticked;box.setAttribute('aria-label',`Solved: problem ${p.number}, ${p.title}`);
    box.addEventListener('change',()=>{
      if(task.date)keepRoutine(task.date);
      if(box.checked)progress.checked[key]={done:true,on:todayIso()};else delete progress.checked[key];
      persistProgress();refresh();
    });
    label.append(box,html('span','zillacode-title',`<strong>#${p.number}</strong> ${escapeHtml(p.title)}<small>${escapeHtml(p.topics.join(' · '))}</small>`));
    row.appendChild(label);
    row.appendChild(html('span',`diff diff-${p.difficulty.toLowerCase()}`,escapeHtml(p.difficulty)));
    const open=html('a','button-quiet','Open');open.href=p.url;open.target='_blank';open.rel='noopener';open.setAttribute('aria-label',`Open problem ${p.number} in Zillacode`);
    row.appendChild(open);
    list.appendChild(row);
  }
  card.appendChild(list);
  if(done){const actions=html('div','topic-actions');actions.appendChild(DONE_NOTE());card.appendChild(actions);}
  return card;
}
// One ChatGPT button for a prompt made by AiTutor; the prompt is copied too, in case ChatGPT ignores the pre-fill.
function chatGptLink(link){
  const box=html('div','ai-actions'),note=html('span','ai-note');note.setAttribute('role','status');
  const chat=html('a','ai-btn ai-chatgpt',`${SPARK_ICON}<span>${escapeHtml(link.name)}</span>`);
  chat.href=link.url;chat.target='_blank';chat.rel='noopener';
  chat.addEventListener('click',()=>{navigator.clipboard?.writeText(link.prompt).then(()=>{note.textContent='Prompt copied too: paste it if the box is empty.';},()=>{});});
  box.append(chat,note);
  return box;
}
// A day of the AWS, Data Warehouse, Production, Databricks or Web APIs roadmap: it is done when all its lines are ticked on its page.
const ROADMAP_CARDS={
  aws:{name:'AWS',page:'/aws.html',where:'the AWS page'},
  blockm:{name:'Data Warehouse',page:'/data-warehouse.html',where:'the Data Warehouse page'},
  production:{name:'Production',page:'/production.html',where:'the Production page'},
  databricks:{name:'Databricks',page:'/databricks.html',where:'the Databricks page'},
  apis:{name:'Web APIs',page:'/apis.html',where:'the Web APIs page'},
};
function roadmapCard(task){
  const day=task.trackDay,done=routineDone(task),about=ROADMAP_CARDS[task.track];
  const count=TrackPlan.tally(task.track,trackSources[task.track],trackTicks[task.track])[task.dayKey]||{total:0,ticked:0};
  const card=html('article',`topic-card track-card ${task.track}-card`+(done?' done':''));card.dataset.dayKey=task.dayKey;
  card.appendChild(html('div','topic-top',`<span class="tag tag-${task.track}">${about.name} · ${escapeHtml(day.label)}</span><span class="stage-chip">${count.ticked} of ${count.total} lines ticked</span><span class="topic-time">~${formatMinutes(task.minutes)}</span>`));
  card.appendChild(html('h3','',escapeHtml(day.title)));
  card.appendChild(html('p','topic-why',escapeHtml(day.blocks.find(b=>b.t==='p'&&/^About /.test(b.text))?.text||`A day of the ${about.name} roadmap.`)));
  // "Learn with ChatGPT", as on the roadmap page: the theory in depth, then the hands-on part.
  const mode=AiMode.of(day);
  if(mode)card.appendChild(html('div',`ai-mode ai-mode-${mode.id}`,`<p><strong>${escapeHtml(mode.name)}.</strong> ${escapeHtml(mode.text)}</p>`));
  // Its warm-up asks other questions than Today does.
  const warmup=recallBank?RecallPlan.warmup(recallBank,trackTicks,task.track,day.number,Object.keys(progress.recall.days?.[todayIso()]||{})):[];
  card.appendChild(chatGptLink(AiTutor.roadmapLink(day,task.track,warmup)));
  const actions=html('div','topic-actions');
  if(done)actions.appendChild(DONE_NOTE());
  const open=html('a',done?'button-quiet':'button-primary',done?'Open the day':count.ticked?`Continue ${escapeHtml(day.label)}`:`Start ${escapeHtml(day.label)}`);open.href=`${about.page}#day-${day.number}`;
  actions.appendChild(open);
  if(!done)actions.appendChild(html('span','muted',`Tick its lines on ${about.where}; the day completes when all are ticked.`));
  card.appendChild(actions);
  return card;
}
// Questions on what was already learned, first thing on Today: five a day, only from lines ticked on the roadmap
// pages (RecallPlan). ChatGPT asks and checks them; its scores are pasted back here and decide when each comes back.
function recallToday(routine,more=0){
  if(!recallBank)return [];
  const lesson=routine.tasks.find(t=>t.type==='track')?.dayKey||'';
  const {questions,changed}=RecallPlan.forDay(progress.recall,recallBank,trackTicks,todayIso(),{marks:progress.checked,skipDay:lesson,more});
  if(changed)persistSoon();
  return questions;
}
const recallRating=q=>progress.recall.answers[q.id]?.[todayIso()];
const recallAbout=q=>ROADMAP_CARDS[q.track]||{name:'Spark',page:'/roadmap.html'};
// The learner's own rating, for a day without ChatGPT or to correct a score.
function rateRecall(q,result){
  const ratings=progress.recall.answers[q.id]||={};
  // Pressing the chosen rating again takes it back.
  if(RecallPlan.levelOf(ratings[todayIso()])===result)delete ratings[todayIso()];else ratings[todayIso()]=result;
  if(!Object.keys(ratings).length)delete progress.recall.answers[q.id];
  persistProgress();refresh();
  const row=[...document.querySelectorAll('.recall-row')].find(r=>r.dataset.questionId===q.id);
  row?.querySelector(`[data-result="${result}"]`)?.focus({preventScroll:true});
}
// What the card shows besides the questions: the paste box, the own-rating buttons, and the last message.
const recallUi={paste:false,self:false,note:''};
// Saves the scores of ChatGPT's result block. Returns false if there is nothing in it for these questions.
function saveRecallResult(text){
  const {found,saved}=RecallPlan.applyResult(progress.recall,text,todayIso());
  recallUi.paste=!saved;
  recallUi.note=saved?`Saved ${saved} score${saved===1?'':'s'} from ChatGPT.`
    :found?'These scores belong to other questions. Copy the result of today’s check.'
    :'No result found. In ChatGPT, copy the last block (it starts with “LMS result”), then paste it here. No block yet? Write “stop” in the chat.';
  if(saved)persistProgress();
  refresh();
  if(!saved)document.querySelector('.recall-paste textarea')?.focus();
  return saved>0;
}
async function pasteRecallResult(){
  let text='';
  try{text=await navigator.clipboard.readText();}
  // The browser may refuse to read the clipboard: then the learner pastes into the box.
  catch{recallUi.paste=true;recallUi.note='Paste ChatGPT’s result into the box.';refresh();document.querySelector('.recall-paste textarea')?.focus();return;}
  saveRecallResult(text);
}
function recallCard(questions,routine){
  const done=questions.every(recallRating),today=todayIso(),open=questions.filter(q=>!recallRating(q));
  const card=html('article','topic-card recall-card'+(done?' done':''));
  if(open.length){
    card.appendChild(html('p','topic-why','Answer from memory in ChatGPT. It checks each answer, gives you feedback and a score. Then copy its result and paste it here: the score decides when a question comes back.'));
    const actions=chatGptLink(AiTutor.recallLink(open.map(q=>({...q,from:recallAbout(q).name,missed:progress.recall.missed?.[q.id]||''})),today));
    const paste=html('button','button-secondary','Paste the result');paste.type='button';paste.addEventListener('click',pasteRecallResult);
    actions.querySelector('a').after(paste);card.appendChild(actions);
  }
  if(recallUi.paste&&open.length){
    const label=html('label','recall-paste','<span>ChatGPT’s result</span>'),box=document.createElement('textarea');
    box.rows=4;box.placeholder='LMS result '+today;
    // A pasted result is saved at once; typing waits until it reads as one.
    box.addEventListener('input',()=>{if(Object.keys(RecallPlan.parseResult(box.value).scores).length)saveRecallResult(box.value);});
    label.appendChild(box);card.appendChild(label);
  }
  const note=html('p','recall-note',escapeHtml(recallUi.note));note.setAttribute('role','status');note.hidden=!recallUi.note;card.appendChild(note);
  const list=html('ol','recall-list');
  for(const q of questions){
    const rating=recallRating(q),level=RecallPlan.levelOf(rating),about=recallAbout(q),row=html('li','recall-row'+(rating?' done':''));row.dataset.questionId=q.id;
    row.appendChild(html('p','recall-text',InterviewMarkdown.inline(q.text)));
    const missed=rating&&progress.recall.missed?.[q.id];
    if(missed)row.appendChild(html('p','recall-missed',`<strong>Missed:</strong> ${InterviewMarkdown.inline(missed)}`));
    const foot=html('div','recall-foot'),from=html('a','recall-from',escapeHtml(`${about.name} · ${q.label}`));
    from.href=`${about.page}#day-${q.number}`;from.title=`Open ${q.label}: ${q.dayTitle}`;foot.appendChild(from);
    if(rating){
      const st=RecallPlan.state(progress.recall.answers[q.id]);
      foot.appendChild(html('span',`recall-score is-${level}`,Number.isInteger(rating)?`${rating}/5`:RecallPlan.RESULTS[level]));
      foot.appendChild(html('span','recall-next',st.finished?'Known three times in a row: finished':`Comes back ${escapeHtml(shortDate(st.next))}`));
    }
    if(recallUi.self){
      const rate=html('div','recall-rate');rate.setAttribute('role','group');rate.setAttribute('aria-label','How well did you answer?');
      for(const [result,label]of Object.entries(RecallPlan.RESULTS)){
        const b=html('button','',label);b.type='button';b.dataset.result=result;b.setAttribute('aria-pressed',String(level===result));
        b.addEventListener('click',()=>rateRecall(q,result));rate.appendChild(b);
      }
      foot.appendChild(rate);
    }
    row.appendChild(foot);list.appendChild(row);
  }
  card.appendChild(list);
  card.appendChild(html('p','recall-rule','A score of 1–2 comes back tomorrow, 3 in 3 days, and 4–5 in 7 days, then in 21. Three good scores in a row finish a question.'));
  const actions=html('div','topic-actions');
  if(done){
    actions.appendChild(DONE_NOTE());
    const have=questions.map(q=>q.id),learned=RecallPlan.learned(recallBank,trackTicks,routine.tasks.find(t=>t.type==='track')?.dayKey);
    const next=RecallPlan.pick(learned,progress.recall.answers,today,{have,marks:progress.checked}).length;
    if(next){const more=html('button','button-quiet',`${next} more question${next===1?'':'s'}`);more.type='button';more.addEventListener('click',()=>{recallUi.note='';recallToday(routine,next);persistProgress();refresh();});actions.appendChild(more);}
  }
  const self=html('button','link-btn',recallUi.self?'Hide my own rating':'No ChatGPT? Rate yourself');self.type='button';self.setAttribute('aria-pressed',String(recallUi.self));
  self.addEventListener('click',()=>{recallUi.self=!recallUi.self;refresh();});actions.appendChild(self);
  card.appendChild(actions);
  return card;
}
function deadlineStrip(project,viewed=todayIso()){
  const today=todayIso(),done=t=>DeadlinePlan.done(progress,project,t);
  const left=Math.max(0,PrepEngine.dayNumber(project.due)-PrepEngine.dayNumber(today));
  const days=[...new Set(project.tasks.map(t=>t.day))].map(day=>{
    const date=DeadlinePlan.plannedDate(project,{day}),tasks=project.tasks.filter(t=>t.day===day);
    const cls=tasks.every(done)?' done':date===viewed?' today':'';
    return `<li class="deadline-day${cls}"><span>Day ${day} · ${escapeHtml(shortDate(date))}</span><strong>${tasks.map(t=>`<span class="${done(t)?'is-done':''}">${escapeHtml(t.code)}</span>`).join(' ')}</strong></li>`;
  }).join('');
  const tasksDone=project.tasks.filter(done).length;
  const strip=html('div','deadline-strip',`<div class="deadline-strip-head"><div><span class="mini-label">${escapeHtml(project.source)} · comes first</span><strong>${escapeHtml(project.title)}</strong></div><div class="deadline-score"><strong>${DeadlinePlan.points(progress,project)} / ${project.tasks.reduce((n,t)=>n+t.points,0)}</strong><span>points done · ${tasksDone}/${project.tasks.length} tasks · ${left?`${left} day${left===1?'':'s'} to the deadline`:'due today'}</span></div></div><ol class="deadline-days">${days}</ol><p class="deadline-note">Due ${escapeHtml(project.dueText)}. ${project.kit?`Solve it in the browser (the brief first, then each task with checks), or download the starter kit and work in the <code>${escapeHtml(project.kit.folder)}</code> folder on your computer. `:''}The regular topic and four problems pause until it's done.</p>`);
  if(project.kit){
    const row=strip.appendChild(html('div','deadline-kit'));row.append(playerLink(project,null),kitDownload(project));
    const about=strip.appendChild(html('details','deadline-about','<summary>About the project: the story, what you practise, all tasks</summary>'));
    withKit(project,about.appendChild(html('div','deadline-text')),kit=>kit?kitParts(kit.overview):'<p class="muted">Couldn\'t load the project description.</p>','<p class="muted">Loading…</p>');
  }
  return strip;
}
// Today or tomorrow: tomorrow is a preview of the plan if today's gets finished,
// and anything done from it now is kept for tomorrow.
let planDay='today';
function renderDaySwitch(routine){
  const tomorrow=planDay==='next';
  document.getElementById('today-date').textContent=new Date(routine.date+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  document.getElementById('today-title').textContent=tomorrow?'Tomorrow':'Today';
  const sub=document.getElementById('today-sub');
  sub.textContent=tomorrow
    ? (routine.preview?'A preview, assuming today’s plan gets finished. Do any of it now if you want: tomorrow keeps it.':'You started tomorrow’s plan early. It is saved and opens as it is tomorrow.')
    : routine.tasks.some(t=>t.type==='deadline')?'Your deadline project comes first, task by task.':({aws:'One big topic or two small ones, four problems, and a day of the AWS roadmap.',blockm:'One big topic or two small ones, four problems, and a day of the Data Warehouse roadmap.',spark:'One big topic or two small ones, four problems, and a day of the Spark course.',zillacode:'One big topic or two small ones, four problems, and four Zillacode problems.',production:'One big topic or two small ones, four problems, and a day of the Production roadmap.',databricks:'One big topic or two small ones, four problems, and a day of the Databricks roadmap.',apis:'One big topic or two small ones, four problems, and a day of the Web APIs roadmap.'})[routine.tasks.find(t=>t.type==='track')?.track]||'One big topic or two small ones, then four problems.';
  let bar=document.getElementById('day-switch');
  if(!bar){
    bar=html('div','day-switch');bar.id='day-switch';bar.setAttribute('role','group');bar.setAttribute('aria-label','Which day');
    for(const [value,label]of [['today','Today'],['next','Tomorrow']]){
      const b=html('button','',label);b.type='button';b.dataset.planDay=value;
      b.addEventListener('click',()=>{planDay=value;renderRoutineDashboard();});bar.appendChild(b);
    }
    sub.after(bar);
  }
  bar.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.planDay===planDay)));
}
function renderRoutineDashboard() {
  const routine=routineFor(planDay==='next'?tomorrowIso():todayIso());
  renderDaySwitch(routine);
  const deadlineTasks=routine.tasks.filter(t=>t.type==='deadline');
  const topics=routine.tasks.filter(t=>t.type==='learn'),problems=routine.tasks.filter(t=>t.problem),checkpoints=routine.tasks.filter(t=>t.type==='checkpoint');
  // Not in tomorrow's preview (tomorrow asks about what is ticked by then) and not while a deadline project owns the day.
  const recall=planDay==='next'||deadlineTasks.length?[]:recallToday(routine),recallMinutes=recall.length*RecallPlan.MINUTES;
  const done=routine.tasks.filter(routineDone).length+(recall.length&&recall.every(recallRating)?1:0),total=routine.tasks.length+(recall.length?1:0),minutes=routine.tasks.reduce((n,t)=>n+(Number(t.minutes)||0),recallMinutes);
  const complete=total>0&&done===total;
  document.getElementById('today-progress').innerHTML=`<div class="ring${complete?' complete':''}" style="--pct:${total?Math.round(done/total*100):0}" role="img" aria-label="${done} of ${total} tasks done"><span>${done}/${total}</span></div><div class="day-progress-text"><strong>${complete?'Day complete':`${total-done} task${total-done===1?'':'s'} left`}</strong><span>About ${formatMinutes(minutes)} planned</span></div>`;
  const el=document.getElementById('daily-plan');el.innerHTML='';
  if(deadlineTasks.length){
    const project=deadlineTasks[0].deadline.project;
    const section=planSection(project.short,`${deadlineTasks.length} task${deadlineTasks.length===1?'':'s'}`,'~'+formatMinutes(deadlineTasks.reduce((n,t)=>n+t.minutes,0)));
    section.appendChild(deadlineStrip(project,routine.date||todayIso()));
    deadlineTasks.forEach(t=>section.appendChild(deadlineCard(t)));el.appendChild(section);
  }
  if(recall.length){
    const section=planSection('Remember',`${recall.length} question${recall.length===1?'':'s'}`,`~${formatMinutes(recallMinutes)} · only from what you ticked as learned`);
    section.appendChild(recallCard(recall,routine));el.appendChild(section);
  }
  if(topics.length){
    const big=topics.length===1&&topics[0].size==='big';
    const section=planSection('Learn',big?'1 big topic':`${topics.length} small topic${topics.length===1?'':'s'}`,'~'+formatMinutes(topics.reduce((n,t)=>n+t.minutes,0)));
    topics.forEach(t=>section.appendChild(topicCard(t)));el.appendChild(section);
  }
  if(problems.length){
    const fresh=problems.filter(t=>t.type!=='review').length,reviews=problems.length-fresh;
    const section=planSection('Solve',`${problems.length} problem${problems.length===1?'':'s'}`,[fresh?`${fresh} new`:'',reviews?`${reviews} re-solve${reviews===1?'':'s'}`:''].filter(Boolean).join(' · '));
    // The daily problems are where working without AI is trained every day; "Needed help" brings a problem back soon.
    section.appendChild(html('p','solve-rule','<strong>AI closed.</strong> Try each one alone for 25 minutes; the docs are fine. If you then use AI or a solution, rate it “Needed help”, and it comes back soon.'));
    const list=html('ol','problem-list');problems.forEach((t,i)=>list.appendChild(problemRow(t,i)));section.appendChild(list);el.appendChild(section);
  }
  if(checkpoints.length){const section=planSection('Checkpoint','',`Earns your next level`);checkpoints.forEach(t=>section.appendChild(checkpointCard(t)));el.appendChild(section);}
  // The data engineering track: one roadmap or course day, or four Zillacode problems.
  for(const t of routine.tasks.filter(t=>t.type==='track')){
    const section=planSection(TrackPlan.NAMES[t.track],t.track==='zillacode'?`${t.problems.length} problems`:'1 day','~'+formatMinutes(t.minutes));
    section.appendChild(trackCard(t));el.appendChild(section);
  }
  if(!routine.tasks.length)el.appendChild(html('p','plan-empty',`Nothing is planned for ${planDay==='next'?'tomorrow':'today'}. Open Local exercises to see what your next level needs.`));
  renderCoachDetails();
}
// Days with any recorded study: rated problems, finished lessons, topic sessions, project tasks and recall questions.
function studyCounts(){
  const counts=new Map(),add=date=>counts.set(date,(counts.get(date)||0)+1);
  for(const logs of Object.values(progress.log))for(const [date]of PrepEngine.cleanLog(logs,todayIso()))add(date);
  for(const entry of Object.values(progress.lessons))if(entry.status==='done'&&entry.date)add(entry.date);
  for(const [date,day]of Object.entries(progress.activity||{}))for(const key of Object.keys(day||{}))if(key.startsWith('topic:'))add(date);
  for(const date of new Set(Object.values(progress.recall?.answers||{}).flatMap(ratings=>Object.keys(ratings))))add(date);
  for(const [key,tick]of Object.entries(progress.checked||{}))if((key.startsWith('deadline:')||/^zillacode:\d+$/.test(key))&&tick?.on)add(tick.on);
  return counts;
}
function renderCoachDetails() {
  if(!catalog.skills.length)return;
  const lessons=catalog.lessons||[];
  const watched=lessons.filter(l=>getLessonStatus(l)==='done').length;
  document.getElementById('profile-avatar').textContent=email?email[0].toUpperCase():'Y';
  const counts=studyCounts();
  let streak=0;for(let d=counts.get(todayIso())?todayIso():PrepEngine.addDays(todayIso(),-1);counts.get(d);d=PrepEngine.addDays(d,-1))streak++;
  const solvedProblems=Object.values(progress.log).filter(l=>PrepEngine.cleanLog(l,todayIso()).length).length;
  const days=[];for(let i=6;i>=0;i--){const date=PrepEngine.addDays(todayIso(),-i);days.push({date,value:counts.get(date)||0});}
  const max=Math.max(1,...days.map(d=>d.value));
  document.getElementById('weekly-activity').innerHTML=`<div class="rail-card activity-card"><h3>This week</h3><div class="rail-stats"><div><strong>${streak}</strong><span>day streak</span></div><div><strong>${solvedProblems}</strong><span>problems tried</span></div></div><div class="week-bars">${days.map(d=>`<div title="${d.date}: ${d.value} study activities"><span class="week-bar${d.date===todayIso()?' today':d.value?' on':''}" style="height:${Math.max(4,d.value/max*56)}px"></span><small>${new Date(d.date+'T12:00:00').toLocaleDateString('en',{weekday:'narrow'})}</small></div>`).join('')}</div></div>`;
  const needs=PrepEngine.skillNeeds(catalog.skills,progress,plan.problems,todayIso(),Number(progress.profile.target));
  const weak=needs.find(s=>s.help>0);
  document.getElementById('coach-insight').innerHTML=weak
    ?`<div class="rail-card insight-card"><span class="mini-label">Sticking point</span><p class="note-title">${escapeHtml(weak.skill.title)}</p><p>${escapeHtml(weak.reason)}</p><a href="#skill-${weak.skill.id}">Practise its exercise →</a>${courseSyncError?`<p role="status">${escapeHtml(courseSyncError)}</p>`:''}</div>`
    :`<div class="rail-card insight-card"><span class="mini-label">Python Deep Dive</span><p class="note-title">${watched} of ${lessons.length} lessons done</p><progress max="${lessons.length||1}" value="${watched}" aria-label="Course completion" style="width:100%"></progress><p>Your topics include these lessons; finished ones are skipped.</p><a href="/courses.html">Open Python Deep Dive →</a>${courseSyncError?`<p role="status">${escapeHtml(courseSyncError)}</p>`:''}</div>`;
}
// ------------------------------------------------------------- study with AI
// Opens ChatGPT or Claude with a prompt for this topic in the message box. The
// prompt is also copied, so it can be pasted if a site ignores the pre-fill.
const AI_VERBS={learn:'Learn',build:'Build',explain:'Practise'};
const SPARK_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3"/></svg>';
function skillLessons(skill){return (skill.lessonIds||[]).map(lessonById).filter(Boolean);}
function aiButtons(kind,context){
  const box=html('div','ai-actions');
  box.appendChild(html('span','ai-kind',AI_VERBS[kind]));
  const note=html('span','ai-note');note.setAttribute('role','status');
  for(const link of AiTutor.links(kind,context)){
    const a=html('a','ai-btn ai-'+link.id,`${SPARK_ICON}<span><span class="ai-verb">${AI_VERBS[kind]} with </span>${link.name}</span>`);
    a.setAttribute('aria-label',`${AI_VERBS[kind]} with ${link.name}`);
    a.href=link.url;a.target='_blank';a.rel='noopener';
    a.title=`Opens ${link.name} with a prompt about “${context.task?context.task.title:context.skill.title}” in the message box`;
    a.addEventListener('click',()=>{
      navigator.clipboard?.writeText(link.prompt).then(()=>{note.textContent='Prompt copied too: paste it if the box is empty.';},()=>{});
    });
    box.appendChild(a);
  }
  box.appendChild(note);
  return box;
}

// ----------------------------------------------------------- local exercises
// One hands-on exercise per topic: the topic's work lab when it has one, or its
// "Try it" exercise. Whichever of the two was practised last is shown.
let exerciseFilter='all';
// Read straight from the log: an exercise not yet practised is not in byId.
function exerciseState(p){return PrepEngine.state(progress.log[p.id],p.difficulty,todayIso());}
function topicExercise(skill){
  const lab=byId.get('lab:'+skill.id);
  const own=progress.exercises['daily:'+skill.id+':work']||byId.get('daily:'+skill.id+':work')||PrepEngine.applicationProblem(skill,null,skill.exercise);
  const last=p=>p&&exerciseState(p).last?.[0]||'';
  return lab&&last(lab)>=last(own)?lab:own;
}
function registerExercise(problem){
  if(byId.has(problem.id))return;
  byId.set(problem.id,problem);plan.problems.push(problem);
  if(problem.id.startsWith('daily:'))progress.exercises[problem.id]=problem;
}
function exerciseStatus(st){
  const today=todayIso();
  if(!st.started)return {key:'new',text:'Not tried'};
  if(st.last[0]===today)return {key:'done',text:`${RESULTS[st.last[1]]} today · ${reviewText(st)}`};
  if(isDue(st,today))return {key:'due',text:`Re-solve due · last time: ${RESULTS[st.last[1]].toLowerCase()}`};
  return {key:'done',text:`${RESULTS[st.last[1]]} on ${shortDate(st.last[0])} · ${reviewText(st)}`};
}
function exerciseRow(skill){
  const p=topicExercise(skill),st=exerciseState(p),status=exerciseStatus(st),level=PrepEngine.competency(progress,skill.id);
  const row=html('li','problem-row ex-row'+(status.key==='done'?' done':''));row.id='skill-'+skill.id;row.dataset.problemId=p.id;row.dataset.status=status.key;
  const check=html('button','problem-check',status.key==='done'?SVG.check:'');check.type='button';
  check.setAttribute('aria-label',(st.started?'Rate a new attempt at ':'Finish ')+skill.title);
  check.addEventListener('click',()=>{registerExercise(p);openPracticeFeedback(p);});
  const body=html('div','problem-body');
  body.appendChild(html('div','problem-title',`<span>${escapeHtml(skill.title)}</span>`));
  const meta=[areaTag(skill.area),`<span class="diff diff-${String(p.difficulty).toLowerCase()}">${escapeHtml(p.difficulty)}</span>`,`~${p.minutes||15} min`,escapeHtml(['Not learned yet','Learned','Applied','Can explain'][level]),`<span class="ex-status ex-${status.key}">${escapeHtml(status.text)}</span>`];
  body.appendChild(html('div','problem-meta',meta.join('<span class="sep">·</span>')));
  body.appendChild(html('p','problem-exercise',escapeHtml(p.body||skill.exercise)));
  body.appendChild(aiButtons('build',{skill,exercise:p.body||skill.exercise}));
  const actions=html('div','problem-actions');
  const online=OnlineRuntime.practice(p,skill.area);
  if(online){const solve=html('a','button-secondary',escapeHtml(online.label)+(online.external?'':' ↗'));solve.href=online.url;solve.target='_blank';solve.rel='noopener';actions.appendChild(solve);}
  actions.appendChild(localKitLink('topic-'+skill.id,'Download','button-quiet',skill.title));
  row.append(check,body,actions);
  return row;
}
// Local exercises: every task of a current deadline project, in plan order.
function renderDeadlineExercises(){
  const el=document.getElementById('deadline-exercises'),section=document.getElementById('deadline-section');if(!el)return;
  const projects=DeadlinePlan.PROJECTS.filter(p=>todayIso()<=p.due);
  section.hidden=!projects.length;document.querySelector('[data-jump="deadline-section"]').hidden=!projects.length;
  el.innerHTML='';
  for(const project of projects){
    el.appendChild(deadlineStrip(project));
    const list=html('div','deadline-list');
    for(const t of project.tasks)list.appendChild(deadlineCard({type:'deadline',projectId:project.id,taskId:t.id,minutes:t.minutes,deadline:{project,task:t}},{compact:true}));
    el.appendChild(list);
  }
}
function renderLocalExercises(){
  renderDeadlineExercises();
  const head=document.querySelector('[data-panel="exercises"] > .page-head');
  if(head&&!document.getElementById('kits-all')){
    const box=html('div','page-actions'),all=localKitLink('all','Download every exercise','button-primary');
    all.id='kits-all';all.title='Every topic exercise, reviewed project and interview task set with its starter files and data, in one folder. No answers inside.';
    box.appendChild(all);head.appendChild(box);
  }
  const el=document.getElementById('topic-exercises');if(!el||!catalog.skills.length)return;
  el.innerHTML='';
  const rows=catalog.skills.map(skill=>({skill,status:exerciseStatus(exerciseState(topicExercise(skill))).key}));
  const count=key=>rows.filter(r=>key==='all'||r.status===key).length;
  const filters=html('div','filter-chips');filters.setAttribute('role','group');filters.setAttribute('aria-label','Show exercises');
  for(const [key,label]of [['all','All'],['new','Not tried'],['due','Due'],['done','Done']]){
    const b=html('button','chip'+(exerciseFilter===key?' active':''),`${label} <span>${count(key)}</span>`);b.type='button';b.setAttribute('aria-pressed',String(exerciseFilter===key));
    b.addEventListener('click',()=>{exerciseFilter=key;renderLocalExercises();});filters.appendChild(b);
  }
  el.appendChild(filters);
  for(const [lvl,name]of [[1,'Junior'],[2,'Middle'],[3,'Strong Middle']]){
    const shown=rows.filter(r=>r.skill.level===lvl&&(exerciseFilter==='all'||r.status===exerciseFilter));
    if(!shown.length)continue;
    const group=html('section','ex-group');
    group.appendChild(html('h3','ex-group-title',`${name} <span class="muted">${shown.length} exercise${shown.length===1?'':'s'}</span>`));
    const list=html('ol','problem-list');shown.forEach(r=>list.appendChild(exerciseRow(r.skill)));group.appendChild(list);el.appendChild(group);
  }
  if(!el.querySelector('.ex-group'))el.appendChild(html('p','plan-empty','No exercises match this filter.'));
}
