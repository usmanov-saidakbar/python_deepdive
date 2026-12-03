const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const engine = require('../public/prep-engine');
const catalog = require('../data/preparation-catalog.json');
const plan = require('../data/leetcode-plan.json');
const sets = require('../data/interview-questions.json').sets;
const today = '2026-12-03';
const progress = () => ({log:{},skills:{},profile:{target:2,minutes:60,focus:'all'}});

test('difficulty changes first interval and needed help returns tomorrow', () => {
  const log = [['2026-12-03','ok']];
  assert.ok(engine.state(log,'Easy',today).stability > engine.state(log,'Hard',today).stability);
  assert.equal(engine.state([['2026-12-03','help']],'Hard',today).due, '2026-12-04');
});
test('spaced successful retrieval grows intervals but never removes maintenance reviews', () => {
  const log=[]; let date='2026-01-01', st;
  for(let i=0;i<9;i++) { log.push([date,'easy']);st=engine.state(log,'Medium',date);date=st.due; }
  assert.ok(st.mastered); assert.ok(st.due); assert.ok(st.stability<=180);
});
test('a lapse reduces stability, resets success streak and increases future priority', () => {
  const log=[['2026-10-01','easy'],['2026-10-07','ok'],['2026-11-01','ok']];
  const before=engine.state(log,'Medium',today);
  const after=engine.state([...log,[today,'help']],'Medium',today);
  assert.ok(after.stability<before.stability); assert.equal(after.streak,0); assert.equal(after.due,'2026-12-04');
});
test('same-day edits, invalid dates and future records cannot inflate mastery', () => {
  const st=engine.state([['2026-12-03','easy'],['2026-12-03','help'],['2026-02-30','ok'],['2028-01-01','easy']], 'Medium',today);
  assert.equal(st.log.length,1); assert.equal(st.last[1],'help'); assert.equal(st.streak,0);
});
test('practice before the due date does not extend the due date or count as spaced retrieval', () => {
  const st=engine.state([['2026-12-01','ok'],['2026-12-02','ok']],'Medium',today);
  assert.equal(st.due,'2026-12-04'); assert.equal(st.streak,1);
});
test('review priority tracks forgetting risk rather than just the oldest due date', () => {
  const p=progress();p.log={stable:[['2026-11-01','easy'],['2026-11-08','easy']],weak:[['2026-11-30','help']]};
  const queue=engine.reviewQueue([{id:'stable',difficulty:'Easy',topic:'a'},{id:'weak',difficulty:'Hard',topic:'b'}],p,today);
  assert.equal(queue[0].p.id,'weak');
});
test('fresh recommendations wait for every prerequisite', () => {
  const p=progress();
  const problems=catalog.problems;
  let daily=engine.dailyPlan(catalog,problems,p,today);
  assert.equal(daily.tasks.some(t=>t.type==='practice'),false);
  assert.deepEqual(daily.tasks.map(t=>t.skill.area),['Python','SQL']);
  p.skills['sql-basics']={level:1};
  daily=engine.dailyPlan(catalog,problems,p,today);
  assert.ok(daily.tasks.some(t=>t.type==='practice'&&t.problem.skills.includes('sql-basics')));
  assert.equal(daily.tasks.some(t=>t.type==='practice'&&t.problem.skills.includes('sql-windows')),false);
});
test('recent failures promote remedial learning in the matching area', () => {
  const p=progress();p.skills['sql-basics']={level:1};p.log.p=[[today,'help']];
  const ranked=engine.skillNeeds(catalog.skills,p,[{id:'p',skills:['sql-basics']}],today,2);
  assert.equal(ranked[0].skill.id,'sql-basics');assert.match(ranked[0].reason,/needed help/);
});
test('platform selection rotates as recorded attempts accumulate', () => {
  const p=progress();p.skills['sql-basics']={level:1};
  const problems=[{id:'a',platform:'DataLemur',skills:['sql-basics'],minutes:20,difficulty:'Easy'},{id:'b',platform:'HackerRank',skills:['sql-basics'],minutes:20,difficulty:'Easy'},{id:'c',platform:'DataLemur',skills:['sql-basics'],minutes:20,difficulty:'Easy'}];
  p.log.a=[[today,'ok']];
  const next=engine.dailyPlan(catalog,problems,p,today).tasks.find(t=>t.type==='practice');
  assert.equal(next.problem.platform,'HackerRank');
});
test('all plans stay within the chosen budget and respect tool focus', () => {
  for(const minutes of [15,30,45,60,90,120]) {
    const p=progress();p.profile={target:2,minutes,focus:'SQL'};p.skills['sql-basics']={level:1};
    const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
    assert.ok(daily.used<=minutes); assert.equal(daily.used,daily.tasks.reduce((n,t)=>n+t.minutes,0));
    assert.ok(daily.tasks.every(t=>!t.skill||t.skill.area==='SQL'));
  }
});

