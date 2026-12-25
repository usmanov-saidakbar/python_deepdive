const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const engine = require('../public/prep-engine');
const catalog = require('../data/preparation-catalog.json');
const plan = require('../data/leetcode-plan.json');
const sets = require('../data/interview-questions.json').sets;
const today = '2026-12-03';
const progress = () => ({log:{},skills:{},profile:{target:2,focus:'all'}});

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
  const first=engine.state([['2026-12-01','ok']],'Medium',today);
  const st=engine.state([['2026-12-01','ok'],['2026-12-02','ok']],'Medium',today);
  assert.ok(first.due>'2026-12-02');
  assert.equal(st.due,first.due); assert.equal(st.streak,1);
});
test('short daily exercises wait for their review date and are not assigned twice when due',()=>{
  const p=progress();
  const first=engine.dailyPlan(catalog,[],p,today).tasks.find(t=>t.type==='apply').problem;
  p.log[first.id]=[[today,'easy']];const problems=[first];
  const next=engine.dailyPlan(catalog,problems,p,engine.addDays(today,1));
  assert.ok(!next.tasks.some(t=>t.problem?.id===first.id));
  const due=engine.state(p.log[first.id],first.difficulty,today).due;
  const repeat=engine.dailyPlan(catalog,problems,p,due);
  const tasks=repeat.tasks.filter(t=>t.problem?.id===first.id);
  assert.equal(tasks.length,1);assert.equal(tasks[0].type,'review');assert.equal(tasks[0].problem.body,first.body);
});
test('review priority tracks forgetting risk rather than just the oldest due date', () => {
  const p=progress();p.log={stable:[['2026-11-01','easy'],['2026-11-08','easy']],weak:[['2026-11-30','help']]};
  const queue=engine.reviewQueue([{id:'stable',difficulty:'Easy',topic:'a'},{id:'weak',difficulty:'Hard',topic:'b'}],p,today);
  assert.equal(queue[0].p.id,'weak');
});
test('fresh problems wait for every prerequisite: learned before, or studied today', () => {
  for (const known of [[], ['sql-basics'], ['python-core', 'sql-basics', 'sql-windows']]) {
    const p=progress();for(const id of known)p.skills[id]={level:1,date:'2026-11-01'};
    const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
    const studied=new Set(daily.tasks.filter(t=>t.type==='learn'&&t.stage===1).map(t=>t.skill.id));
    const practice=daily.tasks.filter(t=>t.type==='practice');
    assert.ok(practice.length>0);
    for(const t of practice)assert.ok(t.problem.skills.every(id=>known.includes(id)||studied.has(id)),t.problem.id);
  }
  const p=progress();
  const first=engine.dailyPlan(catalog,catalog.problems,p,today);
  assert.deepEqual(first.tasks.filter(t=>t.type==='learn').map(t=>[t.skill.id,t.stage,t.size]),[['python-core',1,'big']]);
  assert.ok(first.tasks.filter(t=>t.problem).every(t=>t.problem.skills.every(id=>id==='python-core')),'a beginner practises today’s topic');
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
test('every day is one big topic or two small ones, then four problems, and respects tool focus', () => {
  for (const focus of ['all','SQL','Python','PySpark']) for (const learned of [0,1,2]) {
    const p=progress();p.profile={target:3,focus};
    for(const s of catalog.skills)if(s.level<=learned)p.skills[s.id]={level:1,date:'2026-11-01'};
    const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
    const topics=daily.tasks.filter(t=>t.type==='learn'),problems=daily.tasks.filter(t=>t.problem);
    assert.ok(topics.length>=1&&topics.length<=2,`${focus}/${learned}: ${topics.length} topics`);
    if(topics.length===2)assert.ok(topics.every(t=>t.size==='small'&&t.minutes<engine.BIG_TOPIC_MINUTES));
    if(topics.some(t=>t.size==='big'))assert.equal(topics.length,1);
    assert.equal(problems.length,engine.PROBLEMS_PER_DAY,`${focus}/${learned}`);
    assert.equal(daily.minutes,daily.tasks.reduce((n,t)=>n+t.minutes,0));
    if(focus!=='all'){
      // In focus, or a prerequisite (direct or indirect) of a topic in focus.
      const byId=new Map(catalog.skills.map(s=>[s.id,s])),needed=new Set();
      const add=id=>{for(const dep of byId.get(id).requires||[])if(!needed.has(dep)){needed.add(dep);add(dep);}};
      for(const s of catalog.skills)if(s.area===focus)add(s.id);
      assert.ok(topics.every(t=>t.skill.area===focus||needed.has(t.skill.id)),`${focus}: ${topics.map(t=>t.skill.id)}`);
    }
  }
});

test('a topic of 60 minutes or more is big; course lessons count toward its size', () => {
  const p=progress();p.courseProgress={};
  const core=catalog.skills.find(s=>s.id==='python-core'),sql=catalog.skills.find(s=>s.id==='sql-basics'),design=catalog.skills.find(s=>s.id==='system-design');
  const session=skill=>engine.topicSession({skill,...engine.knowledge(catalog.skills,[],p,today).get(skill.id),help:0},catalog);
  assert.equal(session(core).size,'big');assert.equal(session(core).lessons.length,core.lessonIds.length);
  assert.equal(session(sql).size,'small');assert.equal(session(design).size,'big','a Strong Middle topic needs an hour of reading');
  for(const id of core.lessonIds.slice(0,-1))p.courseProgress[core.lessonVideos[id]]='done';
  assert.equal(session(core).size,'small','one lesson left');assert.equal(session(core).lessons.length,1);
});

test('long problems are assigned like any other problem', () => {
  const p=progress();p.profile={target:3,focus:'SQL'};
  p.skills['sql-basics']={level:1};p.skills['sql-windows']={level:1};p.skills['sql-temporal']={level:1};
  const daily=engine.dailyPlan(catalog,[{id:'hard',platform:'Real assessment',skills:['sql-temporal'],careerStage:3,difficulty:'Hard',minutes:90}],p,today);
  assert.ok(daily.tasks.some(t=>t.type==='practice'&&t.problem.id==='hard'));
});
test('LeetCode is for Python only: its SQL and Bash problems are never planned, and SQL still has enough problems', () => {
  const pool=engine.leetcodePool(plan.problems,catalog.topicSkills,{});
  assert.deepEqual([...new Set(pool.map(p=>p.track))].sort(),['pd','py']);
  assert.equal(pool.length,90,'78 Python and 12 pandas problems');
  assert.ok(pool.every(p=>p.platform==='LeetCode'&&p.skills.length&&!p.past));
  const others=catalog.problems.filter(p=>p.track==='sql');
  assert.ok(others.every(p=>p.platform!=='LeetCode'));
  for(const [skill,least] of [['sql-basics',100],['sql-windows',40],['sql-recursion',3]])assert.ok(others.filter(p=>p.skills.includes(skill)).length>=least,skill);
});
test('a LeetCode SQL problem solved before still counts as evidence, but never comes back as a re-solve or a new problem', () => {
  const p=progress();p.profile={target:3,focus:'all'};
  p.log={'sql:rising-temperature':[['2026-11-01','help']],'sql:combine-two-tables':[['2026-11-01','ok'],['2026-11-20','ok']],'py:two-sum':[['2026-11-01','help']]};
  for(const s of catalog.skills)p.skills[s.id]={level:1,date:'2026-11-01'};
  const pool=[...engine.leetcodePool(plan.problems,catalog.topicSkills,p.log),...catalog.problems];
  assert.deepEqual(pool.filter(x=>x.past).map(x=>x.id).sort(),['sql:combine-two-tables','sql:rising-temperature']);
  assert.deepEqual(engine.reviewQueue(pool,p,today).map(x=>x.p.id),['py:two-sum']);
  const needs=engine.knowledge(catalog.skills,pool,p,today).get('sql-basics');
  assert.ok(needs.clean>=2&&needs.help>0,'both solves are still evidence for SQL basics');
  for(let i=0;i<120;i++){
    const day=engine.addDays(today,i),daily=engine.dailyPlan(catalog,pool,p,day),problems=daily.tasks.filter(t=>t.problem);
    assert.equal(problems.length,4);
    for(const t of problems){assert.ok(t.problem.platform!=='LeetCode'||['py','pd'].includes(t.problem.track),t.problem.id);(p.log[t.problem.id]=p.log[t.problem.id]||[]).push([day,'ok']);}
    for(const t of daily.tasks.filter(t=>t.type==='learn'))p.skills[t.skill.id]={level:Math.min(3,t.stage),date:day};
  }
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

test('course watch progress skips completed lessons and resumes the unfinished topic',()=>{
  const p=progress();p.profile.focus='Advanced Python';p.courseProgress={};
  const skills=catalog.skills.filter(s=>['python-core','python-parameters'].includes(s.id));
  const core=skills.find(s=>s.id==='python-core');const parameters=skills.find(s=>s.id==='python-parameters');
  for(const id of core.lessonIds)p.courseProgress[core.lessonVideos[id]]='done';
  p.courseProgress[parameters.lessonVideos['p1-244']]='done';
  p.courseProgress[parameters.lessonVideos['p1-250']]='in_progress';
  const daily=engine.dailyPlan({...catalog,skills},[],p,today);
  const learn=daily.tasks.find(t=>t.type==='learn');
  assert.equal(learn.skill.id,'python-parameters');assert.equal(learn.lessons[0].id,'p1-250','the started lesson comes first');
  assert.ok(!learn.lessons.some(l=>l.id==='p1-244'),'finished lessons are skipped');
  assert.match(learn.reason,/already started/);
  assert.equal(p.skills['python-core'],undefined,'watching never awards applied competence');
});
test('completed course concepts become a work exercise instead of another generic rewatch',()=>{
  const p=progress();p.courseProgress={};
  const skill=catalog.skills.find(s=>s.id==='python-core');
  for(const id of skill.lessonIds)p.courseProgress[skill.lessonVideos[id]]='done';
  const daily=engine.dailyPlan({...catalog,skills:[skill]},[],p,today);
  const next=daily.tasks.find(t=>t.type==='learn');
  assert.deepEqual(next.lessons,[]);assert.equal(next.stage,2);assert.match(next.reason,/completed all/);
});
test('repeated mistakes in decorators recommend the supplied decorator lesson',()=>{
  const p=progress();p.courseProgress={};
  for(const skill of catalog.skills)for(const id of skill.lessonIds||[])p.courseProgress[skill.lessonVideos[id]]='done';
  p.log.bad=[['2026-12-01','help'],['2026-12-02','help']];
  const daily=engine.dailyPlan(catalog,[{id:'bad',skills:['python-decorators'],difficulty:'Medium',minutes:20}],p,today);
  const learning=daily.tasks.find(t=>t.type==='learn');
  assert.equal(learning.skill.id,'python-decorators');assert.equal(learning.lessons[0].id,'p1-376');assert.equal(learning.revisit,true);
});
test('advanced focus includes missing foundations rather than returning an empty plan',()=>{
  const p=progress();p.profile.focus='Advanced Python';
  const daily=engine.dailyPlan(catalog,[],p,today);
  assert.equal(daily.tasks[0].skill.id,'python-core');assert.ok(daily.tasks[0].lessons.length);
});
test('two independent practice days advance learning recommendations without a manual assessment',()=>{
  const p=progress();p.log.basic=[['2026-12-01','ok'],['2026-12-02','ok']];
  const evidence=engine.knowledge(catalog.skills,[{id:'basic',skills:['sql-basics']}],p,today);
  assert.equal(evidence.get('sql-basics').level,1);
  assert.equal(p.skills['sql-basics'],undefined);
});
test('all 158 course transcripts and their exact synced video links are present',()=>{
  assert.equal(catalog.lessons.length,158);
  const content=require('../data/content.json');const videos=new Map(content.map(v=>[v.id,v]));
  for(const lesson of catalog.lessons){
    assert.equal(videos.get(lesson.videoId)?.link,lesson.videoUrl);
    assert.ok(fs.existsSync('public'+decodeURIComponent(lesson.transcript)),lesson.id);
  }
  const ids=new Set(catalog.lessons.map(l=>l.id));
  for(const s of catalog.skills)for(const id of s.lessonIds||[])assert.ok(ids.has(id),id);
  assert.equal(catalog.skills.find(s=>s.id==='python-concurrency').lessonIds,undefined,'do not pretend Part 1 covers async I/O');
});

test('all course videos use the supplied video-links.md and preserve lesson identity',()=>{
  const markdown=fs.readFileSync('public/course-materials/part-1-functional/video-links.md','utf8');
  const urls=[...markdown.matchAll(/\]\((https:\/\/t\.me\/[^)]+)\)/g)].map(m=>m[1]);
  assert.equal(urls.length,158);
  for(const lesson of catalog.lessons){assert.equal(lesson.videoSource,'video-links.md');assert.ok(urls.includes(lesson.videoUrl),lesson.id);}
  assert.equal(catalog.lessons.find(l=>l.id==='p1-364').videoUrl,'https://t.me/sm1523/363');
  assert.equal(catalog.lessons.find(l=>l.id==='p1-376').videoUrl,'https://t.me/sm1523/375');
});

test('a Python level covers advanced Python and its prerequisites while a SQL goal excludes unrelated failures',()=>{
  const p=progress();p.profile.focusAreas=['Python','Advanced Python'];p.profile.prioritySkills=['python-decorators'];
  let daily=engine.dailyPlan(catalog,catalog.problems,p,today);
  assert.equal(daily.tasks[0].skill.id,'python-core');
  assert.ok(daily.tasks.every(t=>!t.skill||['Python','Advanced Python'].includes(t.skill.area)));
  p.profile.focusAreas=['SQL'];p.assessmentSignals=[{skill:'python-decorators',incorrect:true}];
  daily=engine.dailyPlan(catalog,catalog.problems,p,today);
  assert.ok(daily.tasks.length>0);assert.ok(daily.tasks.every(t=>!t.skill||t.skill.area==='SQL'));
});

test('tool levels include required project skills and their cross-tool prerequisites',()=>{
  const p=progress();p.profile.focusAreas=['Python','Advanced Python'];p.profile.requiredSkills=['data-quality'];
  const daily=engine.dailyPlan(catalog,catalog.problems,p,today);
  assert.ok(daily.needs.some(x=>x.skill.id==='sql-basics'));
  assert.equal(daily.tasks.some(t=>t.skill?.id==='data-quality'||t.problem?.skills.includes('data-quality')),false,'teach the missing prerequisite first');
});
