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
// Today's checklist: the next checkpoint for the goal plus the learning plan for
// the minutes left (shared with the career estimates in CareerPlan.dayPlan).
function buildCompetenceRoutine(){
  const goal=learningGoalPlan();
  return CareerPlan.dayPlan(catalog,plan.problems,goal.progress,goal.action,todayIso());
}
function openCompetenceAction(action){showView('exercises');requestAnimationFrame(()=>document.getElementById('checkpoints-section')?.scrollIntoView());if(action.kind==='diagnostic')startEvidence({kind:'diagnostic'});else if(action.kind==='check')startEvidence({kind:'check',domainId:action.domainId});else if(action.kind==='lab')startEvidence({kind:'lab',labId:action.labId});else{openProjects.add(action.projectId);renderCompetence();document.getElementById('project-'+action.projectId)?.scrollIntoView();}}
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
  details.innerHTML=`<summary>${escapeHtml(project.title)} · ${project.passed?'review recorded':project.unlocked?'open':'complete the preceding project'}</summary><ul>${project.deliverables.map(t=>`<li>${escapeHtml(t)}</li>`).join('')}</ul><p><strong>Failure / transfer drill:</strong> ${escapeHtml(project.drill)}</p><p>Relevant learning: ${skillLinks(project.skills)}</p>${project.id==='northbank-defense'?'<p><a href="#source-northbank-stage1">Use the supplied NorthBank dataset and rulebook</a></p>':''}`;
  const kit=document.createElement('p');kit.className='kit-row';kit.appendChild(localKitLink('project-'+project.id,'Download the brief and templates','button-secondary',project.title));details.querySelector('summary').after(kit);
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
// Practical checks run in the browser: Python in Pyodide, SQL in PGlite (online-runtime.js).
const labRuntime={python:null,sql:null,spark:null};
function labPythonStarter(a){return `# ${a.lab.title}
# ${a.lab.instructions}
# Runs in Python inside your browser: stdin holds the input JSON, print {"outputs": [...]}.
import json
import sys

def solve_case(case):
    # Implement the transformation yourself.
    raise NotImplementedError('Implement this transformation')

data = json.load(sys.stdin)
print(json.dumps({'outputs': [solve_case(case) for case in data['cases']]}))
`;}
function labSparkStarter(a){return `# ${a.lab.title}
# ${a.lab.instructions}
# PySpark DataFrame API in your browser (SQLFrame on DuckDB): stdin holds the input JSON, print {"outputs": [...]}.
import json
import sys
from pyspark.sql import SparkSession, functions as F, Window as W
from pyspark.sql.types import StructType, StructField, StringType, LongType, BooleanType

spark = SparkSession.builder.getOrCreate()
SCHEMA = StructType([
    StructField("entity_id", StringType()), StructField("version", LongType()),
    StructField("ingestion_seq", LongType()), StructField("event_id", StringType()),
    StructField("deleted", BooleanType()), StructField("value", LongType()),
])

def solve_case(case):
    events = spark.createDataFrame(case["events"], SCHEMA)  # an explicit schema also works for empty input
    # For each entity_id keep the event with the largest version, then ingestion_seq, then event_id.
    # Drop entities whose winning event is deleted. Keep null values. Sort by entity_id.
    # Return the rows as dicts: [row.asDict() for row in result.collect()]
    raise NotImplementedError("Implement this with a DataFrame window")

data = json.load(sys.stdin)
print(json.dumps({"outputs": [solve_case(case) for case in data["cases"]]}))
`;}
function labSqlStarter(a){return `-- ${a.lab.title}
-- Runs in PostgreSQL inside your browser. Before your query runs, the input is loaded into
-- lab_cases(case_index int, value jsonb). End with a SELECT that returns one JSON value:
-- {"outputs": [rows_for_case_1, ...]}, with [] for a case without rows.
WITH orders AS (
  SELECT c.case_index, r.*
  FROM lab_cases c
  CROSS JOIN LATERAL jsonb_to_recordset(c.value -> 'orders')
    AS r(order_id integer, customer_id text, date date, status text)
), answer AS (
  -- TODO: one row per case_index and date with new_customers and returning_customers.
  SELECT case_index, date, 0 AS new_customers, 0 AS returning_customers FROM orders WHERE false
)
SELECT jsonb_build_object('outputs', jsonb_agg(coalesce(a.rows, '[]'::jsonb) ORDER BY c.case_index)) AS output
FROM lab_cases c
LEFT JOIN (
  SELECT case_index, jsonb_agg(jsonb_build_object('date', date, 'new_customers', new_customers,
    'returning_customers', returning_customers) ORDER BY date) AS rows
  FROM answer GROUP BY case_index
) a ON a.case_index = c.case_index;
`;}
// spark: the same Python runtime with the PySpark API (SQLFrame on DuckDB) switched on first.
async function runLabPython(a,code,show,spark=false){
  const runtime=spark?(labRuntime.spark||=OnlineRuntime.python()):(labRuntime.python||=OnlineRuntime.python());
  if(spark)await runtime.call('spark');
  let stdout='';
  const result=await runtime.call('run',{code,stdin:JSON.stringify({cases:a.cases})},event=>{if(event.stream==='stdout')stdout+=event.text;else if(event.stream==='stderr')show(event.text,true);});
  const lines=stdout.trim().split('\n');
  if(lines.length>1)show(lines.slice(0,-1).join('\n')+'\n');
  return result.ok?lines[lines.length-1]:null;
}
async function runLabSql(a,code){
  labRuntime.sql||=OnlineRuntime.sql();
  await labRuntime.sql.call('open',{datasets:['scratch']});
  const input=JSON.stringify(a.cases).split('$lab$').join('');
  const load=await labRuntime.sql.call('query',{sql:'DROP TABLE IF EXISTS lab_cases; CREATE TABLE lab_cases AS SELECT (ordinality - 1)::int AS case_index, value FROM jsonb_array_elements($lab$'+input+'$lab$::jsonb) WITH ORDINALITY;'});
  if(load.error)throw new Error(load.error.message);
  const run=await labRuntime.sql.call('query',{sql:code});
  if(run.error){const before=code.slice(0,Math.max(0,(run.error.position||1)-1));throw new Error(`ERROR: ${run.error.message}${run.error.position?` (line ${before.split('\n').length})`:''}`);}
  const last=[...run.results].reverse().find(r=>r.fields.length);
  if(!last||last.rowCount!==1||last.fields.length!==1)throw new Error(`Your last SELECT returned ${last?`${last.rowCount} rows × ${last.fields.length} columns`:'nothing'}; it must return one JSON value.`);
  return last.rows[0][0];
}
function renderSession(){
  const a=assessmentSession;const body=document.getElementById('session-body');const draft=sessionDraft();document.getElementById('session-error').textContent='';document.getElementById('session-label').textContent=a.kind==='lab'?'Practical output check':'Scored knowledge check';
  if(a.result){body.innerHTML=`<h2>${Math.round(a.result.score)}% · ${a.result.assisted?'assisted practice':a.result.passed?'check passed':'review needed'}</h2><p>${a.result.assisted?'Useful practice, excluded from independent mastery evidence.':'Results are stored separately from your course checkmarks.'}</p><ul class="assessment-feedback">${a.result.feedback.map(f=>`<li>${f.correct?'✓':'○'} ${f.unknown?'Not learned yet. ':''}${escapeHtml(f.explanation||f.message)}${f.skill?`<a href="#skill-${f.skill}" data-review-skill="${f.skill}">${f.unknown?'Learn concept':'Review concept'} →</a>`:''}</li>`).join('')}</ul><button type="button" class="button-primary" id="result-close">Back to checklist</button>`;body.querySelectorAll('[data-review-skill]').forEach(link=>link.onclick=()=>{document.getElementById('competence-session').close();});document.getElementById('result-close').onclick=()=>{document.getElementById('competence-session').close();showView('today');};return;}
  if(a.kind==='quiz'){
    const q=a.questions[questionIndex];body.innerHTML=`<p class="evidence-note">${questionIndex+1} / ${a.questions.length} · expires ${new Date(a.expiresAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</p><fieldset class="assessment-question"><legend>${escapeHtml(q.prompt)}</legend>${q.options.map(o=>`<label><input type="radio" name="answer" value="${o.id}" ${draft.answers[q.id]===o.id?'checked':''}><span>${escapeHtml(o.text)}</span></label>`).join('')}</fieldset><div class="assessment-navigation"><button type="button" id="question-prev" class="button-quiet" ${questionIndex===0?'disabled':''}>Previous</button><button type="button" id="question-next" class="button-primary">${questionIndex===a.questions.length-1?'Review & submit':'Next'}</button></div>`;
    body.querySelectorAll('input[name="answer"]').forEach(r=>r.onchange=()=>{const data=sessionDraft();data.answers[q.id]=r.value;saveSessionDraft(data);});
    document.getElementById('question-prev').onclick=()=>{questionIndex--;renderSession();};document.getElementById('question-next').onclick=()=>{if(!sessionDraft().answers[q.id]){document.getElementById('session-error').textContent='Choose an answer or “I don’t know yet” before continuing.';return;}if(questionIndex<a.questions.length-1){questionIndex++;renderSession();}else renderSubmit();};
  }else{
    const spark=a.labId==='spark-latest',sql=a.labId==='sql-cohort';
    const where=`Write your solution below and press Run: it runs on all ${a.cases.length} input cases in ${sql?'PostgreSQL':spark?'PySpark (the PySpark DataFrame API on SQLFrame and DuckDB)':'Python'} inside your browser, and its output fills the answer box. The LMS checks only the output.${spark?' To run it on real Spark instead, copy the input into the Colab notebook and paste its printed JSON below.':''}`;
    body.innerHTML=`<h2>${escapeHtml(a.lab.title)}</h2><p>${escapeHtml(a.lab.instructions)}</p><p class="evidence-note">${where}</p><div class="lab-runner"><textarea id="lab-code" class="ws-editor" spellcheck="false" aria-label="${sql?'SQL':spark?'PySpark':'Python'} solution"></textarea><div class="checklist-actions"><button type="button" id="lab-run">Run on all cases ▶</button><button type="button" id="lab-stop">Stop</button></div><pre id="lab-console" class="ws-console" hidden></pre></div>${spark?`<details class="lab-colab"><summary>Run on real Spark in Google Colab instead</summary><div class="checklist-actions"><button type="button" id="lab-copy-input">Copy input JSON</button><a href="${escapeHtml(OnlineRuntime.colabUrl('/spark-lab/notebooks/lms_cdc_lab.ipynb'))}" target="_blank" rel="noopener">Open the Colab notebook ↗</a></div></details>`:''}<details><summary>Input preview and output schema</summary><pre class="md-code">${escapeHtml(JSON.stringify({firstCase:a.cases[0],outputRowSchema:a.lab.schema},null,2))}</pre></details><label class="lab-output-label">Output JSON (filled by Run, or paste)<textarea id="lab-output" rows="6" placeholder='{"outputs": [[], ...]}'></textarea></label><button type="button" class="button-primary" id="lab-next">Review & submit</button>`;
    const output=document.getElementById('lab-output');
    const setOutput=value=>{output.value=value;const data=sessionDraft();data.output=value;saveSessionDraft(data);};
    output.value=draft.output||'';output.oninput=e=>setOutput(e.target.value);
    if(spark)document.getElementById('lab-copy-input').onclick=async event=>{try{await navigator.clipboard.writeText(JSON.stringify({cases:a.cases}));event.target.textContent='Copied ✓';}catch{downloadEvidence('input.json',{cases:a.cases});}};
    {
      const code=document.getElementById('lab-code'),consoleBox=document.getElementById('lab-console'),runButton=document.getElementById('lab-run');
      code.value=draft.code||(sql?labSqlStarter(a):spark?labSparkStarter(a):labPythonStarter(a));
      code.oninput=()=>{const data=sessionDraft();data.code=code.value;saveSessionDraft(data);};
      CodeKeys.enhance(code,{language:sql?'sql':'python',onRun:()=>runButton.click(),words:sql?['lab_cases','case_index','value']:spark?['events','entity_id','version','ingestion_seq','event_id','deleted','value','partitionBy','orderBy','row_number','withColumn','collect','asDict']:['cases']});
      const show=(text,error)=>{consoleBox.hidden=false;const span=document.createElement('span');span.className=error?'ws-stderr':'';span.textContent=text;consoleBox.appendChild(span);};
      document.getElementById('lab-stop').onclick=()=>{(sql?labRuntime.sql:spark?labRuntime.spark:labRuntime.python)?.stop();runButton.disabled=false;};
      runButton.onclick=async()=>{
        runButton.disabled=true;consoleBox.textContent='';show(sql?'Running in PostgreSQL…\n':spark?'Running PySpark on SQLFrame (first run loads it: about 20 MB)…\n':'Running in Python…\n');
        try{
          const text=sql?await runLabSql(a,code.value):await runLabPython(a,code.value,show,spark);
          const found=text&&JSON.parse(text);
          if(!found||!Array.isArray(found.outputs))throw new Error(sql?'End with a SELECT that returns one JSON value like {"outputs": [...]}.':'Print one line of JSON like {"outputs": [...]} as the last output.');
          setOutput(JSON.stringify(found));show(`✓ ${found.outputs.length} case outputs copied into the answer box. Review them, then submit.\n`);
        }catch(error){if(!error.stopped)show((error.message||String(error))+'\n',true);}
        finally{runButton.disabled=false;}
      };
    }
    document.getElementById('lab-next').onclick=()=>{try{const data=JSON.parse(sessionDraft().output||'');if(!Array.isArray(data.outputs)||data.outputs.length!==a.cases.length)throw new Error();renderSubmit();}catch{document.getElementById('session-error').textContent='Provide JSON with an outputs array containing one array per input case.';}};
  }
}
function renderSubmit(){const body=document.getElementById('session-body');body.innerHTML=`<h2>Record this attempt</h2><p>Only independent attempts count toward the benchmark. Assistance is self-reported.</p><label class="assistance-choice"><input type="checkbox" id="used-assistance"> I used hints, a solution, another person or AI assistance.</label><div class="assessment-navigation"><button type="button" class="button-quiet" id="submit-back">Back</button><button type="button" class="button-primary" id="submit-evidence">Submit for scoring</button></div>`;document.getElementById('submit-back').onclick=renderSession;document.getElementById('submit-evidence').onclick=async event=>{event.target.disabled=true;const data=sessionDraft();const submission={assisted:document.getElementById('used-assistance').checked};if(assessmentSession.kind==='lab')submission.outputs=JSON.parse(data.output).outputs;else submission.answers=data.answers;try{const response=await evidenceRequest(evidenceUrl('/attempts/'+assessmentSession.id),submission);assessmentSession=response.attempt;competenceState=response.status;progress.assessmentSignals=competenceState.signals;progress.checkpointFamiliarity=competenceState.familiarSkills||[];localStorage.removeItem('evidence-draft:'+assessmentSession.id);refresh();renderSession();}catch(error){document.getElementById('session-error').textContent=error.message;event.target.disabled=false;}};}
document.getElementById('session-close').onclick=()=>document.getElementById('competence-session').close();
