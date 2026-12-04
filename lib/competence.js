const crypto=require('node:crypto');
const {domains,items,projects,rubric}=require('./competence-bank');
const {learningLevels}=require('./learning-levels');
const DAY=86400000;
const UNKNOWN_ANSWER='unknown';
const POLICY=Object.freeze({version:1,prior:0.2,guess:0.25,slip:0.1,learn:0.08,confidence:0.9,accuracy:0.85,distinctItems:6,retentionDays:7,freshDays:90,labPasses:2,projectPercent:85,criticalScore:3});
const labs=[
 {id:'python-batch',title:'Python: canonical payment batches',domains:['python','quality'],skills:['python-parameters','python-testing'],minutes:30,instructions:'For each case, keep the event with the largest ingested_at for each event_id. Ignore latest events whose status is not completed. Convert decimal-string amounts into integer cents without binary-float rounding. Return one row per customer_id with count and total_cents, sorted by customer_id. Return {"outputs": [rows_for_case_1, ...]}.',schema:{customer_id:'string',count:'integer',total_cents:'integer'}},
 {id:'sql-cohort',title:'SQL: first versus returning customers',domains:['sql','modeling'],skills:['sql-windows','data-modeling'],minutes:30,instructions:'Use only completed orders. For each customer find the first completed order date. For each date with completed activity, count distinct new_customers whose first completed date is that date and distinct returning_customers whose first date is earlier. Multiple orders by one customer on one day count once. Return rows sorted by date. Return {"outputs": [rows_for_case_1, ...]}.',schema:{date:'YYYY-MM-DD',new_customers:'integer',returning_customers:'integer'}},
 {id:'spark-latest',title:'PySpark: deterministic CDC state',domains:['spark','streaming'],skills:['spark-joins','streaming'],minutes:30,instructions:'For each entity_id choose the event with the largest version, then largest ingestion_seq, then lexicographically largest event_id. Remove entities whose winning event has deleted=true. Preserve null values. Return entity_id, version and value sorted by entity_id. Use a DataFrame window in your implementation. Return {"outputs": [rows_for_case_1, ...]}. The checker validates output; the project reviewer assesses implementation and execution plans.',schema:{entity_id:'string',version:'integer',value:'integer or null'}}
];
const itemById=new Map(items.map(i=>[i.id,i]));
function fault(message,status=400){return Object.assign(new Error(message),{status});}
function shuffle(list){const a=[...list];for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(0,i+1);[a[i],a[j]]=[a[j],a[i]];}return a;}
function empty(){return {version:1,attempts:[],projects:{}};}
function normalize(raw){return {version:1,attempts:Array.isArray(raw?.attempts)?raw.attempts:[],projects:raw?.projects&&typeof raw.projects==='object'?raw.projects:{}};}
function bkt(prior,correct){const likelihood=correct?1-POLICY.slip:POLICY.slip;const chance=correct?POLICY.guess:1-POLICY.guess;const posterior=prior*likelihood/(prior*likelihood+(1-prior)*chance);return posterior+(1-posterior)*POLICY.learn;}
// Independent, fresh quiz attempts in completion order; shared by every domain.
function scoredQuizzes(record,now){return record.attempts.filter(a=>a.kind==='quiz'&&a.completedAt&&a.completedAt<=now&&now-a.completedAt<=POLICY.freshDays*DAY&&!a.assisted).sort((a,b)=>a.completedAt-b.completedAt);}
// Question order for a new quiz, per domain: never-asked items first (coverage),
// then items whose latest answer was wrong or "I don't know" (so a fixed
// misconception can be shown), then correct items answered longest ago (spaced
// retrieval). Ties stay in random order.
function selectItems(record,domainIds,perDomain){
  const latest=new Map();
  for(const a of record.attempts)if(a.completedAt)for(const r of a.results||[]){const seen=latest.get(r.itemId);if(!seen||a.completedAt>=seen.at)latest.set(r.itemId,{at:a.completedAt,correct:!!r.correct});}
  const rank=i=>{const r=latest.get(i.id);return !r?0:r.correct?2:1;};
  const lastAt=i=>latest.get(i.id)?.at||0;
  return domainIds.flatMap(id=>shuffle(items.filter(i=>i.domain===id)).sort((a,b)=>rank(a)-rank(b)||lastAt(a)-lastAt(b)).slice(0,perDomain));
}
function knowledge(record,domain,now,quizzes=scoredQuizzes(record,now)){
  const entries=[];const passes=[];
  for(const a of quizzes){
    const matches=(a.results||[]).filter(r=>itemById.get(r.itemId)?.domain===domain.id);
    for(const r of matches)entries.push({...r,at:a.completedAt});
    if(a.domainId===domain.id&&matches.length===3&&matches.every(r=>r.correct))passes.push(a.completedAt);
  }
  const seen=new Set(),latest=new Map();let confidence=POLICY.prior;
  for(const r of entries){const key=r.itemId+'|'+new Date(r.at).toISOString().slice(0,10);if(seen.has(key))continue;seen.add(key);latest.set(r.itemId,r);confidence=bkt(confidence,r.correct);}
  const correct=[...latest.values()].filter(r=>r.correct).length;
  const accuracy=latest.size?correct/latest.size:0;
  const retention=passes.length>=2&&passes.at(-1)-passes[0]>=POLICY.retentionDays*DAY;
  const fresh=!!passes.length&&now-passes.at(-1)<=POLICY.freshDays*DAY;
  const knowledgePass=latest.size>=POLICY.distinctItems&&accuracy>=POLICY.accuracy&&confidence>=POLICY.confidence;
  const nextCheckAt=passes.length&&!retention?passes[0]+POLICY.retentionDays*DAY:null;
  return {...domain,confidence,accuracy,distinct:latest.size,correct,knowledgePass,retention,fresh,passed:knowledgePass&&retention&&fresh,passes:passes.length,nextCheckAt,wrongSkills:[...new Set([...latest.values()].filter(r=>!r.correct).map(r=>itemById.get(r.itemId)?.skill).filter(Boolean))]};
}
function projectStatus(project,evidence){
  const missing=[];
  if(!evidence)return {...project,passed:false,missing:['Submit the artifact, measured reports and a recorded external review.'],score:0};
  if(evidence.reviewKind!=='peer')missing.push('Record an external review; a self-review remains a draft.');
  for(const field of ['testReport','failureDrill','performanceReport','reviewNotes'])if(typeof evidence[field]!=='string'||evidence[field].trim().length<80)missing.push(field+' needs a concrete report of at least 80 characters.');
  if(!/^https:\/\/[^\s]+$/.test(evidence.artifact||''))missing.push('Provide an HTTPS artifact/repository URL.');
  if(!/^[a-f0-9]{40}$/i.test(evidence.commit||''))missing.push('Pin the submitted implementation to a full 40-character Git commit.');
  if(typeof evidence.reviewer!=='string'||evidence.reviewer.trim().length<3)missing.push('Name the external reviewer.');
  let total=0;
  for(const r of rubric){const v=evidence.scores?.[r.id];if(!Number.isInteger(v)||v<0||v>4)missing.push('Score every rubric dimension from 0 to 4.');else{total+=v;if(r.critical&&v<POLICY.criticalScore)missing.push(r.title+' needs at least 3/4.');}}
  const score=total/(rubric.length*4)*100;
  if(score<POLICY.projectPercent)missing.push('The rubric total must reach 85%.');
  return {...project,passed:!missing.length,missing,score,evidence};
}
function summary(raw,now=Date.now()){
  const record=normalize(raw),quizzes=scoredQuizzes(record,now),ds=domains.map(d=>knowledge(record,d,now,quizzes));
  const ps=projects.map(p=>projectStatus(p,record.projects[p.id]));
  for(const p of ps){p.unlocked=p.requires.every(id=>ps.find(x=>x.id===id)?.passed);if(!p.unlocked){p.passed=false;p.missing.unshift('Complete the preceding project review.');}}
  const ls=labs.map(l=>{const successes=record.attempts.filter(a=>a.kind==='lab'&&a.labId===l.id&&a.passed&&!a.assisted&&a.completedAt<=now);const passes=new Set(successes.map(a=>a.seed)).size;return {...l,passes,passed:passes>=POLICY.labPasses};});
  const diagnosticCompleted=record.attempts.some(a=>a.kind==='quiz'&&!a.domainId&&a.completedAt<=now);
  const benchmarkComplete=ds.every(d=>d.passed)&&ps.every(p=>p.passed)&&ls.every(l=>l.passed);
  let nextAction;
  {
    const eligible=ds.filter(d=>!d.passed&&(!d.nextCheckAt||d.nextCheckAt<=now)&&d.requires.every(id=>ds.find(x=>x.id===id)?.passes>0)).sort((a,b)=>a.confidence-b.confidence||a.distinct-b.distinct);
    const d=eligible[0];
    const l=ls.find(l=>!l.passed&&l.domains.every(id=>ds.find(d=>d.id===id)?.passes>0));
    const p=ps.find(p=>p.unlocked&&!p.passed);
    if(d)nextAction={id:'check:'+d.id,kind:'check',domainId:d.id,title:'Demonstrate '+d.title,minutes:12,reason:d.wrongSkills.length?'Review the concepts missed in your scored attempt, then take a fresh check.':'Demonstrate knowledge independently; watched lessons and manual ratings do not pass this gate.',skills:d.wrongSkills.length?d.wrongSkills:d.skills,retention:d.passes>0};
    else if(l)nextAction={id:'lab:'+l.id,kind:'lab',labId:l.id,title:l.title,minutes:30,requiredPasses:l.passes+1,reason:'Validate a new randomized input variant against the server-side output checker.'};
    else if(p)nextAction={id:'project:'+p.id,kind:'project',projectId:p.id,title:p.title,minutes:30,reason:'Produce a working artifact, test failure recovery and record a rubric-based external review.'};
    else nextAction={id:'maintenance',kind:'maintenance',title:'Maintain your demonstrated skills',minutes:15,reason:'Keep practising and recheck knowledge as evidence becomes stale.'};
  }
  const state={version:1,serverTime:now,policy:POLICY,domains:ds,projects:ps,labs:ls,diagnosticCompleted,benchmarkComplete,nextAction,
    label:benchmarkComplete?'Strong-middle benchmark complete':ps[0].passed?'Building independent delivery evidence':diagnosticCompleted?'Close your demonstrated skill gaps':'Build your foundations, then check your skills',
    assurance:'This is an internal learning benchmark. Output checks are server-scored; assistance and external-review authorship are self-reported. It does not certify a job title or guarantee hiring.',
    attempts:record.attempts.filter(a=>a.completedAt).map(a=>({id:a.id,kind:a.kind,domainId:a.domainId,labId:a.labId,completedAt:a.completedAt,passed:a.passed,assisted:a.assisted,score:a.score})).slice(-30),
    active:record.attempts.filter(a=>!a.completedAt&&a.expiresAt>now).map(a=>({id:a.id,kind:a.kind,domainId:a.domainId,labId:a.labId,expiresAt:a.expiresAt})),
    activity:record.attempts.filter(a=>a.completedAt&&a.completedAt<=now&&now-a.completedAt<366*DAY).map(a=>({id:a.id,completedAt:a.completedAt,kind:a.kind,domainId:a.domainId,labId:a.labId})),
    familiarSkills:[...new Set(ds.filter(d=>d.knowledgePass).flatMap(d=>d.skills))],
    signals:ds.flatMap(d=>d.wrongSkills.map(skill=>({skill,incorrect:true,at:now}))) };
  state.levels=learningLevels(state);
  return state;
}
// Mulberry32: a small, well-mixed 32-bit generator. The previous LCG used its low
// bits (value % n), which repeat with period 4, so every variant cancelled exactly
// every fourth row and alternated amount parity whatever the seed.
function randomLab(labId,seed){
  let state=(seed||1)>>>0;
  const rand=n=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return Math.floor(((t^t>>>14)>>>0)/4294967296*n);};
  return Array.from({length:8},(_,caseId)=>{
    if(caseId===0)return labId==='sql-cohort'?{orders:[]}:{events:[]};
    if(labId==='python-batch'){
      const rows=Array.from({length:12},(_,i)=>({event_id:'e'+rand(7),customer_id:'c'+rand(4),ingested_at:i,amount:`${rand(70)}.${String(rand(100)).padStart(2,'0')}`,status:rand(4)?'completed':'cancelled'}));
      rows.push({event_id:'cancel-check',customer_id:'cCancelled',ingested_at:80,amount:'19.99',status:'completed'},{event_id:'cancel-check',customer_id:'cCancelled',ingested_at:81,amount:'19.99',status:'cancelled'},{event_id:'precision-a',customer_id:'cPrecision',ingested_at:90,amount:'0.10',status:'completed'},{event_id:'precision-b',customer_id:'cPrecision',ingested_at:91,amount:'0.20',status:'completed'});
      rows.push({event_id:'tiny',customer_id:'c'+caseId,ingested_at:99,amount:'0.10',status:'completed'});
      return {events:rows.reverse()};
    }
    if(labId==='sql-cohort')return {orders:[{order_id:98,customer_id:'edge',date:'2025-12-31',status:'cancelled'},{order_id:99,customer_id:'edge',date:'2026-01-01',status:'completed'},{order_id:100,customer_id:'edge',date:'2026-01-01',status:'completed'},...Array.from({length:16},(_,i)=>({order_id:i,customer_id:'c'+rand(5),date:`2026-01-${String(1+rand(4)).padStart(2,'0')}`,status:rand(4)?'completed':'cancelled'}))]};
    return {events:[{entity_id:'force-null',version:1,ingestion_seq:1,event_id:'a',deleted:false,value:123},{entity_id:'force-null',version:1,ingestion_seq:1,event_id:'b',deleted:false,value:null},{entity_id:'force-delete',version:1,ingestion_seq:1,event_id:'a',deleted:false,value:123},{entity_id:'force-delete',version:2,ingestion_seq:1,event_id:'b',deleted:true,value:123},...Array.from({length:18},(_,i)=>({entity_id:'entity'+rand(5),version:rand(4),ingestion_seq:rand(4),event_id:'evt'+String(i).padStart(2,'0'),deleted:rand(5)===0,value:rand(5)===0?null:rand(1000)}))]};
  });
}
function expected(labId,input){
  if(labId==='python-batch'){
    const latest=new Map();for(const e of input.events)if(!latest.has(e.event_id)||e.ingested_at>latest.get(e.event_id).ingested_at)latest.set(e.event_id,e);
    const totals=new Map();for(const e of latest.values())if(e.status==='completed'){const [whole,fraction]=e.amount.split('.');const cents=Number(BigInt(whole)*100n+BigInt(fraction));const row=totals.get(e.customer_id)||{customer_id:e.customer_id,count:0,total_cents:0};row.count++;row.total_cents+=cents;totals.set(e.customer_id,row);}return [...totals.values()].sort((a,b)=>a.customer_id.localeCompare(b.customer_id));
  }
  if(labId==='sql-cohort'){
    const orders=input.orders.filter(o=>o.status==='completed'),first=new Map(),days=new Map();
    for(const o of orders)if(!first.has(o.customer_id)||o.date<first.get(o.customer_id))first.set(o.customer_id,o.date);
    for(const o of orders){if(!days.has(o.date))days.set(o.date,new Set());days.get(o.date).add(o.customer_id);}
    return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,customers])=>({date,new_customers:[...customers].filter(c=>first.get(c)===date).length,returning_customers:[...customers].filter(c=>first.get(c)<date).length}));
  }
  const latest=new Map();const compare=(a,b)=>a.version-b.version||a.ingestion_seq-b.ingestion_seq||a.event_id.localeCompare(b.event_id);
  for(const e of input.events)if(!latest.has(e.entity_id)||compare(e,latest.get(e.entity_id))>0)latest.set(e.entity_id,e);
  return [...latest.values()].filter(e=>!e.deleted).sort((a,b)=>a.entity_id.localeCompare(b.entity_id)).map(({entity_id,version,value})=>({entity_id,version,value}));
}
function canonical(v){if(Array.isArray(v))return v.map(canonical);if(v&&typeof v==='object')return Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]));return v;}
function publicAttempt(a){
  const base={id:a.id,kind:a.kind,domainId:a.domainId,labId:a.labId,createdAt:a.createdAt,expiresAt:a.expiresAt,completedAt:a.completedAt,result:a.completedAt?{passed:a.passed,score:a.score,assisted:a.assisted,feedback:a.feedback}:undefined};
  if(a.kind==='lab')return {...base,lab:labs.find(l=>l.id===a.labId),cases:a.cases};
  return {...base,questions:a.questions.map(({itemId,options})=>{const i=items.find(i=>i.id===itemId);return {id:itemId,domain:i.domain,prompt:i.prompt,options:[...options.map(o=>({id:o.id,text:i.choices[o.index]})),{id:UNKNOWN_ANSWER,text:"I don't know yet"}]};})};
}
function createService(storage,{now=Date.now}={}){
  const locks=new Map();
  const read=async identity=>normalize(await storage.get('competence:'+identity));
  function change(identity,fn){const previous=locks.get(identity)||Promise.resolve();const run=previous.catch(()=>{}).then(async()=>{const record=await read(identity);const response=await fn(record);await storage.set('competence:'+identity,record);return response;});locks.set(identity,run);run.finally(()=>{if(locks.get(identity)===run)locks.delete(identity);}).catch(()=>{});return run;}
  return {
    catalog:()=>({domains,projects,rubric,labs,policy:POLICY,sources:[{title:'Government data engineer capability framework',url:'https://understand-digital-data-roles-skills.service.gov.uk/role/data-engineer/'},{title:'Knowledge tracing research',url:'https://doi.org/10.1007/BF01099821'}],scoring:'Knowledge tracing uses provisional BKT parameters; thresholds are authored benchmark criteria and are not calibrated job-level predictions.'}),
    status:async identity=>summary(await read(identity),now()),
    get:async(identity,id)=>{const a=(await read(identity)).attempts.find(a=>a.id===id);if(!a)throw fault('Attempt not found',404);return publicAttempt(a);},
    start:(identity,body)=>change(identity,record=>{
      if(!body||typeof body!=='object'||Array.isArray(body))throw fault('Send an assessment request object.');
      if(record.attempts.filter(a=>!a.completedAt&&a.expiresAt>now()).length>=6)throw fault('Resume an active attempt before starting another.',409);
      if(!['diagnostic','check','lab'].includes(body.kind))throw fault('Choose diagnostic, check or lab.');
      if(body.kind==='check'&&!body.domainId)throw fault('Choose a knowledge domain.');
      const a={id:crypto.randomUUID(),createdAt:now(),expiresAt:now()+45*60*1000};
      if(body.kind==='lab'){
        if(!labs.some(l=>l.id===body.labId))throw fault('Unknown practical check');
        Object.assign(a,{kind:'lab',labId:body.labId,seed:crypto.randomBytes(4).readUInt32BE()});a.cases=randomLab(a.labId,a.seed);a.expiresAt=now()+7*DAY;
      }else{
        const domain=body.domainId;
        if(domain&&!domains.some(d=>d.id===domain))throw fault('Unknown knowledge domain');
        if(domain){const state=summary(record,now()).domains.find(d=>d.id===domain);if(state.nextCheckAt&&state.nextCheckAt>now())throw fault('The delayed check opens on '+new Date(state.nextCheckAt).toISOString(),409);}
        const selected=selectItems(record,domain?[domain]:domains.map(d=>d.id),domain?3:2);
        Object.assign(a,{kind:'quiz',domainId:domain||null,questions:selected.map(i=>({itemId:i.id,options:shuffle(i.choices.map((_,index)=>({id:crypto.randomUUID(),index})))}))});
      }
      record.attempts.push(a);return publicAttempt(a);
    }),
    submit:(identity,id,body)=>change(identity,record=>{
      if(!body||typeof body!=='object'||Array.isArray(body))throw fault('Send an assessment submission object.');
      const a=record.attempts.find(a=>a.id===id);if(!a)throw fault('Attempt not found',404);if(a.completedAt)return {attempt:publicAttempt(a),status:summary(record,now())};
      if(now()>a.expiresAt)throw fault('This attempt expired. Start a new variant.',409);
      if(typeof body.assisted!=='boolean')throw fault('State whether assistance was used.');
      let results,feedback;
      if(a.kind==='quiz'){
        if(!body.answers||typeof body.answers!=='object')throw fault('Answer every question.');
        results=a.questions.map(({itemId,options})=>{const answer=body.answers[itemId];if(answer===UNKNOWN_ANSWER)return {itemId,correct:false,unknown:true};const option=options.find(o=>o.id===answer);if(!option)throw fault('Answer every question using the supplied choices.');return {itemId,correct:option.index===0};});
        feedback=results.map(r=>{const i=items.find(i=>i.id===r.itemId);return {...r,concept:i.concept,explanation:i.explanation,skill:i.skill};});
      }else{
        if(!Array.isArray(body.outputs)||body.outputs.length!==a.cases.length)throw fault('Provide one output array per input case.');
        results=a.cases.map((input,index)=>({case:index+1,correct:JSON.stringify(canonical(body.outputs[index]))===JSON.stringify(canonical(expected(a.labId,input)))}));
        feedback=results.map(r=>({...r,message:r.correct?'Output matches.':'Output differs: check row grain, tie-breaks, filtering, nulls and required ordering.'}));
      }
      a.results=results;a.feedback=feedback;a.assisted=body.assisted;a.completedAt=now();a.score=results.filter(r=>r.correct).length/results.length*100;a.passed=results.every(r=>r.correct)&&!body.assisted;
      return {attempt:publicAttempt(a),status:summary(record,now())};
    }),
    cancel:(identity,id)=>change(identity,record=>{const a=record.attempts.find(a=>a.id===id);if(!a)throw fault('Attempt not found',404);if(a.completedAt)throw fault('Completed attempts cannot be discarded.',409);a.cancelledAt=now();a.expiresAt=now()-1;return summary(record,now());}),
    project:(identity,id,body)=>change(identity,record=>{
      if(!body||typeof body!=='object'||Array.isArray(body))throw fault('Send a project review object.');
      const project=projects.find(p=>p.id===id);if(!project)throw fault('Unknown project',404);
      const state=summary(record,now()).projects.find(p=>p.id===id);if(!state.unlocked)throw fault('Complete the preceding project review first.',409);
      if(body.reviewKind==='peer'&&String(body.reviewer).trim().toLowerCase()===identity)throw fault('Use self-review for your own assessment.');
      const fields=['artifact','commit','reviewer','reviewKind','testReport','failureDrill','performanceReport','reviewNotes'];
      const evidence=Object.fromEntries(fields.map(k=>[k,typeof body[k]==='string'?body[k].slice(0,12000):'']));
      evidence.scores=Object.fromEntries(rubric.map(r=>[r.id,body.scores?.[r.id]]));evidence.recordedAt=now();record.projects[id]=evidence;
      return summary(record,now());
    })
  };
}
module.exports={POLICY,domains,items,projects,labs,rubric,bkt,summary,randomLab,expected,createService};