test('a 60-minute budget can include learning and a 45-minute advanced exercise', () => {
  const p=progress();p.profile={target:3,minutes:60,focus:'SQL'};
  p.skills['sql-basics']={level:1};p.skills['sql-windows']={level:1};p.skills['sql-temporal']={level:1};
  const daily=engine.dailyPlan(catalog,[{id:'hard',platform:'Real assessment',skills:['sql-temporal'],careerStage:3,difficulty:'Hard',minutes:45}],p,today);
  assert.equal(daily.used,60);
  assert.ok(daily.tasks.some(t=>t.type==='practice'&&t.problem.id==='hard'));
});
test('catalog prerequisites form a DAG and every practice item has valid skills and stable unique ids', () => {
  const byId=new Map(catalog.skills.map(s=>[s.id,s]));
  const seen=new Set(), visiting=new Set();
  function visit(id){assert.ok(byId.has(id),id);assert.equal(visiting.has(id),false,'cycle: '+id);if(seen.has(id))return;visiting.add(id);for(const dep of byId.get(id).requires)visit(dep);visiting.delete(id);seen.add(id);}
  for(const s of catalog.skills)visit(s.id);
  const all=[...catalog.problems,...plan.problems.map(p=>({...p,skills:catalog.topicSkills[p.topic]})),...sets.flatMap(set=>set.questions.map(q=>({...q,id:`real:${set.id}:${q.id}`})))];
  assert.equal(new Set(all.map(p=>p.id)).size,all.length);
  for(const p of all){assert.ok(p.skills?.length,p.id);for(const id of p.skills)assert.ok(byId.has(id),id);}
});
test('source import preserves all expected questions and every local download exists', () => {
  const expected={'telegram-sql':4,'telegram-python-basics':20,'telegram-python-lists':15,'telegram-python-tuples':15,'telegram-control-flow':15,'telegram-banking-bi':10};
  for(const [id,count] of Object.entries(expected))assert.equal(sets.find(s=>s.id===id).questions.length,count);
  for(const set of sets)for(const link of [...(set.downloads||[]),...set.questions.flatMap(q=>q.downloads||[])])if(link.url.startsWith('/'))assert.ok(fs.existsSync('public'+link.url),link.url);
});

test('content assessment separates hard foundation work from advanced engineering reasoning', () => {
  const question=(set,id)=>sets.find(s=>s.id===set).questions.find(q=>q.id===id);
  assert.equal(question('telegram-python-lists','Q11').difficulty,'Medium');
  assert.equal(question('telegram-python-lists','Q11').careerStage,1);
  assert.equal(question('telegram-banking-bi','BI6').difficulty,'Hard');
  assert.equal(question('telegram-banking-bi','BI6').careerStage,2);
  assert.equal(question('northbank-stage1','T7').careerStage,3);
  assert.match(question('northbank-stage1','T7').classification.reason,/graph/);
  assert.equal(question('northbank-stage1','T5').difficulty,'Medium');
  for(const set of sets)for(const q of set.questions) {
    assert.ok([1,2,3].includes(q.careerStage),q.id);
    assert.ok(q.classification.reason.length>30,q.id);
  }
});
