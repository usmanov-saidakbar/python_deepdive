let onboardingStep=0,onboardingEditing=false,onboardingDraft=null;
const onboardingDialog=document.getElementById('onboarding');
function needsOnboarding(){return progress.profile?.onboarding?.version!==1;}
function openOnboarding(edit=false){
  onboardingEditing=edit;onboardingStep=0;
  onboardingDraft={experience:'',python:'',sql:'',spark:'',delivery:'',answers:{},minutes:progress.profile.minutes||60,daysPerWeek:progress.profile.daysPerWeek||5,goal:'middle',...progress.profile.onboarding};
  onboardingDraft.answers={...onboardingDraft.answers};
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
    field('goal','Your career destination',[['junior','Junior data engineer'],['middle','Middle data engineer'],['strong-middle','Strong Middle data engineer']]);
    field('minutes','Minutes per study day',[15,30,45,60,90,120].map(n=>[n,`${n} minutes`]));
    field('daysPerWeek','Study days per week',[2,3,4,5,6,7].map(n=>[n,`${n} days`]));
    const p=document.createElement('p');p.className='evidence-note';p.textContent='Your path includes lessons, practice, working projects and readiness checks. Estimated days are planning ranges; Strong Middle readiness also needs independent delivery and reviewed projects.';form.appendChild(p);
  }
  const nav=document.createElement('div');nav.className='assessment-navigation';
  const back=document.createElement('button');back.type='button';back.className='button-quiet';back.textContent=onboardingStep?'Back':'Cancel';back.hidden=!onboardingStep&&!onboardingEditing;back.onclick=()=>{if(onboardingStep){onboardingStep--;renderOnboarding();}else onboardingDialog.close();};
  const next=document.createElement('button');next.className='button-primary';next.type='submit';next.textContent=onboardingStep===finalOnboardingStep?'Build my plan':'Continue';nav.append(back,next);form.appendChild(nav);
  form.onsubmit=e=>{e.preventDefault();if(onboardingStep<finalOnboardingStep){onboardingStep++;renderOnboarding();return;}
    const b={...onboardingDraft,version:1,date:progress.profile.onboarding?.date||todayIso()};
    for(const key of ['python','sql','spark','delivery','minutes','daysPerWeek'])b[key]=Number(b[key]);
    progress.profile={...progress.profile,onboarding:b,minutes:b.minutes,daysPerWeek:b.daysPerWeek,careerGoal:b.goal,levelGoal:`data-engineering:${b.goal}`,focus:'all'};
    invalidateRoutine();persistProgress();onboardingDialog.close();refresh();showView('today');
  };
  body.appendChild(form);
}
function renderCareerPath(){
  const el=document.getElementById('career-path');if(needsOnboarding()){el.innerHTML='';return;}
  const report=CareerPlan.estimates(catalog,progress,competenceState,todayIso());
  const starting=progress.profile.onboarding.experience;
  el.innerHTML=`<div class="level-heading"><h2>Your career path</h2><button class="button-quiet" id="edit-baseline">Update baseline</button></div><p class="activity-note">Starting point: ${escapeHtml({new:'new to data engineering',student:'course / project experience',junior:'junior experience',middle:'independent delivery experience'}[starting]||'your saved progress')} · ${report.minutes} min/day · ${report.days} days/week · estimated calendar days from today</p><div class="career-milestones"></div>`;
  const row=el.querySelector('.career-milestones');
  for(const m of report.milestones){const card=document.createElement('div');card.className='career-milestone';card.innerHTML=`<strong>${m.title}</strong><span>${m.earned?'Benchmark met':`~${m.planned.low}–${m.planned.high} calendar days`}</span>${report.recentMinutes!==null&&!m.earned?`<small>${m.recent?`At your recent pace: ~${m.recent.low}–${m.recent.high} days`:'No completed study time recorded recently. Resume the plan to establish a pace.'}</small>`:''}`;row.appendChild(card);}
  const detail=document.createElement('details');detail.className='level-details';detail.innerHTML='<summary>How the estimates work</summary><p>We budget learning and practice hours for remaining topics, then add project work and a 60% allowance for review and retries. Completed lessons and passed checks reduce remaining work. These are authored estimates, not measured career predictions. Recent pace uses completed checklist minutes over up to 14 previous days.</p><p>Junior: a tested Python/SQL pipeline. Middle: independent delivery and operations. Strong Middle: reliable distributed delivery, recovery and a defended capstone. Project review may take longer than the study estimate. Passing project reviews is required; completing days alone does not award a level.</p>';el.appendChild(detail);
  document.getElementById('edit-baseline').onclick=()=>openOnboarding(true);
}
