const {test}=require('node:test');const assert=require('node:assert/strict');
const Deadline=require('../public/deadline-plan');const Career=require('../public/career-plan');const AiTutor=require('../public/ai-tutor');
const {summary}=require('../lib/competence');const catalog=require('../data/preparation-catalog.json');
const project=Deadline.PROJECTS.find(p=>p.id==='shipfast-week2');
function learner(){return {profile:{daysPerWeek:5},skills:{},lessons:{},log:{},routines:{},checked:{}};}
const ids=r=>r?r.tasks.map(t=>t.id):null;
function finish(p,...taskIds){for(const id of taskIds)p.checked[`deadline:${project.id}:${id}`]={done:true,on:'2026-12-15'};return p;}

test('ShipFast Week 2: ten graded tasks worth 100 points over five days before the Sunday deadline',()=>{
 assert.equal(project.start,'2026-12-15');assert.equal(project.due,'2026-12-20');
 const graded=project.tasks.filter(t=>t.points);
 assert.deepEqual(graded.map(t=>t.code),['T1','T2','T3','T4','T5','T6','T7','T8','T9','T10']);
 assert.equal(graded.reduce((n,t)=>n+t.points,0),100);
 assert.deepEqual([...new Set(project.tasks.map(t=>t.day))],[1,2,3,4,5]);
 assert.equal(Deadline.plannedDate(project,project.tasks.at(-1)),'2026-12-19');
 for(const t of project.tasks){
  assert.ok(t.minutes>0&&t.what&&t.rules&&t.learn.length,t.id);
  assert.ok(t.docs.length&&t.docs.every(d=>d.url.startsWith('https://')),t.id);
 }
});

test('the project shows each day\'s tasks, carries unfinished ones over and lets you work ahead',()=>{
 const p=learner();
 assert.equal(Deadline.tasksFor(p,'2026-12-14'),null);
 assert.deepEqual(ids(Deadline.tasksFor(p,'2026-12-15')),['setup','t1','t2','t3']);
 assert.deepEqual(ids(Deadline.tasksFor(p,'2026-12-16')),['setup','t1','t2','t3','t4']);
 finish(p,'setup','t1','t2','t3');
 assert.deepEqual(ids(Deadline.tasksFor(p,'2026-12-16')),['t4']);
 // Day 1 finished early: the next planned day's tasks come forward.
 assert.deepEqual(ids(Deadline.tasksFor(p,'2026-12-15')),['t4']);
 assert.equal(Deadline.points(p,project),22);
 assert.equal(Deadline.tasksFor(learner(),'2026-12-21'),null,'after the deadline the regular plan resumes');
 finish(p,...project.tasks.map(t=>t.id));
 assert.equal(Deadline.tasksFor(p,'2026-12-17'),null,'all done: the regular plan resumes');
 assert.equal(Deadline.points(p,project),100);
});

test('the day plan is the project while it is active, and task keys do not depend on the date',()=>{
 const p=learner();
 const day=Career.dayPlan(catalog,catalog.problems,p,null,'2026-12-15');
 assert.equal(day.project,project.id);assert.ok(day.tasks.every(t=>t.type==='deadline'));
 assert.equal(day.minutes,project.tasks.filter(t=>t.day===1).reduce((n,t)=>n+t.minutes,0));
 const t1=day.tasks.find(t=>t.taskId==='t1');
 assert.equal(Career.taskKey('2026-12-15',t1),Career.taskKey('2026-12-17',t1));
 assert.equal(Career.taskKey('2026-12-15',t1),Deadline.key(project,{id:'t1'}));
 const after=Career.dayPlan(catalog,catalog.problems,p,null,'2026-12-21');
 assert.ok(after.tasks.some(t=>t.type==='learn'));assert.equal(after.tasks.filter(t=>t.problem).length,4);
});

test('the forecast spends the project days first, so finishing the project early moves the dates forward',()=>{
 const today='2026-12-15',open=Career.estimates(catalog,learner(),summary({}),today);
 const done=Career.estimates(catalog,finish(learner(),...project.tasks.map(t=>t.id)),summary({}),today);
 assert.ok(open.milestones[0].days>done.milestones[0].days);
});

test('ShipFast study prompts teach and hint but never ask the AI to solve the graded task',()=>{
 const t=project.tasks.find(x=>x.id==='t4');
 const learn=AiTutor.taskPrompt('learn',{project,task:t}),build=AiTutor.taskPrompt('build',{project,task:t});
 assert.match(learn,/Don't solve the task/);assert.ok(t.learn.every(x=>learn.includes(x)));
 assert.match(build,/Don't write the solution/);assert.ok(build.includes('clean_shipments'));
 assert.ok(!/\*\*/.test(build),'markdown bold is removed from the rules');
 for(const link of AiTutor.links('build',{project,task:t}))assert.ok(link.url.length<8000&&link.url.includes(encodeURIComponent('clean_shipments')),link.id);
});
