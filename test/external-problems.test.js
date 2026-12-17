const {test}=require('node:test');const assert=require('node:assert/strict');
const external=require('../data/external-problems.json');const catalog=require('../data/preparation-catalog.json');const engine=require('../public/prep-engine');

test('every pgexercises.com exercise is a linked problem, in the site order, with no answer saved',()=>{
 const saved=external.problems.filter(p=>p.platform==='PostgreSQL Exercises');
 assert.equal(saved.length,71);
 assert.deepEqual([...new Set(saved.map(p=>p.category))],['basic','joins','updates','aggregates','date','string','recursive']);
 for(const [i,p] of saved.entries()){
  assert.equal(p.position,i+1);
  assert.equal(p.id,'pgexercises:'+p.url.match(/questions\/([a-z]+\/[a-z0-9]+)\.html$/)[1]);
  assert.deepEqual(Object.keys(p).sort(),['category','concepts','id','list','platform','position','title','url']);
 }
 const inPlan=catalog.problems.filter(p=>p.platform==='PostgreSQL Exercises');
 assert.deepEqual(inPlan.map(p=>p.id),saved.map(p=>p.id));
 assert.ok(inPlan.every(p=>p.track==='sql'&&p.url.startsWith('https://pgexercises.com/questions/')&&p.skills.length===1));
 assert.deepEqual(inPlan.filter(p=>p.skills[0]==='sql-recursion').map(p=>p.id.split('/')[0]),Array(3).fill('pgexercises:recursive'));
});

test('a learner who knows SQL basics gets pgexercises.com in the site order',()=>{
 const p={profile:{daysPerWeek:5,focusAreas:['SQL']},skills:{'sql-basics':{level:1}},lessons:{},log:{},routines:{},checked:{}};
 const seen=[];let day='2026-12-21';
 for(let i=0;i<10;i++){
  for(const t of engine.dailyPlan(catalog,catalog.problems,p,day).tasks.filter(t=>t.problem)){
   if(t.problem.platform==='PostgreSQL Exercises')seen.push(t.problem.sortKey);
   (p.log[t.problem.id]=p.log[t.problem.id]||[]).push([day,'ok']);
  }
  day=engine.addDays(day,1);
 }
 assert.ok(seen.length>=4);
 assert.equal(seen[0],'pgexercises:001');
 assert.deepEqual(seen.filter(k=>k<'pgexercises:013'),[...seen.filter(k=>k<'pgexercises:013')].sort());
});
