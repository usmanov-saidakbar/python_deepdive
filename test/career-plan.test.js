const {test}=require('node:test');const assert=require('node:assert/strict');
const Career=require('../public/career-plan');const {summary}=require('../lib/competence');const catalog=require('../data/preparation-catalog.json');const engine=require('../public/prep-engine');
function learner(){return {profile:{daysPerWeek:5},skills:{},lessons:{},log:{},routines:{},checked:{}};}
test('estimates increase across the capped path and respond to schedule without promising an award',()=>{
 const p=learner(),s=summary({}),today='2026-12-04';let r=Career.estimates(catalog,p,s,today);
 assert.deepEqual(r.milestones.map(m=>m.id),['junior','middle','strong-middle']);
 assert.ok(r.milestones.every(m=>m.days>0&&!m.earned&&m.topicsLeft>0&&m.problemsLeft>0&&m.date===engine.addDays(today,m.days)));
 assert.ok(r.milestones[0].days<=r.milestones[1].days&&r.milestones[1].days<=r.milestones[2].days);
 const days=r.milestones[1].days;p.profile.daysPerWeek=7;r=Career.estimates(catalog,p,s,today);assert.ok(r.milestones[1].days<days);
 p.profile.daysPerWeek=2;r=Career.estimates(catalog,p,s,today);assert.ok(r.milestones[1].days>days);
});
test('there is no placement survey: a new learner starts at the beginning of the Junior path',()=>{
 const p=learner(),today='2026-12-04';const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
 assert.equal(daily.tasks[0].type,'learn');assert.equal(daily.tasks[0].stage,1);assert.equal(daily.tasks[0].skill.level,1);
 assert.equal(Career.questions,undefined);assert.equal(Career.effectiveProgress,undefined);
 assert.ok(summary(p).levels.tracks.every(t=>!t.current));
});
test('missed days and finished checklists change the observed pace',()=>{
 const p=learner();p.routines['2026-12-04']={tasks:[]};let r=Career.estimates(catalog,p,summary({}),'2026-12-14');assert.equal(r.recentPace,0);assert.equal(r.milestones[0].recentDays,null);
 p.routines['2026-12-13']={tasks:[{type:'learn',skillId:'python-core',minutes:30},{type:'practice',problemId:'q',minutes:30}]};p.checked['routine:2026-12-13:learn:python-core']=true;
 r=Career.estimates(catalog,p,summary({}),'2026-12-14');assert.equal(r.recentPace,0.5/10);assert.ok((r.milestones[0].recentDays??Infinity)>r.milestones[0].days);
});
test('beginners learn a topic and practise it the same day; checks wait for familiar topics',()=>{
 const p=learner(),today='2026-12-04';const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
 const topics=daily.tasks.filter(t=>t.type==='learn'),problems=daily.tasks.filter(t=>t.problem);
 assert.ok(topics.length>=1);assert.equal(problems.length,4);
 assert.ok(problems.every(t=>t.problem.skills.every(id=>topics.some(x=>x.skill.id===id))));
 assert.equal(Career.readyForCheck({kind:'check',skills:['python-core','python-parameters']},catalog,p,[],today),false);
 p.skills={'python-core':{level:1},'python-parameters':{level:1}};
 assert.equal(Career.readyForCheck({kind:'check',skills:['python-core','python-parameters']},catalog,p,[],today),true);
});
