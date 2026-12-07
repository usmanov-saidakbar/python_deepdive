const {test}=require('node:test');const assert=require('node:assert/strict');
const Career=require('../public/career-plan');const {summary}=require('../lib/competence');const catalog=require('../data/preparation-catalog.json');const engine=require('../public/prep-engine');
function learner(){return {profile:{minutes:60,daysPerWeek:5,onboarding:{version:1,date:'2026-12-04',python:0,sql:0,spark:0,delivery:0,answers:{python:3,sql:3,quality:3}}},skills:{},lessons:{},log:{},routines:{},checked:{}};}
test('estimates increase across the capped path and respond to schedule without promising an award',()=>{
 const p=learner(),s=summary({}),today='2026-12-04';let r=Career.estimates(catalog,p,s,today);
 assert.deepEqual(r.milestones.map(m=>m.id),['junior','middle','strong-middle']);
 assert.ok(r.milestones.every(m=>m.days>0&&!m.earned&&m.topicsLeft>0&&m.problemsLeft>0&&m.date===engine.addDays(today,m.days)));
 assert.ok(r.milestones[0].days<=r.milestones[1].days&&r.milestones[1].days<=r.milestones[2].days);
 const days=r.milestones[1].days;p.profile.minutes=120;r=Career.estimates(catalog,p,s,today);assert.ok(r.milestones[1].days<days);
 p.profile.daysPerWeek=2;r=Career.estimates(catalog,p,s,today);assert.ok(r.milestones[1].days>days);
});
test('baseline changes placement but never overwrites progress or creates applied competence',()=>{
 const p=learner();p.profile.onboarding.python=2;p.profile.onboarding.answers.python=0;const e=Career.effectiveProgress(p);
 assert.ok(e.baselineFamiliarity.includes('python-core'));assert.deepEqual(p.skills,{});
 const knowledge=engine.knowledge(catalog.skills,[],e,'2026-12-04');assert.equal(knowledge.get('python-core').level,1);
 assert.ok(summary(p).levels.tracks.every(t=>!t.current));
});
test('missed days and actual completed blocks change the observed pace',()=>{
 const p=learner();let r=Career.estimates(catalog,p,summary({}),'2026-12-14');assert.equal(r.recentMinutes,0);assert.equal(r.milestones[0].recentDays,null);
 p.routines['2026-12-13']={tasks:[{type:'learn',skillId:'python-core',minutes:30}]};p.checked['routine:2026-12-13:learn:python-core']=true;
 r=Career.estimates(catalog,p,summary({}),'2026-12-14');assert.equal(r.recentMinutes,3);assert.ok((r.milestones[0].recentDays??Infinity)>r.milestones[0].days);
});
test('beginners get a lesson and small application before external problems and advanced checks',()=>{
 const p=learner(),e=Career.effectiveProgress(p),today='2026-12-04';const daily=engine.dailyPlan(catalog,catalog.problems,e,today);
 assert.ok(daily.tasks.some(t=>t.type==='learn'));assert.ok(daily.tasks.some(t=>t.type==='apply'));assert.ok(!daily.tasks.some(t=>t.problem&&t.problem.platform!=='Daily exercise'));
 assert.equal(Career.readyForCheck({kind:'check',skills:['python-core','python-parameters']},catalog,p,[],today),false);
 p.skills={'python-core':{level:1},'python-parameters':{level:1}};
 assert.equal(Career.readyForCheck({kind:'check',skills:['python-core','python-parameters']},catalog,p,[],today),true);
});
