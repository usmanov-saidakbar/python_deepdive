let onboardingStep=0,onboardingEditing=false,onboardingDraft=null;
const onboardingDialog=document.getElementById('onboarding');
function needsOnboarding(){return progress.profile?.onboarding?.version!==1;}
function openOnboarding(edit=false){
  onboardingEditing=edit;onboardingStep=0;
  onboardingDraft={experience:'',python:'',sql:'',spark:'',delivery:'',answers:{},minutes:progress.profile.minutes||60,daysPerWeek:progress.profile.daysPerWeek||5,...progress.profile.onboarding};
  // The roadmap has one destination: Strong Middle data engineer.
  onboardingDraft.answers={...onboardingDraft.answers};onboardingDraft.goal='strong-middle';
  onboardingDraft.minutes=progress.profile.minutes||60;onboardingDraft.daysPerWeek=progress.profile.daysPerWeek||5;
  renderOnboarding();if(!onboardingDialog.open)onboardingDialog.showModal();
}
onboardingDialog.addEventListener('cancel',e=>{if(needsOnboarding())e.preventDefault();});
const baselinePages=Math.ceil(CareerPlan.questions.length/3);
const finalOnboardingStep=baselinePages+1;
function renderOnboarding(){
  const body=document.getElementById('onboarding-body');
  body.innerHTML=`<p class="mini-label">GET YOUR PERSONAL PLAN · ${onboardingStep+1} / ${finalOnboardingStep+1}</p><h2>${onboardingStep===0?'Where are you starting?':onboardingStep===finalOnboardingStep?'Make room for growth':'A few fundamentals'}</h2><p class="activity-note">${['Tell us what you have used. Your answers set a starting point; they don’t award a level.','These short questions help place your first lessons. “I don’t know yet” is fine.','Your schedule sets the estimated pace. You can change it later.'][onboardingStep===0?0:onboardingStep===finalOnboardingStep?2:1]}</p>`;
  const form=document.createElement('form');form.id='onboarding-form';
  function field(key,title,options){
    const label=document.createElement('label');label.className='onboarding-field';label.textContent=title;
    const select=document.createElement('select');select.name=key;select.required=true;
    for(const [value,text]of options){const o=document.createElement('option');o.value=value;o.textContent=text;select.appendChild(o);}
    select.value=String(onboardingDraft[key]??'');select.onchange=()=>onboardingDraft[key]=select.value;
    label.appendChild(select);form.appendChild(label);
  }
  if(onboardingStep===0){
    field('experience','Your experience',[['','Choose one'],['new','New to programming / data'],['student','Courses or personal projects'],['junior','Working as a junior developer / analyst / engineer'],['middle','Delivering data pipelines independently']]);
    for(const [key,title]of [['python','Python'],['sql','SQL'],['spark','PySpark']])field(key,`How do you use ${title}?`,[['','Choose one'],[0,'New to it'],[1,'Basic exercises with help'],[2,'Build with it independently']]);
    field('delivery','Have you delivered a data pipeline?',[['','Choose one'],[0,'Not yet'],[1,'A tutorial or personal project'],[2,'A tested pipeline used by other people']]);
  }else if(onboardingStep<finalOnboardingStep){
    for(const q of CareerPlan.questions.slice((onboardingStep-1)*3,onboardingStep*3)){
      const fs=document.createElement('fieldset');fs.className='assessment-question';
      fs.innerHTML=`<legend>${escapeHtml(q.prompt)}</legend>`;
      q.choices.forEach((text,index)=>{const label=document.createElement('label'),radio=document.createElement('input');radio.type='radio';radio.name=q.id;radio.value=index;radio.required=true;radio.checked=onboardingDraft.answers[q.id]===index;radio.onchange=()=>onboardingDraft.answers[q.id]=index;label.append(radio,document.createTextNode(text));fs.appendChild(label);});form.appendChild(fs);
    }
  }else{
    field('minutes','Minutes per study day',[15,30,45,60,90,120].map(n=>[n,`${n} minutes`]));
    field('daysPerWeek','Study days per week',[2,3,4,5,6,7].map(n=>[n,`${n} days`]));
    const p=document.createElement('p');p.className='evidence-note';p.textContent='Your path leads to Strong Middle data engineer, through the Junior and Middle levels: lessons, practice, working projects and readiness checks. Strong Middle also needs independent delivery and reviewed projects.';form.appendChild(p);
  }
  const nav=document.createElement('div');nav.className='assessment-navigation';
  const back=document.createElement('button');back.type='button';back.className='button-quiet';back.textContent=onboardingStep?'Back':'Cancel';back.hidden=!onboardingStep&&!onboardingEditing;back.onclick=()=>{if(onboardingStep){onboardingStep--;renderOnboarding();}else onboardingDialog.close();};
  const next=document.createElement('button');next.className='button-primary';next.type='submit';next.textContent=onboardingStep===finalOnboardingStep?'Build my plan':'Continue';nav.append(back,next);form.appendChild(nav);
  form.onsubmit=e=>{e.preventDefault();if(onboardingStep<finalOnboardingStep){onboardingStep++;renderOnboarding();return;}
    const b={...onboardingDraft,version:1,date:progress.profile.onboarding?.date||todayIso()};
    for(const key of ['python','sql','spark','delivery','minutes','daysPerWeek'])b[key]=Number(b[key]);
    progress.profile={...progress.profile,onboarding:b,minutes:b.minutes,daysPerWeek:b.daysPerWeek,careerGoal:'strong-middle',levelGoal:'data-engineering:strong-middle',focus:'all'};
    invalidateRoutine();persistProgress();onboardingDialog.close();refresh();showView('today');
  };
  body.appendChild(form);
}
// Career estimates replay the daily plan forward (see CareerPlan.forecast). That
// takes a few hundred milliseconds, so it runs in a worker; the card keeps the
// last result until the new one arrives, and unchanged inputs are not recomputed.
const careerForecast={key:'',report:null,error:'',worker:undefined,pending:0};
function careerForecastInputs(){
  const problems=plan.problems.map(p=>({id:p.id,platform:p.platform,track:p.track,topic:p.topic,difficulty:p.difficulty,skills:p.skills,minutes:p.minutes,careerStage:p.careerStage}));
  const {notes,...rest}=progress;
  return {catalog,problems,progress:rest,state:competenceState,today:todayIso()};
}
function requestCareerForecast(){
  const inputs=careerForecastInputs();const s=inputs.state;
  const key=JSON.stringify([inputs.today,inputs.problems.length,inputs.progress,s.domains,s.labs,s.projects,s.attempts,s.activity]);
  if(key===careerForecast.key)return;
  careerForecast.key=key;careerForecast.error='';const id=++careerForecast.pending;
  const done=(report,error)=>{if(id!==careerForecast.pending)return;careerForecast.report=report;careerForecast.error=error||'';const el=document.getElementById('career-path');if(el&&!needsOnboarding())drawCareerPath(el);};
  if(careerForecast.worker===undefined){try{careerForecast.worker=typeof Worker==='function'?new Worker('forecast-worker.js'):null;}catch{careerForecast.worker=null;}
    careerForecast.worker?.addEventListener('message',e=>careerForecast.onmessage?.(e.data));
    // If the worker cannot start, compute on the page instead of waiting forever.
    careerForecast.worker?.addEventListener('error',()=>{careerForecast.worker=null;careerForecast.key='';renderCareerPath();});}
  if(careerForecast.worker){careerForecast.onmessage=m=>{if(m.id===id)done(m.report,m.error);};careerForecast.worker.postMessage({id,...inputs});}
  else setTimeout(()=>{try{done(CareerPlan.estimates(inputs.catalog,inputs.progress,inputs.state,inputs.today,inputs.problems));}catch(e){done(null,e.message);}},0);
}
function renderCareerPath(){
  const el=document.getElementById('career-path');if(needsOnboarding()){el.innerHTML='';return;}
  if(competenceState?.levels)requestCareerForecast();
  drawCareerPath(el);
}
function drawCareerPath(el){
  const report=careerForecast.report,profile=progress.profile;
  const starting=profile.onboarding.experience;
  const shortDate=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const years=Math.round((report?.horizon||1826)/365);
  el.innerHTML=`<div class="level-heading"><h2>Your path to Strong Middle</h2><button class="button-quiet" id="edit-baseline">Update baseline</button></div><p class="activity-note">Starting point: ${escapeHtml({new:'new to data engineering',student:'course / project experience',junior:'junior experience',middle:'independent delivery experience'}[starting]||'your saved progress')} · ${Number(profile.minutes)||60} min/day · ${Number(profile.daysPerWeek)||5} days/week · days left if you finish each day’s checklist</p><div class="career-milestones"></div>`;
  const row=el.querySelector('.career-milestones');
  const titles=[['junior','Junior'],['middle','Middle'],['strong-middle','Strong Middle']];
  for(const [id,title]of titles){
    const m=report?.milestones.find(x=>x.id===id);const card=document.createElement('div');card.className='career-milestone'+(m?.next?' next':'');
    const status=!competenceState?.levels?'Estimate unavailable until checks load':careerForecast.error?'Estimate unavailable right now':!m?'Calculating…'
      :m.days===0?'Reached':m.days===null?`More than ${years} years`:`${m.days} day${m.days===1?'':'s'} left`;
    const lines=[];
    if(m?.next)lines.push('Now building');
    if(m?.date&&m.days>0)lines.push(`By ${shortDate(m.date)}`);
    if(m&&m.days!==0)lines.push(`${m.topicsLeft} topic${m.topicsLeft===1?'':'s'} to learn · ${m.problemsLeft} problem${m.problemsLeft===1?'':'s'} to solve`);
    if(m?.earned)lines.push('Requirements met');
    if(m&&m.days!==0&&report.recentMinutes!==null)lines.push(report.recentMinutes>0?`At your recent pace: ${m.recentDays===null?`more than ${years} years`:`${m.recentDays} days`}`:'No completed study time recorded recently. Resume the plan to establish a pace.');
    card.innerHTML=`<strong>${title}</strong><span>${escapeHtml(status)}</span>${lines.map(l=>`<small>${escapeHtml(l)}</small>`).join('')}`;row.appendChild(card);
  }
  const detail=document.createElement('details');detail.className='level-details';detail.innerHTML='<summary>How the estimates work</summary><p>We follow your daily plan forward, one study day at a time, with your minutes per day and days per week. We assume you finish every task: each topic’s lessons, then Understood, Applied and Can explain; every problem of the level, plus the reviews that bring problems back; and checks, labs and project reviews that pass the first time.</p><p>The real rules apply: a second knowledge check at least 7 days after the first, checks older than 90 days taken again, and projects in order (about 35, 60, 60 and 80 hours). A level is reached when its requirements are met and all its topics and problems are done. Missed days, retries and slower projects add time. Recent pace replays the same plan with the study time you actually completed over up to 14 previous days.</p><p>Junior: a tested Python/SQL pipeline. Middle: independent delivery and operations. Strong Middle: reliable distributed delivery, recovery and a defended capstone. These are app learning benchmarks, not a job-level certification.</p>';el.appendChild(detail);
  document.getElementById('edit-baseline').onclick=()=>openOnboarding(true);
}
