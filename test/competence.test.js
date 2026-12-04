const {test}=require('node:test');const assert=require('node:assert/strict');
const {createService,summary,domains,items,projects,labs,randomLab,expected}=require('../lib/competence');
const DAY=86400000;
function fixture(){const map=new Map();let clock=Date.UTC(2026,0,1);const storage={get:async k=>structuredClone(map.get(k)),set:async(k,v)=>map.set(k,structuredClone(v))};const service=createService(storage,{now:()=>clock});return {service,map,now:()=>clock,advance:n=>clock+=n*DAY};}
async function passQuiz(f,domainId,assisted=false){const attempt=await f.service.start('learner@example.test',{kind:domainId?'check':'diagnostic',domainId});const stored=f.map.get('competence:learner@example.test').attempts.find(a=>a.id===attempt.id);const answers=Object.fromEntries(stored.questions.map(q=>[q.itemId,q.options.find(o=>o.index===0).id]));return f.service.submit('learner@example.test',attempt.id,{answers,assisted});}
function projectEvidence(){return {artifact:'https://example.test/repository',commit:'a'.repeat(40),reviewKind:'peer',reviewer:'External reviewer',testReport:'Integration test results with nulls, duplicate business keys, late updates and deterministic timestamp ties. '.repeat(2),failureDrill:'Killed the task after staging, retried twice, restored the partition, and reconciled every output row. '.repeat(2),performanceReport:'Compared repeated equivalent runs on fixed inputs and recorded scan bytes, shuffles, memory and wall time. '.repeat(2),reviewNotes:'The reviewer requested a new late-correction rule and observed the implementation, tests and explanation of failure semantics. '.repeat(2),scores:{correctness:4,repeatability:4,testing:4,performance:4,defense:4}};}

