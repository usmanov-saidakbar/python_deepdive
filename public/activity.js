(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./prep-engine'));else root.LearningActivity=factory(root.PrepEngine);})(globalThis,function(engine){
  function collect(progress,state,today){
    const days=new Map();const add=(date,id,title)=>{if(!Number.isFinite(engine.dayNumber(date))||date>today)return;if(!days.has(date))days.set(date,new Map());days.get(date).set(id,title);};
    for(const [date,items]of Object.entries(progress.activity||{}))for(const [id,title]of Object.entries(items||{}))add(date,id,title);
    for(const [id,entries]of Object.entries(progress.log||{}))for(const [date,rating]of engine.cleanLog(entries,today))add(date,'practice:'+id,'Practice · '+id+' · '+rating);
    for(const [id,lesson]of Object.entries(progress.lessons||{}))if(lesson.status==='done')add(lesson.date,'lesson:'+id,'Lesson · '+id);
    // A tick records the day it was done ("on"); older ticks use the plan's day.
    for(const [key,checked]of Object.entries(progress.checked||{}))if(checked){
      const on=typeof checked==='object'&&checked.on;
      const m=key.match(/^routine:(\d{4}-\d{2}-\d{2}):([^:]+):(.+)$/);if(m){const [,date,type,id]=m;add(on||date,(type==='practice'||type==='review'?'practice:':type==='learn'&&id.startsWith('p1-')?'lesson:':'block:')+id,'Completed '+type+' · '+id);}
      const d=key.match(/^deadline:([^:]+):(.+)$/);if(d&&on)add(on,'block:'+key,'Project task · '+d[2]);
    }
    for(const ratings of Object.values(progress.recall?.answers||{}))for(const date of Object.keys(ratings||{}))add(date,'recall','Questions on what you learned');
    for(const a of state?.activity||state?.attempts||[]){const d=new Date(a.completedAt),date=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');add(date,'check:'+a.id,'Skill check · '+(a.domainId||a.labId||'mixed'));}
    const start=engine.addDays(today,-364);const visible=[...days].filter(([date])=>date>=start).sort(([a],[b])=>a.localeCompare(b));
    let streak=0,cursor=days.has(today)?today:engine.addDays(today,-1);while(days.has(cursor)){streak++;cursor=engine.addDays(cursor,-1);}
    let longest=0,run=0,last=null;for(const [date]of visible){run=last&&engine.dayNumber(date)-engine.dayNumber(last)===1?run+1:1;longest=Math.max(longest,run);last=date;}
    return {days:new Map(visible),start,total:visible.reduce((n,[,v])=>n+v.size,0),streak,longest};
  }
  return {collect};
});
if(typeof document!=='undefined'){
  function renderLearningActivity(){
    const el=document.getElementById('learning-activity');if(!el)return;
    const today=todayIso(),activity=LearningActivity.collect(progress,competenceState,today);
    el.innerHTML=`<div class="level-heading"><h2>Your learning activity</h2><span>${activity.total} activities this year</span></div><p class="activity-note">${activity.streak}-day current streak · ${activity.longest}-day best streak</p><div class="activity-scroll"><div id="activity-months" class="activity-months"></div><div class="activity-calendar" id="activity-calendar"></div></div><div class="activity-legend">Less <i data-level="0"></i><i data-level="1"></i><i data-level="2"></i><i data-level="3"></i><i data-level="4"></i> More</div><p id="activity-day" class="activity-note">Select a day to see what you completed.</p>`;
    const grid=el.querySelector('#activity-calendar');const first=new Date(activity.start+'T00:00:00Z').getUTCDay();
    for(let i=0;i<first;i++){const spacer=document.createElement('span');grid.appendChild(spacer);}
    const months=el.querySelector('#activity-months');
    for(let i=0;i<365;i++){
      const date=PrepEngine.addDays(activity.start,i),items=[...(activity.days.get(date)?.values()||[])],n=items.length;
      if(i===0||date.endsWith('-01')){const label=document.createElement('span');label.textContent=new Date(date+'T12:00:00').toLocaleDateString('en',{month:'short'});label.style.gridColumn=String(Math.floor((i+first)/7)+1);months.appendChild(label);}
      const button=document.createElement('button');button.type='button';button.dataset.level=Math.min(4,n);button.title=`${date}: ${n} learning activities`;button.setAttribute('aria-label',button.title);
      button.onclick=()=>{const label=document.getElementById('activity-day');label.textContent=`${date}: ${n} activities${n?' — '+items.map(title=>{const id=title.split(' · ')[1];return lessonById(id)?.title||byId.get(id)?.title||title;}).join('; '):''}`;};grid.appendChild(button);
    }
  }
}
