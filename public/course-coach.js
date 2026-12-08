let currentView = 'today';
let courseSyncError = '';
let readerLessonId = '';
let courseBrowserOpen = false;
let courseSaveChain = Promise.resolve();
let restoredTarget = '';
function restoreViewTarget() {
  const id=location.hash.slice(1);
  if(id===restoredTarget || !(id.startsWith('skill-')||id.startsWith('source-')))return;
  const target=document.getElementById(id);if(!target)return;
  restoredTarget=id;target.open=true;
  if(id.startsWith('skill-'))openSkills.add(id.slice(6));
  else openSources.add(id.slice(7));
  requestAnimationFrame(()=>target.scrollIntoView());
}
const VIEW_NAMES = { today:'Today', learning:'Learning path', practice:'Practice studio', assessments:'Real assessments', progress:'My progress', competence:'Evidence', settings:'Profile & preferences' };
function routeView() {
  const hash = location.hash.slice(1);
  const aliases = { 'practice-library':'practice', 'reviews':'practice', 'sources':'assessments', 'growth':'settings', 'skill-path':'learning', 'daily-plan':'today' };
  const view = VIEW_NAMES[hash] ? hash : aliases[hash] || (hash.startsWith('skill-') ? 'learning' : hash.startsWith('source-') ? 'assessments' : 'today');
  currentView = view;
  document.querySelectorAll('[data-panel]').forEach(p => p.hidden=p.dataset.panel!==view);
  document.querySelectorAll('[data-view]').forEach(a => { a.classList.toggle('active',a.dataset.view===view); if(a.dataset.view===view)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current'); });
  document.getElementById('view-label').textContent=VIEW_NAMES[view];
  document.title=VIEW_NAMES[view]+' · SaidakbaR * LMS';
  if(hash.startsWith('source-')||hash.startsWith('skill-'))restoreViewTarget();
  else window.scrollTo(0,0);
}
function showView(view) {
  if(location.hash!=='#'+view)location.hash=view;
  currentView=view;
  document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==view);
}
window.addEventListener('hashchange',routeView);
routeView();
document.getElementById('adjust-plan').addEventListener('click',()=>showView('settings'));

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
function markLesson(id,status='done') {
  const lesson=lessonById(id);if(!lesson)return;
  progress.lessons[id]={status,date:todayIso(),dirty:!!email};
  const activity=progress.activity[todayIso()]||={};if(status==='done')activity['lesson:'+id]='Lesson · '+id;else delete activity['lesson:'+id];
  progress.courseProgress[lesson.videoId]=status;
  persistProgress();saveCourseStatus(lesson,status);refresh();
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
  markLesson(readerLessonId);
  const routine=progress.routines[todayIso()];
  for(const task of routine?.tasks||[])if(task.lessonId===readerLessonId)progress.checked[routineTaskKey(task)]=true;
  persistProgress();document.getElementById('lesson-reader').close();refresh();
});
function routineTaskKey(task){return `routine:${todayIso()}:${task.type}:${task.action?.id||task.lessonId||task.skillId||task.problemId}`;}
function invalidateRoutine(){delete progress.routines[todayIso()];}
function routineToday() {
  const stamp=JSON.stringify([progress.profile.target,progress.profile.minutes,progress.profile.focus,progress.profile.levelGoal]);
  let stored=progress.routines[todayIso()];
  let changed=false;
  // The stamp records the settings the checklist was planned with. A change from
  // any path (another device, the current-role menu) replans; ticks are kept by key.
  if(stored&&stored.stamp!==undefined&&stored.stamp!==stamp)stored=null;
  if(!stored){
    const daily=buildCompetenceRoutine();
    stored={stamp,budget:daily.budget,createdAt:Date.now(),tasks:daily.tasks.map(t=>({type:t.type,skillId:t.skill?.id,lessonId:t.lesson?.id,problemId:t.problem?.id,action:t.action,minutes:t.minutes,reason:t.reason,exercise:t.exercise,revisit:t.revisit||false}))};
    progress.routines[todayIso()]=stored;
    for(const date of Object.keys(progress.routines).sort().slice(0,-90))delete progress.routines[date];
    changed=true;
  }
  // Give short course exercises stable identities so they can be reviewed too.
  // This also upgrades saved checklists without replacing their tasks or ticks.
  for(const task of stored.tasks.filter(t=>t.type==='apply')){
    const skill=skillById(task.skillId);if(!skill)continue;
    const lesson=lessonById(stored.tasks.find(t=>t.type==='learn'&&t.skillId===task.skillId)?.lessonId);
    const problem=progress.exercises[task.problemId]||PrepEngine.applicationProblem(skill,lesson,task.exercise||skill.exercise);
    if(!progress.exercises[problem.id]){progress.exercises[problem.id]=problem;changed=true;}
    if(task.problemId!==problem.id){task.problemId=problem.id;changed=true;}
    if(!byId.has(problem.id)){byId.set(problem.id,problem);plan.problems.push(problem);}
  }
  if(changed)persistSoon();
  return {...stored,tasks:stored.tasks.map(t=>({...t,skill:skillById(t.skillId),lesson:lessonById(t.lessonId),problem:byId.get(t.problemId)})).filter(t=>t.skill||t.problem||t.action).filter(t=>{
    if(!t.problem)return true;
    const st=stateOf(t.problem.id);
    // Keep today's completed work visible, but do not revive retired problems
    // from an older saved checklist after the scheduling rules change.
    return !st.retired||st.last?.[0]===todayIso();
  })};
}
function routineDone(task) {
  if(task.action&&task.action.kind!=='project')return competenceActionDone(task.action);
  if(progress.checked[routineTaskKey(task)])return true;
  if(task.problem)return stateOf(task.problem.id).last?.[0]===todayIso();
  if(task.lesson&&!task.revisit)return getLessonStatus(task.lesson)==='done';
  return false;
}
function finishBlock(task){
  if(task.problem){openPracticeFeedback(task.problem);return;}
  progress.checked[routineTaskKey(task)]=true;
  if(!task.lesson&&!task.problem){const activity=progress.activity[todayIso()]||={};activity['block:'+(task.action?.id||task.skillId)]=task.skill?.title||task.action?.title||'Working block';}
  if(task.lesson)markLesson(task.lesson.id);
  else if(task.skill){const old=progress.skills[task.skill.id]||{};progress.skills[task.skill.id]={...old,level:Math.max(1,Number(old.level)||0),date:todayIso()};}
  persistProgress();refresh();
}
function openPracticeFeedback(problem) {
  const dialog=document.getElementById('practice-feedback');
  document.getElementById('practice-feedback-problem').textContent=problem.title;
  document.getElementById('practice-feedback-hint').textContent=problem.difficulty==='Easy'
    ? 'Easy question · Two “Easy for me” attempts, spaced to the scheduled review date, end automatic reviews.'
    : `${problem.difficulty} question · Your rating and previous attempts decide the next review. Successful reviews gradually move further apart.`;
  const options=document.getElementById('practice-feedback-options');options.innerHTML='';
  const today=todayIso(),current=stateOf(problem.id);
  for(const result of ['help','hard','ok','easy']){
    const nextState=PrepEngine.state(logWithRating(problem.id,result),problem.difficulty,today);
    const button=document.createElement('button');button.type='button';button.className='practice-feedback-option';
    button.dataset.rating=result;
    button.setAttribute('aria-pressed',String(current.last?.[0]===today&&current.last[1]===result));
    const label=document.createElement('strong');label.textContent=RESULTS[result];
    const next=document.createElement('span');next.textContent=reviewText(nextState);
    button.append(label,next);
    button.addEventListener('click',()=>{
      dialog.close();rate(problem.id,result);
      [...document.querySelectorAll('#daily-plan [data-problem-id]')].find(card=>card.dataset.problemId===problem.id)?.querySelector('.daily-practice-feedback button')?.focus();
    });
    options.appendChild(button);
  }
  if(!dialog.open)dialog.showModal();
}
document.getElementById('practice-feedback-cancel').addEventListener('click',()=>document.getElementById('practice-feedback').close());
let todayTool='All';
function taskTool(task){const area=task.skill?.area||task.problem?.track;if(task.action)return 'Skill checks';if(area==='Python'||area==='Advanced Python'||area==='py')return 'Python';if(area==='SQL'||area==='sql')return 'SQL';if(area==='PySpark'||area==='spark')return 'PySpark';return 'Other engineering';}
function renderRoutineDashboard() {
  const routine=routineToday();const done=routine.tasks.filter(routineDone).length;const minutes=routine.tasks.reduce((n,t)=>n+t.minutes,0);
  document.getElementById('routine-overview').innerHTML=`<div class="checklist-summary"><strong>${done} / ${routine.tasks.length} finished</strong><span>About ${minutes} minutes planned</span><a href="#competence">View evidence →</a></div>`;
  const tools=['All',...new Set(routine.tasks.map(taskTool))];const filter=document.getElementById('today-tool-filter');filter.innerHTML='';
  for(const tool of tools){const button=document.createElement('button');button.type='button';button.textContent=tool;button.className=todayTool===tool?'selected':'';button.setAttribute('aria-pressed',String(todayTool===tool));button.addEventListener('click',()=>{todayTool=tool;renderRoutineDashboard();});filter.appendChild(button);}
  const el=document.getElementById('daily-plan');el.innerHTML='';
  for(const tool of tools.slice(1).filter(t=>todayTool==='All'||todayTool===t)){
    const section=document.createElement('section');section.className='checklist-group';section.innerHTML=`<h2>${escapeHtml(tool)}</h2>`;
    for(const task of routine.tasks.filter(t=>taskTool(t)===tool)){
      const complete=routineDone(task);const card=document.createElement('article');card.className='routine-card checklist-row'+(complete?' done':'');
      if(task.problem)card.dataset.problemId=task.problem.id;
      const title=(task.type==='apply'?'Try it: '+task.skill?.title:null)||task.action?.title||task.lesson?.title||task.skill?.title||task.problem?.title||'Practice';
      const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=complete;checkbox.setAttribute('aria-label','Complete '+title);
      if(task.action&&task.action.kind!=='project')checkbox.disabled=true;
      checkbox.addEventListener('change',()=>{
        if(task.problem){
          if(checkbox.checked){checkbox.checked=complete;openPracticeFeedback(task.problem);}
          else undo(task.problem.id);
          return;
        }
        if(checkbox.checked){if(task.action){progress.checked[routineTaskKey(task)]=true;persistProgress();refresh();}else finishBlock(task);}
        else{delete progress.checked[routineTaskKey(task)];delete progress.activity[todayIso()]?.['block:'+(task.action?.id||task.skillId)];if(task.lesson)markLesson(task.lesson.id,'not_watched');persistProgress();refresh();}
      });
      card.appendChild(checkbox);const body=document.createElement('div');body.className='checklist-row-body';body.innerHTML=`<h3>${escapeHtml(title)}</h3><div class="checklist-meta">${task.minutes} min · ${task.action?'Scored evidence':task.lesson?'Course lesson':task.problem?'Practice':'Learn & apply'}</div>`;
      if(task.type==='apply'||task.problem?.platform==='Daily exercise'){const exercise=document.createElement('p');exercise.className='activity-note';exercise.textContent=task.exercise||task.problem?.body||task.skill.exercise;body.appendChild(exercise);}
      const actions=document.createElement('div');actions.className='checklist-actions';
      const open=document.createElement(task.problem&&!task.problem.url?.startsWith('#')?'a':'button');
      if(open.tagName==='BUTTON')open.type='button';else{open.href=problemUrl(task.problem);open.target='_blank';open.rel='noopener';}
      open.textContent=task.action?'Open check →':task.lesson?'Read lesson →':task.problem?.platform==='Daily exercise'?'Review concept →':task.problem?'Open exercise →':'Learn / build →';
      if(open.tagName==='BUTTON')open.addEventListener('click',()=>task.action?openCompetenceAction(task.action):task.lesson?openLesson(task.lesson.id):task.skill?focusSkill(task.skill.id):task.problem?.platform==='Daily exercise'?focusSkill(task.problem.skills[0]):showView('practice'));
      actions.appendChild(open);
      const online=task.problem&&OnlineRuntime.practice(task.problem,skillById(task.problem.topic)?.area);
      if(online){const solve=document.createElement('a');solve.href=online.url;solve.target='_blank';solve.rel='noopener';solve.textContent=online.label+(online.external?'':' ↗');actions.appendChild(solve);}
      if(task.lesson){const video=document.createElement('a');video.href=task.lesson.videoUrl;video.target='_blank';video.rel='noopener';video.textContent='Watch video ↗';actions.appendChild(video);}
      body.appendChild(actions);
      if(task.problem){
        const st=stateOf(task.problem.id),ratedToday=st.last?.[0]===todayIso();
        const feedback=document.createElement('div');feedback.className='daily-practice-feedback';
        const status=document.createElement('span');status.setAttribute('role','status');
        status.textContent=ratedToday?`${RESULTS[st.last[1]]} · ${reviewText(st)}`:'After your attempt, tell us how it went.';
        const rateButton=document.createElement('button');rateButton.type='button';rateButton.className='link-btn';
        rateButton.textContent=ratedToday?'Change rating':'How was it?';rateButton.addEventListener('click',()=>openPracticeFeedback(task.problem));
        feedback.append(status,rateButton);body.appendChild(feedback);
      }
      const details=document.createElement('details');details.className='checklist-reason';details.innerHTML=`<summary>Why this?</summary><p>${escapeHtml(task.reason)}</p>`;
      if(task.problem){const ul=document.createElement('ul');ul.className='list';ul.appendChild(renderProblem(task.problem,{showTrack:true,showRatings:false}));details.appendChild(ul);}
      body.appendChild(details);card.appendChild(body);section.appendChild(card);
    }
    el.appendChild(section);
  }
  if(!routine.tasks.length)el.innerHTML='<p>No tasks planned. Choose a tool in your profile or open Evidence for the next checkpoint.</p>';
  renderCoachDetails();
}
function renderCoachDetails() {
  if(!catalog.skills.length)return;
  const lessons=catalog.lessons||[];
  const watched=lessons.filter(l=>getLessonStatus(l)==='done').length;
  document.getElementById('today-date').textContent=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'}).toUpperCase();
  document.getElementById('profile-avatar').textContent=email?email[0].toUpperCase():'Y';
  document.getElementById('sidebar-course-progress').innerHTML=`<progress max="${lessons.length||1}" value="${watched}" aria-label="Course completion"></progress><span>${watched} / ${lessons.length} lessons complete</span>`;
  const needs=PrepEngine.skillNeeds(catalog.skills,progress,plan.problems,todayIso(),Number(progress.profile.target));
  const weak=needs.find(s=>s.help>0);
  document.getElementById('coach-insight').innerHTML=`<div class="insight-card"><div class="insight-icon">✧</div><span class="mini-label">A NOTE FOR YOU</span><h3>${weak?'Turn a sticking point into a strength.':watched?'Your next step starts with what you know.':'Start with a clear picture of yourself.'}</h3><p>${escapeHtml(weak?.reason|| (watched?`${watched} course lessons are already complete. Your routine skips those lessons and moves to your next useful concept or a practical exercise.`:'Connect your course email or mark the lessons you already know. Your routine will adapt as you learn and practise.'))}</p><a href="${weak?'#skill-'+weak.skill.id:email?'#learning':'#settings'}">${weak?'Work on this concept →':email?'See my learning path →':'Connect my progress →'}</a>${courseSyncError?`<p role="status">${escapeHtml(courseSyncError)}</p>`:''}</div>`;
  const counts=new Map();
  for(const logs of Object.values(progress.log))for(const [date]of PrepEngine.cleanLog(logs,todayIso()))counts.set(date,(counts.get(date)||0)+1);
  for(const entry of Object.values(progress.lessons))if(entry.status==='done'&&entry.date)counts.set(entry.date,(counts.get(entry.date)||0)+1);
  let total=0;const days=[];
  for(let i=6;i>=0;i--){const date=PrepEngine.addDays(todayIso(),-i);const value=counts.get(date)||0;total+=value;days.push({date,value});}
  const max=Math.max(1,...days.map(d=>d.value));
  document.getElementById('weekly-activity').innerHTML=`<div class="activity-card"><span class="mini-label">CONSISTENCY OVER INTENSITY</span><h3>Your last 7 days</h3><div class="week-bars">${days.map(d=>`<div title="${d.date}: ${d.value} learning activities"><span class="week-bar${d.date===todayIso()?' today':''}" style="height:${Math.max(4,d.value/max*48)}px"></span><small>${new Date(d.date+'T12:00:00').toLocaleDateString('en',{weekday:'narrow'})}</small></div>`).join('')}</div><div class="activity-total">${total} recorded learning activities</div></div>`;
}
function renderCourseLearning() {
  const lessons=catalog.lessons||[];const watched=lessons.filter(l=>getLessonStatus(l)==='done').length;
  const el=document.getElementById('course-summary');
  el.innerHTML=`<div class="course-strip"><div><span class="mini-label">YOUR OWN LEARNING MATERIALS</span><p><strong>Python Deep Dive · Part 1</strong></p><p>${watched} / ${lessons.length} lessons complete · transcripts, slides & course videos</p></div><progress max="${lessons.length||1}" value="${watched}" aria-label="Part 1 completion"></progress></div>`;
  const sync=document.createElement('button');sync.type='button';sync.className='button-quiet';sync.textContent=email?'Refresh course progress ↻':'Connect my course progress ↗';sync.addEventListener('click',async()=>{if(!email){showView('settings');return;}await loadCourseProgress();invalidateRoutine();refresh();});el.querySelector('.course-strip').appendChild(sync);const allVideos=document.createElement('a');allVideos.href='/course-materials/part-1-functional/video-links.md';allVideos.target='_blank';allVideos.rel='noopener';allVideos.textContent='All video links ↗';allVideos.className='course-video-index';el.querySelector('.course-strip').appendChild(allVideos);
  const browser=document.createElement('details');browser.className='prep-skill course-browser';browser.open=courseBrowserOpen;browser.innerHTML=`<summary>Browse all ${lessons.length} course lessons</summary><div class="lesson-list"></div>`;
  browser.addEventListener('toggle',()=>courseBrowserOpen=browser.open);
  lessons.forEach(l=>browser.querySelector('.lesson-list').appendChild(lessonRow(l)));el.appendChild(browser);
  for(const s of catalog.skills){
    const body=document.querySelector(`#skill-${s.id} .prep-skill-body`);if(!body)continue;
    const relevant=(s.lessonIds||[]).map(lessonById).filter(Boolean);
    const count=relevant.filter(l=>getLessonStatus(l)==='done').length;
    const box=document.createElement('div');box.className='mapped-course';
    box.innerHTML=`<p class="course-note">${relevant.length?`${count} / ${relevant.length} relevant course lessons complete` : escapeHtml(s.courseNote||'Use the specialist resources for this topic.')}</p>`;
    if(relevant.length){const list=document.createElement('div');list.className='lesson-list';relevant.forEach(l=>list.appendChild(lessonRow(l)));box.appendChild(list);}
    body.insertBefore(box,body.querySelector('.prep-evidence-label'));
  }
}
function lessonRow(lesson) {
  const status=getLessonStatus(lesson);const row=document.createElement('div');row.className='lesson-row'+(status==='done'?' is-done':'');
  const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=status==='done';checkbox.setAttribute('aria-label',`Mark ${lesson.title} complete`);checkbox.addEventListener('change',()=>markLesson(lesson.id,checkbox.checked?'done':'not_watched'));
  const button=document.createElement('button');button.type='button';button.textContent=lesson.title;button.addEventListener('click',()=>openLesson(lesson.id));
  const small=document.createElement('small');small.textContent=status==='in_progress'?'Continue →':'Read / watch ↗';const video=document.createElement('a');video.className='lesson-video-link';video.href=lesson.videoUrl;video.target='_blank';video.rel='noopener';video.textContent='Video ↗';video.setAttribute('aria-label','Watch '+lesson.title+' video');row.append(checkbox,button,small,video);return row;
}