test('manual ratings and video completion cannot satisfy the benchmark or earn a level',()=>{const s=summary({skills:{sql:{level:3}},lessons:{all:{status:'done'}},levels:{sql:'advanced'}});assert.equal(s.benchmarkComplete,false);assert.ok(s.domains.every(d=>!d.passed));assert.ok(s.levels.tracks.every(t=>t.current===null));});
test('public catalog and active attempts contain no answer key',async()=>{const f=fixture();const c=f.service.catalog();assert.equal(c.items,undefined);const a=await f.service.start('learner@example.test',{kind:'diagnostic'});assert.equal(a.questions.length,20);for(const q of a.questions){assert.equal(q.choices,undefined);assert.equal(q.options[0].index,undefined);assert.equal(q.correct,undefined);}});
test('incomplete and expired submissions cannot become evidence',async()=>{const f=fixture();const a=await f.service.start('learner@example.test',{kind:'check',domainId:'sql'});await assert.rejects(f.service.submit('learner@example.test',a.id,{answers:{},assisted:false}),/every question/);f.advance(1);await assert.rejects(f.service.submit('learner@example.test',a.id,{answers:{},assisted:false}),/expired/);assert.equal((await f.service.status('learner@example.test')).domains.find(d=>d.id==='sql').passes,0);});
test('submission is idempotent and assisted answers do not establish mastery',async()=>{const f=fixture();const first=await passQuiz(f,'sql',true);assert.equal(first.status.domains.find(d=>d.id==='sql').passes,0);const again=await f.service.submit('learner@example.test',first.attempt.id,{answers:{},assisted:false});assert.equal(again.attempt.result.assisted,true);assert.equal(f.map.get('competence:learner@example.test').attempts.length,1);});
test('retention requires a real seven-day gap and all distinct concepts',async()=>{const f=fixture();await passQuiz(f,'sql');await assert.rejects(passQuiz(f,'sql'),/delayed/);f.advance(7);const result=await passQuiz(f,'sql');const d=result.status.domains.find(d=>d.id==='sql');assert.equal(d.distinct,6);assert.equal(d.retention,true);assert.equal(d.passed,true);f.advance(91);assert.equal((await f.service.status('learner@example.test')).domains.find(d=>d.id==='sql').passed,false);});
test('a weak domain cannot be averaged away by nine strong domains',()=>{const f={attempts:[],projects:{}};let now=Date.UTC(2026,0,20);for(const d of domains.filter(d=>d.id!=='security'))for(const offset of [14,7]){f.attempts.push({kind:'quiz',domainId:d.id,completedAt:now-offset*DAY,assisted:false,results:items.filter(i=>i.domain===d.id).map(i=>({itemId:i.id,correct:true}))});}const s=summary(f,now);assert.equal(s.domains.find(d=>d.id==='security').passed,false);assert.equal(s.benchmarkComplete,false);});
test('randomized output checks require every case, preserve nulls and reject assisted passes',async()=>{const f=fixture();for(const lab of labs){const a=await f.service.start('learner@example.test',{kind:'lab',labId:lab.id});const outputs=a.cases.map(c=>expected(lab.id,c));const result=await f.service.submit('learner@example.test',a.id,{outputs,assisted:lab.id==='spark-latest'});assert.equal(result.attempt.result.score,100);assert.equal(result.status.labs.find(l=>l.id===lab.id).passes,lab.id==='spark-latest'?0:1);}});
test('random seeds change fixtures and an incorrect row cannot pass',async()=>{assert.notDeepEqual(randomLab('python-batch',1),randomLab('python-batch',2));const f=fixture();const a=await f.service.start('learner@example.test',{kind:'lab',labId:'python-batch'});const result=await f.service.submit('learner@example.test',a.id,{outputs:a.cases.map(()=>[]),assisted:false});assert.equal(result.attempt.result.passed,false);});
test('self-review and a failed critical dimension cannot unlock later projects',async()=>{const f=fixture();const evidence=projectEvidence();evidence.reviewKind='self';let s=await f.service.project('learner@example.test','warehouse',evidence);assert.equal(s.projects[0].passed,false);await assert.rejects(f.service.project('learner@example.test','batch',projectEvidence()),/preceding/);evidence.reviewKind='peer';evidence.scores.repeatability=2;s=await f.service.project('learner@example.test','warehouse',evidence);assert.equal(s.projects[0].passed,false);s=await f.service.project('learner@example.test','warehouse',projectEvidence());assert.equal(s.projects[0].passed,true);assert.equal(s.projects[1].unlocked,true);});
test('benchmark completion requires all domains, all lab variants and all sequential reviews',async()=>{const f=fixture();await passQuiz(f);for(const d of domains)await passQuiz(f,d.id);f.advance(7);for(const d of domains)await passQuiz(f,d.id);assert.equal((await f.service.status('learner@example.test')).benchmarkComplete,false);for(const l of labs)for(let i=0;i<2;i++){const a=await f.service.start('learner@example.test',{kind:'lab',labId:l.id});await f.service.submit('learner@example.test',a.id,{outputs:a.cases.map(c=>expected(l.id,c)),assisted:false});}for(const p of projects)await f.service.project('learner@example.test',p.id,projectEvidence());assert.equal((await f.service.status('learner@example.test')).benchmarkComplete,true);});
test('question bank has six distinct concepts per required domain',()=>{for(const d of domains){const bank=items.filter(i=>i.domain===d.id);assert.equal(bank.length,6);assert.equal(new Set(bank.map(i=>i.concept)).size,6);for(const i of bank)assert.equal(i.choices.length,4);}});
test('discarding an active diagnostic never counts it as completed',async()=>{const f=fixture();const a=await f.service.start('learner@example.test',{kind:'diagnostic'});const s=await f.service.cancel('learner@example.test',a.id);assert.equal(s.active.length,0);assert.equal(s.diagnosticCompleted,false);await assert.rejects(f.service.submit('learner@example.test',a.id,{answers:{},assisted:false}),/expired/);});

test('payment checker applies latest status and exact minor-unit arithmetic',()=>{
  const result=expected('python-batch',{events:[{event_id:'a',customer_id:'one',ingested_at:1,amount:'0.10',status:'completed'},{event_id:'b',customer_id:'one',ingested_at:2,amount:'0.20',status:'completed'},{event_id:'c',customer_id:'two',ingested_at:4,amount:'99.00',status:'cancelled'},{event_id:'c',customer_id:'two',ingested_at:3,amount:'99.00',status:'completed'}]});
  assert.deepEqual(result,[{customer_id:'one',count:2,total_cents:30}]);
});
test('cohort checker counts customers once per date and ignores prior cancellations',()=>{
  const result=expected('sql-cohort',{orders:[{customer_id:'a',date:'2026-01-01',status:'cancelled'},{customer_id:'a',date:'2026-01-02',status:'completed'},{customer_id:'a',date:'2026-01-02',status:'completed'},{customer_id:'b',date:'2026-01-02',status:'completed'},{customer_id:'a',date:'2026-01-03',status:'completed'}]});
  assert.deepEqual(result,[{date:'2026-01-02',new_customers:2,returning_customers:0},{date:'2026-01-03',new_customers:0,returning_customers:1}]);
});
test('CDC checker resolves full ties, keeps null and applies tombstones',()=>{
  const result=expected('spark-latest',{events:[{entity_id:'a',version:1,ingestion_seq:1,event_id:'a',deleted:false,value:7},{entity_id:'a',version:1,ingestion_seq:1,event_id:'b',deleted:false,value:null},{entity_id:'b',version:2,ingestion_seq:0,event_id:'x',deleted:true,value:8},{entity_id:'b',version:1,ingestion_seq:9,event_id:'z',deleted:false,value:9}]});
  assert.deepEqual(result,[{entity_id:'a',version:1,value:null}]);
});
test('every lab includes empty input and explicit semantic edge cases',()=>{
  for(const l of labs){const cases=randomLab(l.id,42);assert.equal(cases.length,8);assert.deepEqual(expected(l.id,cases[0]),[]);}
  const pay=expected('python-batch',randomLab('python-batch',42)[1]);assert.equal(pay.find(r=>r.customer_id==='cPrecision').total_cents,30);assert.equal(pay.some(r=>r.customer_id==='cCancelled'),false);
});

