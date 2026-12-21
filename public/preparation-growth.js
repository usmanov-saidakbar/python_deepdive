let catalog = { skills: [], problems: [], topicSkills: {}, levels: {} };
let interviewSets = [];
const openSources = new Set();
const LEVEL_NAMES = ['Not learned', 'Understood', 'Applied at work / in a lab', 'Can explain and defend'];
const LEVEL_LABELS = ['Not learned', 'Understood', 'Applied', 'Can explain'];

function skillById(id) { return catalog.skills.find(s => s.id === id); }
function practiceStage(p) { return p.careerStage || Math.max(1, ...(p.skills || []).map(id => skillById(id)?.level || 1)); }
function focusSkill(id) {
  if (!skillById(id)) return;
  showView('exercises');
  location.hash='skill-'+id;
}
document.addEventListener('click', event => {
  const a = event.target.closest('a[href^="#skill-"]');
  if (a) { event.preventDefault(); focusSkill(a.getAttribute('href').slice(7)); }
  const source = event.target.closest('a[href^="#source-"]');
  if (source) {
    const id = source.getAttribute('href').slice(8);
    const el = document.getElementById('source-' + id);
    if (el) { el.open = true; openSources.add(id); }
    if (currentView !== 'exercises') { event.preventDefault(); showView('exercises'); location.hash = 'source-' + id; }
  }
});
function skillLinks(ids) {
  return (ids || []).map(id => {
    const skill = skillById(id);
    return skill ? `<a href="#skill-${id}">${escapeHtml(skill.title)}</a>` : '';
  }).filter(Boolean).join(' → ');
}
function downloads(links) {
  return (links || []).map(link => {
    const online = OnlineRuntime.resourceUrl(link.url);
    const title = online ? link.title.replace(/\.ipynb$/, '') + ' (online)' : link.title;
    return `<a href="${escapeHtml(online || link.url)}" target="_blank" rel="noopener">${escapeHtml(title)}</a>`;
  }).join(' · ');
}
// "Solve online" for questions and labs that used to need local files, data or tools.
function onlineLink(p) {
  const online = OnlineRuntime.practice(p, skillById(p.topic)?.area);
  return online ? `<a class="prep-online" href="${escapeHtml(online.url)}" target="_blank" rel="noopener">${escapeHtml(online.label)}${online.external ? '' : ' ↗'}</a>` : '';
}
function appendPreparationContext(main, p) {
  const context = document.createElement('div');
  context.className = 'prep-context';
  const missing = (p.skills || []).filter(id => PrepEngine.competency(progress, id) < 1);
  context.innerHTML = `<div class="prep-prereq">${missing.length ? '<strong>Learn first:</strong> ' : 'Prerequisites learned: '}${skillLinks(missing.length ? missing : p.skills)}</div>${onlineLink(p)}`
    + (p.note ? `<p class="prep-source">${p.companies?.length ? `<strong>Asked at ${escapeHtml(p.companies.join(', '))}.</strong> ` : ''}${escapeHtml(p.note)}</p>` : '');
  if (p.classification) {
    context.insertAdjacentHTML('beforeend', `<details class="prep-classification"><summary>Why ${escapeHtml(p.difficulty)} · ${practiceStage(p) === 1 ? 'foundation' : practiceStage(p) === 2 ? 'independent delivery' : 'advanced reasoning'}?</summary><p>${escapeHtml(p.classification.reason)}</p><p class="muted">Assessed from the task content, independently of its original hiring label. Exercise difficulty and career stage are separate.</p></details>`);
  }
  if (p.body) {
    const details = document.createElement('details');
    details.className = 'prep-question';
    details.innerHTML = `<summary>${p.sourceId ? 'Read the question' : 'Read the work exercise'}</summary>
      <div class="md">${InterviewMarkdown.render(p.body)}</div>
      ${p.sourceId ? `<p><a href="#source-${p.sourceId}">Dataset, source and shared rules</a></p>` : ''}
      ${p.image ? `<details><summary>Expected output</summary><img class="prep-output" src="${escapeHtml(p.image)}" alt="Expected output for ${escapeHtml(p.title)}" loading="lazy"></details>` : ''}
      ${p.solution ? `<details><summary>Reveal supplied solution</summary><pre class="md-code"><code>${escapeHtml(p.solution)}</code></pre></details>` : ''}
      ${p.downloads ? `<p class="prep-downloads">${downloads(p.downloads)}</p>` : ''}`;
    context.appendChild(details);
  }
  main.appendChild(context);
}
function makeSelect(id, label, options, value, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'prep-field'; wrap.htmlFor = id;
  const caption = document.createElement('span'); caption.textContent = label;
  const select = document.createElement('select'); select.id = id;
  for (const [v, text] of options) {
    const option = document.createElement('option'); option.value = v; option.textContent = text; select.appendChild(option);
  }
  select.value = String(value);
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(caption, select); return wrap;
}
// Settings: the only planning choice is how many days a week you study. Each
// study day is fixed: one big topic or two small ones, then four problems.
function renderGrowth() {
  const el = document.getElementById('growth');
  el.innerHTML = `<h2>Study schedule</h2><p>Every study day has the same shape: <strong>one big topic</strong> (an hour or more) <strong>or two small ones</strong>, then <strong>four problems</strong>. Due re-solves take at most two of the four. Until they are finished, each study day also has one step of the data engineering track, in this order: a day of the <strong>Spark course</strong> (1 to 4 hours), then <strong>four Zillacode problems</strong> (easiest first), then a day of the <strong>Databricks roadmap</strong> (4 to 7 hours). Your days per week set the estimated dates on Today.</p>`;
  const controls = document.createElement('div'); controls.className = 'prep-controls';
  controls.append(makeSelect('prep-days', 'Study days per week', [2,3,4,5,6,7].map(n=>[n,n+' days']), progress.profile.daysPerWeek||5, v=>{ progress.profile.daysPerWeek=Number(v); persistProgress(); refresh(); }));
  el.appendChild(controls);
}
function renderDailyPlan() { renderRoutineDashboard(); }
function renderSources() {
  const el=document.getElementById('sources'); el.innerHTML='<p class="activity-note">Shared datasets, rules and original files. Everything runs online: SQL in PostgreSQL inside your browser, Python and notebooks in Python inside your browser, PySpark notebooks on the PySpark API inside your browser (Google Colab for real Spark). Open a set to read its questions and rate each attempt, or download it as a ZIP (questions, data and starter files, no solutions) to solve on your computer.</p>';
  for(const set of interviewSets) {
    const details=document.createElement('details'); details.className='prep-source'; details.id='source-'+set.id; details.open=openSources.has(set.id);
    details.addEventListener('toggle',()=>{if(details.open) openSources.add(set.id);else openSources.delete(set.id);});
    details.innerHTML=`<summary>${escapeHtml(set.title)} <span class="muted">${set.questions.filter(q=>stateOf(`real:${set.id}:${q.id}`).started).length} / ${set.questions.length} tried</span></summary><p>${escapeHtml(set.intro)}</p><p>${escapeHtml(set.data)}</p>${OnlineRuntime.setUrl(set) ? `<p><a class="button-primary" href="${escapeHtml(OnlineRuntime.setUrl(set))}" target="_blank" rel="noopener">Open the problem set ↗</a></p>` : ''}<p class="prep-downloads">${downloads(set.downloads)}${set.dataUrl ? downloads([{title:'Original repository folder',url:set.dataUrl}]) : ''}</p>${(set.reference||[]).map(r=>`<details class="prep-reference"><summary>${escapeHtml(r.title)}</summary><div class="md">${InterviewMarkdown.render(r.body)}</div></details>`).join('')}`;
    details.querySelector('.prep-downloads')?.prepend(localKitLink('set-'+set.id,'Download to solve locally','button-secondary',set.title));
    const list=document.createElement('ul'); list.className='list source-questions';
    for(const q of set.questions){const p=byId.get(`real:${set.id}:${q.id}`);if(p)list.appendChild(renderProblem(p));}
    details.appendChild(list); el.appendChild(details);
  }
}
