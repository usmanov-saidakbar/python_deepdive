let competenceCatalog=null,competenceState=null,competenceError='',assessmentSession=null,questionIndex=0;
const openProjects=new Set();
let anonymousAssessmentId='';
function assessmentIdentity(){
  if(email)return email;
  if(anonymousAssessmentId)return anonymousAssessmentId;
  let id='';
  try{id=localStorage.getItem('lms-evidence-profile')||'';}catch{}
  if(!id){
    // getRandomValues is available on plain HTTP; randomUUID requires a secure context.
    const bytes=new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    const uuid=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    id='browser-'+uuid+'@local.lms';
    try{localStorage.setItem('lms-evidence-profile',id);}catch{}
  }
  anonymousAssessmentId=id;
  return id;
}
function evidenceUrl(path=''){return '/api/competence/'+encodeURIComponent(assessmentIdentity())+path;}
async function evidenceRequest(url,body){const res=await fetch(url,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await res.json();if(!res.ok)throw new Error(data.error||'The check could not be saved.');return data;}
async function loadCompetence(){
  competenceError='';
  try{const identity=assessmentIdentity();const [catalogue,state]=await Promise.all([competenceCatalog||evidenceRequest('/api/competence/catalog'),evidenceRequest(evidenceUrl())]);if(identity!==assessmentIdentity())return;competenceCatalog=catalogue;competenceState=state;progress.assessmentSignals=state.signals;progress.checkpointFamiliarity=state.familiarSkills||[];}
  catch(error){competenceState=null;progress.assessmentSignals=[];progress.checkpointFamiliarity=[];competenceError='Evidence is unavailable. Learning still works; no benchmark status can be awarded until checks load.';}
}
function competenceActionDone(action){if(!competenceState)return false;if(action.kind==='diagnostic')return competenceState.diagnosticCompleted;if(action.kind==='check'){const d=competenceState.domains.find(d=>d.id===action.domainId);return action.retention?d?.passed:d?.passes>0;}if(action.kind==='lab')return (competenceState.labs.find(l=>l.id===action.labId)?.passes||0)>=(action.requiredPasses||2);if(action.kind==='project')return competenceState.projects.find(p=>p.id===action.projectId)?.passed;return false;}
function buildCompetenceRoutine(){
  const goal=learningGoalPlan();const budget=Math.max(15,Math.min(180,Number(progress.profile.minutes)||60));const proposed=goal.action;const action=CareerPlan.readyForCheck(proposed,catalog,goal.progress,plan.problems,todayIso())?proposed:null;
  if(!action||['maintenance','wait'].includes(action.kind))return PrepEngine.dailyPlan(catalog,plan.problems,goal.progress,todayIso());
  const checkMinutes=Math.min(budget,action.minutes);const available=budget-checkMinutes;
  if(available<10)return {budget,tasks:[{type:'checkpoint',action,minutes:checkMinutes,reason:action.reason}],used:checkMinutes};
  // Plan exactly the minutes left after the check (the profile budget has a 15-minute floor).
  const base=PrepEngine.dailyPlan(catalog,plan.problems,goal.progress,todayIso(),{budget:available});
  let remaining=available;const tasks=[{type:'checkpoint',action,minutes:checkMinutes,reason:action.reason}];
  for(const t of base.tasks){if(remaining<5)break;const minutes=Math.min(t.minutes,remaining);tasks.push({...t,minutes});remaining-=minutes;}
  return {budget,tasks,used:budget-remaining};
}
function openCompetenceAction(action){showView('competence');if(action.kind==='diagnostic')startEvidence({kind:'diagnostic'});else if(action.kind==='check')startEvidence({kind:'check',domainId:action.domainId});else if(action.kind==='lab')startEvidence({kind:'lab',labId:action.labId});else{openProjects.add(action.projectId);renderCompetence();document.getElementById('project-'+action.projectId)?.scrollIntoView();}}
function renderCompetence(){
  const panel=document.getElementById('competence-panel');if(!panel)return;
  if(!competenceState||!competenceCatalog){panel.innerHTML=`<p role="status">${escapeHtml(competenceError||'Loading checks…')}</p><button type="button" class="button-quiet" id="evidence-retry">Retry</button>`;document.getElementById('evidence-retry').onclick=async()=>{await loadCompetence();renderCompetence();};return;}
  const s=competenceState;const met=s.domains.filter(d=>d.passed).length+s.labs.filter(l=>l.passed).length+s.projects.filter(p=>p.passed).length;
  panel.innerHTML=`<div class="evidence-summary"><h2>${escapeHtml(s.label)}</h2><p>${met} / 17 requirements met. Every required domain, practical check and project must pass; scores are not averaged across weak areas.</p><p class="evidence-note">${escapeHtml(s.assurance)}</p><button type="button" id="baseline-start" class="button-primary">${s.diagnosticCompleted?'Repeat diagnostic':'Optional mixed knowledge check'}</button><p class="evidence-note">For after learning: 20 scenarios · 45-minute limit. ${email?'Saved under your connected profile.':'Saved under this browser’s profile. Connect your email in Profile before starting if you want cross-device evidence.'}</p></div><div id="active-evidence"></div><details class="evidence-section"><summary>Knowledge checks · ${s.domains.filter(d=>d.passed).length} / 10 domains</summary><p>Each domain needs 6 distinct concepts, at least 85% latest-answer accuracy, a model estimate of at least 90%, and two independent passing checks at least 7 days apart. Evidence must be less than 90 days old. Only the first independent answer to an item on a UTC day updates the mastery model. The model uses provisional parameters; it does not predict a job level.</p><div id="domain-checks"></div></details><details class="evidence-section"><summary>Practical output checks · ${s.labs.filter(l=>l.passed).length} / 3</summary><p>Run your own Python, SQL or PySpark implementation locally, then submit its JSON results. All 8 randomized cases must match on two different variants. This checks outputs; code quality and genuine use of the tool are assessed during project review.</p><div id="practical-checks"></div></details><details class="evidence-section"><summary>Working projects & external reviews · ${s.projects.filter(p=>p.passed).length} / 4</summary><p>Use a working repository pinned to a commit. A self-review is a draft. A recorded external review needs at least 3/4 in every critical dimension and 85% overall. Reviewer identity and authorship are not authenticated by this personal tracker.</p><div id="project-checks"></div></details><details class="evidence-section"><summary>Criteria and method</summary><p>These are authored learning benchmarks informed by role responsibilities and knowledge-tracing research. They have not been validated as a hiring certification. Course checkboxes and manual ratings do not satisfy these gates.</p><p>${downloads(competenceCatalog.sources)}</p></details>`;
  document.getElementById('baseline-start').onclick=()=>startEvidence({kind:'diagnostic'});
  for(const attempt of s.active){const row=document.createElement('p');const btn=document.createElement('button');btn.type='button';btn.className='button-quiet';btn.textContent='Resume '+(attempt.labId||attempt.domainId||'diagnostic');btn.onclick=async()=>{try{assessmentSession=await evidenceRequest(evidenceUrl('/attempts/'+attempt.id));questionIndex=0;renderSession();document.getElementById('competence-session').showModal();}catch(e){competenceError=e.message;renderCompetence();}};row.appendChild(btn);const discard=document.createElement('button');discard.type='button';discard.className='button-quiet';discard.textContent='Discard';discard.onclick=async()=>{try{competenceState=await evidenceRequest(evidenceUrl('/attempts/'+attempt.id+'/cancel'),{});renderCompetence();}catch(error){discard.textContent=error.message;}};row.appendChild(discard);document.getElementById('active-evidence').appendChild(row);}
  for(const d of s.domains){const row=document.createElement('div');row.className='evidence-domain';row.innerHTML=`<div><strong>${escapeHtml(d.title)}</strong><p>${d.distinct} / 6 concepts · ${Math.round(d.accuracy*100)}% latest accuracy · ${d.passed?'requirement met':d.retention?'retention checked':'delayed recheck required'}</p>${d.wrongSkills.length?`<p>Review: ${skillLinks(d.wrongSkills)}</p>`:''}</div>`;const btn=document.createElement('button');btn.type='button';btn.className='button-quiet';const waiting=d.nextCheckAt&&d.nextCheckAt>s.serverTime;btn.disabled=!!waiting;btn.textContent=waiting?'Recheck '+new Date(d.nextCheckAt).toLocaleDateString('en-GB'):d.passed?'Practise again':'Take 3-question check';btn.onclick=()=>startEvidence({kind:'check',domainId:d.id});row.appendChild(btn);document.getElementById('domain-checks').appendChild(row);}
  for(const l of s.labs){const row=document.createElement('div');row.className='evidence-domain';row.innerHTML=`<div><strong>${escapeHtml(l.title)}</strong><p>${l.passes} / 2 independent variants passed</p></div>`;const btn=document.createElement('button');btn.type='button';btn.className='button-quiet';btn.textContent='Open new variant';btn.onclick=()=>startEvidence({kind:'lab',labId:l.id});row.appendChild(btn);document.getElementById('practical-checks').appendChild(row);}
  for(const p of s.projects)renderProject(p);
}
function renderProject(project){
  const details=document.createElement('details');details.className='evidence-project';details.id='project-'+project.id;details.open=openProjects.has(project.id);details.ontoggle=()=>{if(details.open)openProjects.add(project.id);else openProjects.delete(project.id);};
  const old=project.evidence||{};
  details.innerHTML=`<summary>${escapeHtml(project.title)} · ${project.passed?'review recorded':project.unlocked?'open':'complete the preceding project'}</summary><ul>${project.deliverables.map(t=>`<li>${escapeHtml(t)}</li>`).join('')}</ul><p><strong>Failure / transfer drill:</strong> ${escapeHtml(project.drill)}</p><p>Relevant learning: ${skillLinks(project.skills)}</p>${project.id==='northbank-defense'?'<p><a href="#sources">Use the supplied NorthBank dataset and rulebook</a></p>':''}`;
  if(!project.unlocked){document.getElementById('project-checks').appendChild(details);return;}
  const form=document.createElement('form');form.className='project-review';
  const field=(name,label,type='text')=>{const wrap=document.createElement('label');wrap.textContent=label;const el=document.createElement(type==='textarea'?'textarea':'input');el.name=name;if(type!=='textarea')el.type=type;else el.rows=3;el.value=old[name]||'';el.required=true;wrap.appendChild(el);form.appendChild(wrap);};
  field('artifact','Repository / artifact HTTPS URL','url');field('commit','Full Git commit (40 hex characters)');field('reviewer','Reviewer name');
  const kind=document.createElement('label');kind.textContent='Review type';kind.innerHTML+='<select name="reviewKind"><option value="self">Self-review draft</option><option value="peer">External review recorded</option></select>';kind.querySelector('select').value=old.reviewKind||'self';form.appendChild(kind);
  for(const [name,label]of [['testReport','Test report: commands, cases and outcomes'],['failureDrill','Failure/recovery drill: what failed and how the result was reconciled'],['performanceReport','Performance report: measured runs, plan/cost and conditions'],['reviewNotes','Review and live change: feedback, tradeoffs and required revisions']])field(name,label,'textarea');
  for(const r of competenceCatalog.rubric){const label=document.createElement('label');label.textContent=r.title+' (critical)';const select=document.createElement('select');select.name='score-'+r.id;for(let i=0;i<=4;i++){const option=document.createElement('option');option.value=i;option.textContent=i+' / 4';select.appendChild(option);}select.value=old.scores?.[r.id]??0;label.appendChild(select);form.appendChild(label);}
  const submit=document.createElement('button');submit.type='submit';submit.className='button-primary';submit.textContent='Save review';form.appendChild(submit);const result=document.createElement('p');result.setAttribute('role','status');result.textContent=old.recordedAt?(project.passed?'Rubric requirements met. Review identity is unverified.':project.missing.join(' ')):'';form.appendChild(result);
  form.onsubmit=async event=>{event.preventDefault();submit.disabled=true;const values=Object.fromEntries(new FormData(form));values.scores=Object.fromEntries(competenceCatalog.rubric.map(r=>[r.id,Number(values['score-'+r.id])]));try{competenceState=await evidenceRequest(evidenceUrl('/projects/'+project.id),values);progress.assessmentSignals=competenceState.signals;progress.checkpointFamiliarity=competenceState.familiarSkills||[];refresh();}catch(error){result.textContent=error.message;submit.disabled=false;}};
  details.appendChild(form);document.getElementById('project-checks').appendChild(details);
}
async function startEvidence(body){
  try{assessmentSession=await evidenceRequest(evidenceUrl('/attempts'),body);questionIndex=0;renderSession();const dialog=document.getElementById('competence-session');if(!dialog.open)dialog.showModal();}
  catch(error){competenceError=error.message;let note=document.getElementById('evidence-action-error');if(!note){note=document.createElement('p');note.id='evidence-action-error';note.setAttribute('role','status');document.getElementById('competence-panel').prepend(note);}note.textContent=error.message;}
}
function sessionDraft(){try{return JSON.parse(localStorage.getItem('evidence-draft:'+assessmentSession.id))||{answers:{},assisted:false};}catch{return {answers:{},assisted:false};}}
function saveSessionDraft(value){localStorage.setItem('evidence-draft:'+assessmentSession.id,JSON.stringify(value));}
function downloadEvidence(name,value){const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:'text/plain'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function renderSession(){
  const a=assessmentSession;const body=document.getElementById('session-body');const draft=sessionDraft();document.getElementById('session-error').textContent='';document.getElementById('session-label').textContent=a.kind==='lab'?'Practical output check':'Scored knowledge check';
  if(a.result){body.innerHTML=`<h2>${Math.round(a.result.score)}% · ${a.result.assisted?'assisted practice':a.result.passed?'check passed':'review needed'}</h2><p>${a.result.assisted?'Useful practice, excluded from independent mastery evidence.':'Results are stored separately from your course checkmarks.'}</p><ul class="assessment-feedback">${a.result.feedback.map(f=>`<li>${f.correct?'✓':'○'} ${f.unknown?'Not learned yet. ':''}${escapeHtml(f.explanation||f.message)}${f.skill?`<a href="#skill-${f.skill}" data-review-skill="${f.skill}">${f.unknown?'Learn concept':'Review concept'} →</a>`:''}</li>`).join('')}</ul><button type="button" class="button-primary" id="result-close">Back to checklist</button>`;body.querySelectorAll('[data-review-skill]').forEach(link=>link.onclick=()=>{document.getElementById('competence-session').close();});document.getElementById('result-close').onclick=()=>{document.getElementById('competence-session').close();showView('today');};return;}
  if(a.kind==='quiz'){
    const q=a.questions[questionIndex];body.innerHTML=`<p class="evidence-note">${questionIndex+1} / ${a.questions.length} · expires ${new Date(a.expiresAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p><fieldset class="assessment-question"><legend>${escapeHtml(q.prompt)}</legend>${q.options.map(o=>`<label><input type="radio" name="answer" value="${o.id}" ${draft.answers[q.id]===o.id?'checked':''}><span>${escapeHtml(o.text)}</span></label>`).join('')}</fieldset><div class="assessment-navigation"><button type="button" id="question-prev" class="button-quiet" ${questionIndex===0?'disabled':''}>Previous</button><button type="button" id="question-next" class="button-primary">${questionIndex===a.questions.length-1?'Review & submit':'Next'}</button></div>`;
    body.querySelectorAll('input[name="answer"]').forEach(r=>r.onchange=()=>{const data=sessionDraft();data.answers[q.id]=r.value;saveSessionDraft(data);});
    document.getElementById('question-prev').onclick=()=>{questionIndex--;renderSession();};document.getElementById('question-next').onclick=()=>{if(!sessionDraft().answers[q.id]){document.getElementById('session-error').textContent='Choose an answer or “I don’t know yet” before continuing.';return;}if(questionIndex<a.questions.length-1){questionIndex++;renderSession();}else renderSubmit();};
  }else{
    body.innerHTML=`<h2>${escapeHtml(a.lab.title)}</h2><p>${escapeHtml(a.lab.instructions)}</p><p class="evidence-note">Run your implementation in your own Python, PostgreSQL or PySpark environment. The LMS does not execute uploaded code.</p><div class="checklist-actions"><button type="button" id="input-download">Download input.json</button><button type="button" id="starter-download">Download starter.py</button></div><details><summary>Input preview and output schema</summary><pre class="md-code">${escapeHtml(JSON.stringify({firstCase:a.cases[0],outputRowSchema:a.lab.schema},null,2))}</pre></details><label class="lab-output-label">Paste output JSON<textarea id="lab-output" rows="9" placeholder='{"outputs": [[], ...]}'></textarea></label><button type="button" class="button-primary" id="lab-next">Review & submit</button>`;
    document.getElementById('lab-output').value=draft.output||'';document.getElementById('lab-output').oninput=e=>{const data=sessionDraft();data.output=e.target.value;saveSessionDraft(data);};
    document.getElementById('input-download').onclick=()=>downloadEvidence('input.json',{cases:a.cases});
    const starter=document.getElementById('starter-download');
    if(a.labId==='sql-cohort'){
      starter.textContent='Download starter.sql';
      starter.onclick=()=>downloadEvidence('starter.sql',`-- PostgreSQL input scaffold. Run locally with psql -f starter.sql
-- Replace the final SELECT with your solution producing one JSON object
-- {"outputs": [rows_for_case_1, ...]}. Include [] for empty input cases.
WITH cases AS (
  SELECT ordinality - 1 AS case_index, value
  FROM jsonb_array_elements('${JSON.stringify({cases:a.cases}).replace(/'/g,"''")}'::jsonb -> 'cases') WITH ORDINALITY
), orders AS (
  SELECT c.case_index, r.* FROM cases c
  CROSS JOIN LATERAL jsonb_to_recordset(c.value -> 'orders')
    AS r(order_id integer, customer_id text, date date, status text)
)
-- TODO: implement your cohort query and JSON output.
SELECT * FROM orders;
`);
    }else{
      const spark=a.labId==='spark-latest';starter.textContent=spark?'Download PySpark starter':'Download starter.py';
      starter.onclick=()=>downloadEvidence(spark?'starter_pyspark.py':'starter.py',`# ${a.lab.title}
# ${a.lab.instructions}
# Run: python ${spark?'starter_pyspark.py':'starter.py'} < input.json > output.json
import json
import sys
${spark?`from pyspark.sql import SparkSession, functions as F
from pyspark.sql.window import Window
spark = SparkSession.builder.master('local[2]').appName('LMS practice').getOrCreate()
`:''}
def solve_case(case):
    # Implement the transformation yourself. ${spark?'Use an explicit schema for empty and null-containing input, and a DataFrame window.':''}
    raise NotImplementedError('Implement this transformation')

data = json.load(sys.stdin)
try:
    print(json.dumps({'outputs': [solve_case(case) for case in data['cases']]}))
finally:
    ${spark?'spark.stop()':'pass'}
`);
    }
    document.getElementById('lab-next').onclick=()=>{try{const data=JSON.parse(sessionDraft().output||'');if(!Array.isArray(data.outputs)||data.outputs.length!==a.cases.length)throw new Error();renderSubmit();}catch{document.getElementById('session-error').textContent='Provide JSON with an outputs array containing one array per input case.';}};
  }
}
function renderSubmit(){const body=document.getElementById('session-body');body.innerHTML=`<h2>Record this attempt</h2><p>Only independent attempts count toward the benchmark. Assistance is self-reported.</p><label class="assistance-choice"><input type="checkbox" id="used-assistance"> I used hints, a solution, another person or AI assistance.</label><div class="assessment-navigation"><button type="button" class="button-quiet" id="submit-back">Back</button><button type="button" class="button-primary" id="submit-evidence">Submit for scoring</button></div>`;document.getElementById('submit-back').onclick=renderSession;document.getElementById('submit-evidence').onclick=async event=>{event.target.disabled=true;const data=sessionDraft();const submission={assisted:document.getElementById('used-assistance').checked};if(assessmentSession.kind==='lab')submission.outputs=JSON.parse(data.output).outputs;else submission.answers=data.answers;try{const response=await evidenceRequest(evidenceUrl('/attempts/'+assessmentSession.id),submission);assessmentSession=response.attempt;competenceState=response.status;progress.assessmentSignals=competenceState.signals;progress.checkpointFamiliarity=competenceState.familiarSkills||[];localStorage.removeItem('evidence-draft:'+assessmentSession.id);refresh();renderSession();}catch(error){document.getElementById('session-error').textContent=error.message;event.target.disabled=false;}};}
document.getElementById('session-close').onclick=()=>document.getElementById('competence-session').close();