test('a scored decorator misconception recommends the actual supplied lesson despite self-rated confidence',()=>{
  const bank=require('../data/preparation-catalog.json');const planner=require('../public/prep-engine');const now=Date.UTC(2026,0,10);const today='2026-01-10';
  const state=summary({attempts:[{kind:'quiz',completedAt:now,assisted:false,results:[{itemId:'python-4',correct:false}]}]},now);
  const p={profile:{target:2,minutes:60},skills:Object.fromEntries(bank.skills.map(s=>[s.id,{level:3}])),log:{},courseProgress:{},assessmentSignals:state.signals};
  for(const skill of bank.skills)for(const id of skill.lessonIds||[])p.courseProgress[skill.lessonVideos[id]]='done';
  const task=planner.dailyPlan(bank,[],p,today).tasks.find(t=>t.type==='learn');assert.equal(task.skill.id,'python-decorators');assert.equal(task.lesson.id,'p1-376');
});

test('passing independent knowledge checks changes learning advice without awarding applied competence',()=>{
  const bank=require('../data/preparation-catalog.json');const planner=require('../public/prep-engine');
  const core=bank.skills.find(s=>s.id==='python-core');const p={profile:{target:2,minutes:30},skills:{},log:{},checkpointFamiliarity:['python-core']};
  const next=planner.dailyPlan({...bank,skills:[core]},[],p,'2026-01-10').tasks[0];assert.equal(next.lesson,undefined);assert.match(next.reason,/Independent knowledge/);assert.equal(p.skills['python-core'],undefined);
});

const trackLevel=(status,track,level)=>status.levels.tracks.find(t=>t.id===track).levels.find(l=>l.id===level);
test('a level requires independent evidence and foundation SQL never awards a career level',async()=>{
  const f=fixture();await passQuiz(f,undefined,true);await passQuiz(f,'sql',true);
  let s=await f.service.status('learner@example.test');assert.equal(trackLevel(s,'sql','foundations').earned,false);
  await passQuiz(f,'sql');s=await f.service.status('learner@example.test');
  assert.equal(trackLevel(s,'sql','foundations').earned,true);
  assert.equal(s.levels.tracks.find(t=>t.id==='sql').current.title,'SQL foundations');
  assert.equal(trackLevel(s,'sql','intermediate').earned,false);
  assert.equal(trackLevel(s,'data-engineering','junior').earned,false);
});
test('Intermediate SQL needs all concepts and an independent practical variant, and persists',async()=>{
  const f=fixture();await passQuiz(f);await passQuiz(f,'sql');
  assert.equal(trackLevel(await f.service.status('learner@example.test'),'sql','intermediate').earned,false);
  f.advance(7);await passQuiz(f,'sql');
  let s=await f.service.status('learner@example.test');assert.equal(trackLevel(s,'sql','intermediate').nextAction.kind,'lab');
  const a=await f.service.start('learner@example.test',{kind:'lab',labId:'sql-cohort'});
  await f.service.submit('learner@example.test',a.id,{outputs:a.cases.map(c=>expected('sql-cohort',c)),assisted:false});
  s=await f.service.status('learner@example.test');assert.equal(trackLevel(s,'sql','intermediate').earned,true);
  assert.equal(trackLevel(s,'sql','advanced').earned,false);
  const again=createService({get:async k=>f.map.get(k),set:async(k,v)=>f.map.set(k,v)},{now:f.now});
  assert.equal(trackLevel(await again.status('learner@example.test'),'sql','intermediate').earned,true);
  f.advance(91);assert.equal(trackLevel(await f.service.status('learner@example.test'),'sql','intermediate').earned,false);
});
test('waiting for retention does not block an available lab for the selected level',async()=>{
  const f=fixture();await passQuiz(f);await passQuiz(f,'sql');
  const level=trackLevel(await f.service.status('learner@example.test'),'sql','intermediate');
  assert.equal(level.nextAction.kind,'lab');assert.equal(level.nextAction.labId,'sql-cohort');
  const a=await f.service.start('learner@example.test',{kind:'lab',labId:'sql-cohort'});
  const s=(await f.service.submit('learner@example.test',a.id,{outputs:a.cases.map(c=>expected('sql-cohort',c)),assisted:false})).status;
  const waiting=trackLevel(s,'sql','intermediate').nextAction;
  assert.equal(waiting.kind,'wait');assert.equal(waiting.availableAt,f.now()+7*DAY);
});
test('the full benchmark earns every cumulative career and tool level',async()=>{
  const f=fixture();await passQuiz(f);for(const d of domains)await passQuiz(f,d.id);f.advance(7);for(const d of domains)await passQuiz(f,d.id);
  for(const l of labs)for(let i=0;i<2;i++){const a=await f.service.start('learner@example.test',{kind:'lab',labId:l.id});await f.service.submit('learner@example.test',a.id,{outputs:a.cases.map(c=>expected(l.id,c)),assisted:false});}
  // Reviewed delivery, rather than a high quiz average, is required for the career levels.
  assert.equal(trackLevel(await f.service.status('learner@example.test'),'data-engineering','junior').earned,false);
  await f.service.project('learner@example.test','warehouse',projectEvidence());
  let s=await f.service.status('learner@example.test');assert.equal(trackLevel(s,'data-engineering','junior').earned,true);assert.equal(trackLevel(s,'data-engineering','middle').earned,false);
  await f.service.project('learner@example.test','batch',projectEvidence());
  s=await f.service.status('learner@example.test');assert.equal(trackLevel(s,'data-engineering','middle').earned,true);assert.equal(trackLevel(s,'data-engineering','strong-middle').earned,false);
  for(const p of projects.slice(2))await f.service.project('learner@example.test',p.id,projectEvidence());
  s=await f.service.status('learner@example.test');assert.equal(s.benchmarkComplete,true);assert.ok(s.levels.tracks.every(t=>t.levels.every(l=>l.earned&&l.percent===100&&l.nextAction===null)));
});

test('I do not know is available on new and resumed quizzes and records a learning gap',async()=>{
  const f=fixture();const a=await f.service.start('learner@example.test',{kind:'diagnostic'});
  for(const q of a.questions){assert.equal(q.options.length,5);assert.deepEqual(q.options.at(-1),{id:'unknown',text:"I don't know yet"});}
  // The option is added on read, so stored attempts from before this feature work too.
  const stored=f.map.get('competence:learner@example.test').attempts[0];assert.equal(stored.questions[0].options.length,4);
  const resumed=await f.service.get('learner@example.test',a.id);assert.equal(resumed.questions[0].options.at(-1).id,'unknown');
  const answers=Object.fromEntries(resumed.questions.map(q=>[q.id,'unknown']));
  const result=await f.service.submit('learner@example.test',a.id,{answers,assisted:false});
  assert.equal(result.attempt.result.score,0);assert.equal(result.attempt.result.passed,false);assert.equal(result.attempt.result.assisted,false);
  assert.ok(result.attempt.result.feedback.every(r=>r.unknown&&!r.correct&&r.skill));
  assert.ok(result.status.domains.every(d=>!d.passed&&d.correct===0));assert.ok(result.status.signals.length>0);
  assert.ok(result.status.levels.tracks.every(t=>t.current===null));
});
test('unknown answers can mix with correct choices while missing and invalid answers remain rejected',async()=>{
  const f=fixture();const a=await f.service.start('learner@example.test',{kind:'check',domainId:'python'});
  const answers=Object.fromEntries(a.questions.map(q=>[q.id,'unknown']));
  answers[a.questions[0].id]=a.questions[0].options.find(o=>o.text===items.find(i=>i.id===a.questions[0].id).choices[0]).id;
  const first={...answers};delete first[a.questions[1].id];
  await assert.rejects(f.service.submit('learner@example.test',a.id,{answers:first,assisted:false}),/supplied choices/);
  await assert.rejects(f.service.submit('learner@example.test',a.id,{answers:{...answers,[a.questions[1].id]:'invalid'},assisted:false}),/supplied choices/);
  const result=await f.service.submit('learner@example.test',a.id,{answers,assisted:false});
  assert.ok(Math.abs(result.attempt.result.score-100/3)<1e-10);assert.equal(result.attempt.result.feedback.filter(r=>r.unknown).length,2);
});


test('levels use progressive checks without requiring the optional mixed diagnostic',async()=>{
  const f=fixture();const initial=await f.service.status('learner@example.test');
  assert.equal(initial.nextAction.kind,'check');assert.ok(initial.levels.tracks.every(t=>t.levels.every(l=>l.requirements.every(r=>r.kind!=='diagnostic'))));
  await passQuiz(f,'sql');const state=await f.service.status('learner@example.test');
  assert.equal(state.diagnosticCompleted,false);assert.equal(trackLevel(state,'sql','foundations').earned,true);
});
