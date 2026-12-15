'use strict';
// Problem-set player (/workspace.html?set=<id>&task=<id>), like a LeetCode problem page. "Start here"
// shows the set's own documents (README, DATASET.md, TASKS.md); then each task, one at a time,
// with its description on the left and an editor, Run and Run checks on the right. Everything runs
// in this page: Python in Pyodide (python-worker.js), SQL in PGlite (sql-worker.js).
// Loaded before workspace.js and uses its helpers (el, escapeHtml, codeEditor, sqlSession, …).

const PG_TYPES = { 16: 'boolean', 20: 'bigint', 21: 'smallint', 23: 'integer', 25: 'text', 700: 'real', 701: 'double precision', 1042: 'char', 1043: 'varchar', 1082: 'date', 1114: 'timestamp', 1184: 'timestamptz', 1700: 'numeric', 1007: 'integer[]', 1009: 'text[]', 1016: 'bigint[]' };
const PG_NUMERIC = new Set([20, 21, 23, 700, 701, 1700]);
const SQL_SETS = {
  'northbank-stage1': { datasets: ['northbank'], setup: 'SET ROLE intern; SET search_path = work, nb, public;', schemas: ['nb', 'work'] },
  'telegram-sql': { datasets: ['telegram'], setup: 'SET search_path = interview_sql, public;', schemas: ['interview_sql'] },
  'telegram-banking-bi': { datasets: ['telegram'], setup: 'SET search_path = interview_bi, public;', schemas: ['interview_bi'] },
};

const ps = { set: null, session: null, today: undefined, stepper: null, view: null };

// ------------------------------------------------------------------ state
function psStatuses() { try { return JSON.parse(saved('ps-status:' + ps.set.id, '{}')); } catch { return {}; } }
function psMark(taskId, value) {
  const all = psStatuses();
  if (value) all[taskId] = value; else delete all[taskId];
  save('ps-status:' + ps.set.id, JSON.stringify(all));
  renderStepper();
}
function fileKey(name) { return ps.set.storage + name; }
function fileText(file) { return saved(fileKey(file.name), file.starter); }
function taskKey(task) { return ps.set.storage + task.code; }
function localDay() { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; }

// ShipFast tasks are deadline tasks on Today: read and tick them in the signed-in user's progress.
async function loadToday() {
  if (!ps.set.deadline) return null;
  try {
    const me = await fetch('/api/auth/me');
    if (!me.ok) return null;
    const { email } = await me.json();
    const r = await fetch('/api/leetcode-progress/' + encodeURIComponent(email));
    return { email, checked: r.ok ? (await r.json()).checked || {} : {} };
  } catch { return null; }
}
const deadlineKey = task => `deadline:${ps.set.deadline.project}:${task.id}`;
async function tickToday(task) {
  const key = deadlineKey(task), value = { done: true, on: localDay() };
  const r = await fetch('/api/leetcode-progress/' + encodeURIComponent(ps.today.email), {
    method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-LMS-Request': '1', 'X-LMS-Patch': '1' },
    body: JSON.stringify({ changes: [{ path: ['checked', key], value }] }),
  });
  if (!r.ok) throw new Error('Could not save to Today. Reload the page and try again.');
  ps.today.checked[key] = value;
}

// ------------------------------------------------------------------ page
async function problemSetPage(setId, taskId) {
  ps.set = await getJson('/api/problem-sets/' + encodeURIComponent(setId));
  setHeading(ps.set.title, `${ps.set.source} · ${ps.set.summary}`);
  document.querySelector('.online-workspace')?.classList.add('ps-page');
  ps.stepper = el('nav', { class: 'ps-steps', 'aria-label': 'Steps' });
  ps.view = el('div', { class: 'ps-view' });
  root.append(ps.stepper, ps.view);
  ps.today = await loadToday();
  window.addEventListener('popstate', () => showStep(new URLSearchParams(location.search).get('task') || 'start', false));
  showStep(taskId || 'start', false);
}

function stepUrl(id) { return `?set=${encodeURIComponent(ps.set.id)}${id === 'start' ? '' : '&task=' + encodeURIComponent(id)}`; }
function stepLink(id, label, cls = '') {
  const a = el('a', { href: stepUrl(id), class: cls }, label);
  a.addEventListener('click', event => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); showStep(id, true); });
  return a;
}

function taskState(task) {
  if (ps.set.deadline && ps.today?.checked[deadlineKey(task)]) return 'done';
  return psStatuses()[task.id] || '';
}
const STATE_LABEL = { done: 'done on Today', pass: 'checks pass', solved: 'solved', fail: 'tried' };

function renderStepper() {
  const current = new URLSearchParams(location.search).get('task') || 'start';
  const list = el('ol');
  const item = (id, html, state, title) => {
    const li = el('li');
    const a = stepLink(id, html, `ps-step${id === current ? ' active' : ''}${state ? ' is-' + state : ''}`);
    if (id === current) a.setAttribute('aria-current', 'step');
    if (title) a.title = title;
    li.appendChild(a);
    list.appendChild(li);
  };
  item('start', '<span class="ps-dot" aria-hidden="true">i</span>Start here', '', 'README, the dataset and all tasks');
  for (const t of ps.set.tasks) {
    const state = taskState(t);
    item(t.id, `<span class="ps-dot" aria-hidden="true">${state === 'pass' || state === 'solved' || state === 'done' ? '✓' : ''}</span>${escapeHtml(t.code)}<span class="visually-hidden">${state ? ' (' + STATE_LABEL[state] + ')' : ''}</span>`, state, t.title);
  }
  ps.stepper.innerHTML = '';
  ps.stepper.appendChild(list);
  list.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

function showStep(id, push) {
  const task = ps.set.tasks.find(t => t.id === id);
  if (!task) id = 'start';
  if (push) history.pushState(null, '', stepUrl(id));
  else history.replaceState(null, '', stepUrl(id));
  renderStepper();
  ps.view.innerHTML = '';
  if (task) renderTask(task); else renderStart();
  window.scrollTo({ top: 0 });
}

// ------------------------------------------------------------------ documents
function partsHtml(parts) {
  return parts.map(p => `<section class="ps-part"><span class="ps-source">${escapeHtml(p.source)}</span><h3>${InterviewMarkdown.inline(p.title)}</h3>${typeof p.code === 'string' ? `<pre class="md-code"><code>${escapeHtml(p.code)}</code></pre>` : `<div class="md">${markdown(p.markdown)}</div>`}</section>`).join('');
}

// Tabs over documents; `first` adds a tab before them (the task itself).
function docTabs(first) {
  const tabs = [...(first ? [first] : []), ...ps.set.docs.map(d => ({ id: d.id, title: d.title, html: () => `<div class="md ps-doc">${markdown(d.markdown)}</div>` }))];
  const box = el('div', { class: 'ps-doc-tabs' });
  const bar = el('div', { class: 'ps-tabbar', role: 'tablist', 'aria-label': 'Documents' });
  const body = el('div', { class: 'ps-tabbody', role: 'tabpanel', tabindex: '0' });
  const open = id => {
    const tab = tabs.find(t => t.id === id) || tabs[0];
    bar.querySelectorAll('button').forEach(b => { const on = b.dataset.id === tab.id; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
    body.innerHTML = '';
    const content = tab.html();
    if (typeof content === 'string') body.innerHTML = content; else body.appendChild(content);
    body.scrollTop = 0;
  };
  for (const t of tabs) {
    const b = el('button', { type: 'button', role: 'tab', class: 'ps-tab', 'data-id': t.id }, escapeHtml(t.title));
    b.addEventListener('click', () => open(t.id));
    bar.appendChild(b);
  }
  box.append(bar, body);
  open(tabs[0].id);
  return box;
}

function renderStart() {
  const set = ps.set, statuses = set.tasks.map(taskState);
  const solvedCount = statuses.filter(s => s === 'pass' || s === 'solved' || s === 'done').length;
  const next = set.tasks.find((t, i) => !['pass', 'solved', 'done'].includes(statuses[i])) || set.tasks[0];
  const grid = el('div', { class: 'ps-start' });
  const docs = el('section', { class: 'ws-card ps-docs' });
  docs.appendChild(el('h2', {}, 'Read this first'));
  docs.appendChild(docTabs());
  const side = el('aside', { class: 'ps-side' });
  const how = el('section', { class: 'ws-card' }, `<h2>How it works here</h2><div class="md">${InterviewMarkdown.render(set.howItRuns)}</div>`);
  const actions = el('p', { class: 'ps-actions' });
  actions.appendChild(stepLink(next.id, `${solvedCount ? 'Continue with' : 'Start with'} ${escapeHtml(next.code)} →`, 'button-primary'));
  how.appendChild(actions);
  const download = set.kit ? { href: set.kit.zip, label: `Starter kit (ZIP · ${(set.kit.bytes / 1e6).toFixed(1)} MB)` } : { href: `/downloads/kits/set-${set.id}.zip`, label: 'Task files (ZIP)' };
  how.appendChild(el('p', { class: 'ws-hint' }, `Prefer your own editor? <a href="${escapeHtml(download.href)}" download>${escapeHtml(download.label)}</a>, no solutions inside.`));
  const tasks = el('section', { class: 'ws-card ps-task-list' }, `<h2>Tasks <span class="ws-hint">${solvedCount} / ${set.tasks.length} ${set.deadline ? 'passing or done' : 'solved'}</span></h2>`);
  const ol = el('ol');
  set.tasks.forEach((t, i) => {
    const li = el('li', { class: statuses[i] ? 'is-' + statuses[i] : '' });
    li.appendChild(stepLink(t.id, `<strong>${escapeHtml(t.code)}</strong> ${escapeHtml(t.title)}${t.points ? ` <span class="ws-hint">${t.points} pts</span>` : ''}`));
    if (statuses[i]) li.appendChild(el('span', { class: 'ps-state' }, escapeHtml(STATE_LABEL[statuses[i]])));
    ol.appendChild(li);
  });
  tasks.appendChild(ol);
  side.append(how, tasks);
  grid.append(docs, side);
  ps.view.appendChild(grid);
}

// ------------------------------------------------------------------ one task
function renderTask(task) {
  const set = ps.set, index = set.tasks.indexOf(task);
  const left = el('section', { class: 'ws-card ps-left' });
  const head = el('header', { class: 'ps-task-head' }, `<span class="ps-code">${escapeHtml(task.code)}</span><h2>${escapeHtml(task.title)}</h2><p class="ws-hint">${[task.points ? task.points + ' points' : '', task.file ? `<code>${escapeHtml(task.file)}</code>` : '', task.files ? task.files.map(f => `<code>${escapeHtml(f.name)}.sql</code>`).join(' ') : ''].filter(Boolean).join(' · ')}</p>`);
  left.appendChild(head);
  left.appendChild(docTabs({ id: 'task', title: 'Task', html: () => taskDescription(task) }));
  const right = el('section', { class: 'ps-right' });
  const split = el('div', { class: 'ps-split' });
  split.append(left, right);
  ps.view.appendChild(split);
  if (set.kind === 'python-kit') kitEditor(task, right);
  else if (set.kind === 'sql-files') northbankEditor(task, right);
  else if (set.kind === 'sql') sqlTaskEditor(task, right);
  else pythonTaskEditor(task, right);
  const pager = el('nav', { class: 'ps-pager', 'aria-label': 'Previous and next task' });
  pager.appendChild(index > 0 ? stepLink(set.tasks[index - 1].id, `← ${escapeHtml(set.tasks[index - 1].code)}`, 'button-quiet') : stepLink('start', '← Start here', 'button-quiet'));
  if (index < set.tasks.length - 1) pager.appendChild(stepLink(set.tasks[index + 1].id, `${escapeHtml(set.tasks[index + 1].code)} →`, 'button-secondary'));
  ps.view.appendChild(pager);
}

function taskDescription(task) {
  const box = el('div', { class: 'ps-task-text' });
  if (task.local) box.appendChild(el('p', { class: 'ps-note' }, InterviewMarkdown.inline(task.local)));
  if (task.parts) box.insertAdjacentHTML('beforeend', partsHtml(task.parts));
  if (task.body) box.insertAdjacentHTML('beforeend', `<div class="md">${markdown(task.body)}</div>`);
  if (task.files) for (const f of task.files.filter(f => f.expected)) {
    box.insertAdjacentHTML('beforeend', `<section class="ps-part"><span class="ps-source">TASKS.md</span><h3>${escapeHtml(f.name)}.sql: expected output${f.expected.order.length ? `, ordered by ${escapeHtml(f.expected.order.map(o => o.column + (o.desc ? ' DESC' : '')).join(', '))}` : ''}</h3><div class="ws-table"><table><thead><tr><th>column</th><th>type</th></tr></thead><tbody>${f.expected.columns.map(c => `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.type)}</td></tr>`).join('')}</tbody></table></div></section>`);
  }
  if (task.image) box.insertAdjacentHTML('beforeend', `<details class="ps-more"><summary>Expected output</summary><img class="prep-output" src="${escapeHtml(task.image)}" alt="Expected output for ${escapeHtml(task.code)}" loading="lazy"></details>`);
  if (task.solution) box.insertAdjacentHTML('beforeend', `<details class="ps-more"><summary>Reveal the supplied solution</summary><pre class="md-code"><code>${escapeHtml(task.solution)}</code></pre></details>`);
  return box;
}

// ------------------------------------------------------------------ shared editor parts
// The task's main editor (the console and the input box are editors too).
function mainEditor(options) { const area = codeEditor(options); area.classList.add('ps-code'); return area; }
function fileTabs(files, active, onPick, label) {
  const bar = el('div', { class: 'ws-tabs ps-files', role: 'tablist', 'aria-label': label });
  for (const f of files) {
    const b = el('button', { type: 'button', role: 'tab', class: 'tab' + (f.name === active ? ' active' : ''), 'aria-selected': String(f.name === active), 'data-file': f.name }, escapeHtml(f.label || f.name));
    b.addEventListener('click', () => {
      bar.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
      onPick(f);
    });
    bar.appendChild(b);
  }
  return bar;
}

function resultsList(results, title = 'Checks') {
  const passed = results.filter(r => r.ok === true).length, failed = results.filter(r => r.ok === false).length;
  const box = el('div', { class: 'ps-results' });
  box.appendChild(el('p', { class: failed ? 'ps-verdict bad' : 'ps-verdict good' }, failed ? `${title}: ${passed} of ${passed + failed} pass` : `${title}: all ${passed} pass`));
  const ul = el('ul');
  for (const r of results) {
    const li = el('li', { class: r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'info' });
    li.innerHTML = `<div class="ps-check-head"><span class="ps-mark" aria-hidden="true">${r.ok === true ? '✓' : r.ok === false ? '✗' : 'i'}</span><strong>${escapeHtml(r.name)}</strong>${r.ms !== undefined ? `<span class="ws-hint">${r.ms >= 1000 ? (r.ms / 1000).toFixed(1) + ' s' : r.ms + ' ms'}</span>` : ''}<span class="visually-hidden">${r.ok === true ? 'passed' : r.ok === false ? 'failed' : ''}</span></div>${r.message ? `<pre class="ps-check-msg">${escapeHtml(r.message)}</pre>` : ''}`;
    ul.appendChild(li);
  }
  box.appendChild(ul);
  return box;
}

function solvedToggle(task) {
  const on = () => psStatuses()[task.id] === 'solved';
  const b = el('button', { type: 'button', class: 'button-quiet', 'aria-pressed': String(on()) }, on() ? 'Solved ✓' : 'Mark solved');
  b.addEventListener('click', () => { psMark(task.id, on() ? '' : 'solved'); b.textContent = on() ? 'Solved ✓' : 'Mark solved'; b.setAttribute('aria-pressed', String(on())); });
  return b;
}

// ------------------------------------------------------------------ ShipFast: a Python kit with checks
function kitSession() {
  const set = ps.set, runtime = OnlineRuntime.python();
  runtime.onStatus(setStatus);
  let ready = null;
  const ensure = () => (ready ||= runtime.call('kit', { zip: set.kit.zip, folder: set.kit.folder, packages: ['pandas', 'tzdata'], extra: [{ path: '_lms_harness.py', url: set.kit.harness }] })
    .then(() => runtime.call('evaluate', { code: 'import _lms_harness' }))
    .catch(error => { ready = null; throw error; }));
  const sync = () => runtime.call('write', { files: set.files.map(f => ({ path: f.name, text: fileText(f) })), purge: ['shipfast', 'tests'] });
  return {
    ensure,
    async check(taskId, onEvent) { await ensure(); await sync(); const r = await runtime.call('evaluate', { code: `_lms_harness.run(${JSON.stringify(taskId)})` }, onEvent); return JSON.parse(r.value); },
    async run(code, onEvent) { await ensure(); await sync(); return runtime.call('run', { code, stdin: '' }, onEvent); },
    stop() { runtime.stop(); ready = null; },
    get busy() { return runtime.busy; },
  };
}

function kitEditor(task, right) {
  const set = ps.set;
  ps.session ||= kitSession();
  const session = ps.session;
  let active = set.files.find(f => f.name === task.file) || set.files[0];
  const holder = el('div', { class: 'ps-editor' });
  const mountEditor = () => {
    holder.innerHTML = '';
    holder.appendChild(mainEditor({ value: fileText(active), language: 'python', minRows: 18, label: active.name, onRun: check, onChange: v => save(fileKey(active.name), v) }));
  };
  const files = set.files.map(f => ({ ...f, label: f.name.split('/').pop() + (f.name === task.file ? ' ●' : '') }));
  const output = el('div', { class: 'ps-output', 'aria-live': 'polite' });
  let checkButton;
  async function check() {
    if (session.busy) return;
    checkButton.disabled = true;
    output.innerHTML = '<p class="ws-hint">Running the checks… The first run starts Python and pandas and unpacks the kit (about 30 MB, once per visit).</p>';
    const printed = el('pre', { class: 'ws-console ps-printed' });
    try {
      const results = await session.check(task.id, event => renderStream(printed, event));
      const passed = results.every(r => r.ok);
      output.innerHTML = '';
      output.appendChild(resultsList(results));
      if (printed.textContent) output.appendChild(el('details', { class: 'ps-more' }, '<summary>Printed by your code</summary>')).appendChild(printed);
      psMark(task.id, passed ? 'pass' : 'fail');
      output.appendChild(todayRow(task, passed));
    } catch (error) {
      output.innerHTML = `<div class="ws-error">${escapeHtml(error.message)}</div>`;
    } finally { checkButton.disabled = false; }
  }
  right.appendChild(fileTabs(files, active.name, f => { active = set.files.find(x => x.name === f.name); mountEditor(); }, 'Kit files'));
  right.appendChild(toolbar([
    { label: 'Run checks ▶', primary: true, onClick: check, title: 'Ctrl+Enter or ⌘+Enter', ref: b => { checkButton = b; } },
    { label: 'Stop', onClick: () => { session.stop(); checkButton.disabled = false; output.innerHTML = '<p class="ws-hint">Stopped. Python restarts on the next run.</p>'; } },
    { label: 'Reset this file', onClick: () => { if (!confirm(`Put ${active.name} back to the starter stub? Your code in this file is deleted from this browser.`)) return; save(fileKey(active.name), active.starter); mountEditor(); } },
  ], `● marks this task's file · ${task.id === 't10' ? 'T10 runs every module' : 'every file is saved in this browser'}`));
  right.appendChild(holder);
  mountEditor();
  right.appendChild(output);
  right.appendChild(kitConsole(session, task));
  right.appendChild(kitFilesRow());
  if (task.id === 't9') output.innerHTML = `<p class="ps-note">${InterviewMarkdown.inline(task.local)}</p>`;
}

function todayRow(task, passed) {
  const row = el('div', { class: 'ps-today' });
  if (!ps.set.deadline) return row;
  if (!ps.today) { row.innerHTML = '<p class="ws-hint">Sign in to tick this task on Today.</p>'; return row; }
  if (ps.today.checked[deadlineKey(task)]) { row.innerHTML = `<p class="ws-hint">✓ ${escapeHtml(task.code)} is done on Today.</p>`; return row; }
  if (!passed && task.id !== 't9') return row;
  const b = el('button', { type: 'button', class: 'button-secondary' }, `Mark ${escapeHtml(task.code)} done on Today`);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try { await tickToday(task); row.innerHTML = `<p class="ws-hint">✓ ${escapeHtml(task.code)} is done on Today.</p>`; renderStepper(); }
    catch (error) { b.disabled = false; row.appendChild(el('p', { class: 'ws-bad' }, escapeHtml(error.message))); }
  });
  row.appendChild(b);
  if (task.id === 't9') row.appendChild(el('span', { class: 'ws-hint' }, ' after you have tested the upsert on your computer'));
  return row;
}

function kitConsole(session, task) {
  const box = el('details', { class: 'ws-card ps-console' }, '<summary>Console: try your functions</summary>');
  const examples = {
    'shipfast/parsing.py': 'from shipfast.parsing import parse_amount, parse_datetime, parse_date, normalize_phone, parse_weight\n\nprint(parse_amount("1 250,50"))\n',
    'shipfast/cleaning.py': 'from shipfast import cleaning\n\ncarriers, cities = cleaning.load_reference("data")\nraw = cleaning.read_shipments("data/shipments.csv")\nclean, rejects = cleaning.clean_shipments(raw, carriers, cities)\nrejects["reason"].value_counts()\n',
    'shipfast/events.py': 'from shipfast import events\n\ndf, stats = events.read_events("data/events")\nprint(stats)\ndf.head()\n',
    'shipfast/api.py': 'import datetime as dt\nfrom shipfast.api import ApiClient\n\n# requests here reaches the kit\'s mock API inside this page (no network); it fails on purpose at first.\nclient = ApiClient("http://localhost:8000", "dev-key", sleep=print)\nprint(client.get_rate(dt.date(2026, 11, 15), "UZS"))\n',
    'shipfast/report.py': 'from shipfast import report\nreport.REPORT_COLUMNS\n',
    'shipfast/load.py': '# There is no PostgreSQL server in a browser: test load_shipments on your computer.\nfrom shipfast import load\nprint(load.DDL)\n',
    'shipfast/main.py': 'from shipfast import main\n\nmain.main(["--data", "data", "--out", "out", "--api-url", "http://localhost:8000", "--api-key", "dev-key"])\nimport os; print(os.listdir("out"))\n',
  };
  const key = ps.set.storage + 'console:' + task.id;
  const area = codeEditor({ value: saved(key, examples[task.file] || ''), language: 'python', minRows: 5, label: 'Console code', onRun: () => run(), onChange: v => save(key, v) });
  const out = el('div', { class: 'ws-output ws-console', 'aria-live': 'polite' });
  let button;
  async function run() {
    if (session.busy) return;
    button.disabled = true; out.textContent = '';
    try {
      const result = await session.run(area.value, event => renderStream(out, event));
      if (result.ok && !out.textContent) out.appendChild(el('span', { class: 'ws-hint' }, 'Finished with no output. Use print() or end with an expression.'));
    } catch (error) { renderStream(out, { stream: 'stderr', text: error.message }); }
    finally { button.disabled = false; }
  }
  box.appendChild(el('p', { class: 'ws-hint' }, 'Runs in the kit folder with your current files: <code>data/</code>, <code>mock_api/</code> and <code>shipfast/</code> are here. Variables persist between runs.'));
  box.appendChild(area);
  box.appendChild(toolbar([{ label: 'Run ▶', onClick: run, ref: b => { button = b; } }]));
  box.appendChild(out);
  return box;
}

function kitFilesRow() {
  const set = ps.set;
  const row = el('div', { class: 'ps-files-row' });
  const input = el('input', { type: 'file', accept: '.py', multiple: true, class: 'visually-hidden', id: 'ps-upload' });
  input.addEventListener('change', async () => {
    const picked = [...input.files], matched = [], unknown = [];
    for (const file of picked) {
      const target = set.files.find(f => f.name.split('/').pop() === file.name);
      if (target) matched.push([target, await file.text()]); else unknown.push(file.name);
    }
    input.value = '';
    if (!matched.length) { alert(`None of these match a kit file (${set.files.map(f => f.name.split('/').pop()).join(', ')}).`); return; }
    if (!confirm(`Replace ${matched.map(([f]) => f.name).join(', ')} in this browser with the files you picked?${unknown.length ? `\nIgnored: ${unknown.join(', ')}` : ''}`)) return;
    for (const [f, text] of matched) save(fileKey(f.name), text);
    showStep(new URLSearchParams(location.search).get('task') || 'start', false);
  });
  const upload = el('label', { for: 'ps-upload', class: 'button-quiet' }, 'Load .py files from your computer');
  const download = el('button', { type: 'button', class: 'button-quiet' }, 'Download my files (ZIP)');
  download.addEventListener('click', () => {
    const blob = zip(set.files.map(f => ({ name: `${set.kit.folder}/${f.name}`, text: fileText(f) })));
    const a = el('a', { href: URL.createObjectURL(blob), download: `${set.kit.folder}-my-code.zip` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  row.append(input, upload, download, el('span', { class: 'ws-hint' }, `Unzip over your ${escapeHtml(set.kit.folder)} folder to continue on your computer.`));
  return row;
}

// ------------------------------------------------------------------ SQL sessions
function setSqlSession() {
  ps.session ||= sqlSession(SQL_SETS[ps.set.id] || { datasets: ['telegram'], setup: `SET search_path = ${ps.set.schema}, public;`, schemas: [ps.set.schema] });
  return ps.session;
}
function lastRows(run) { return [...(run.results || [])].reverse().find(r => r.fields.length); }

// ------------------------------------------------------------------ NorthBank: task files with checks
function compareSql(a, b, oid) {
  if (a === b) return 0;
  if (a === null) return 1; // ASC puts NULLs last, as PostgreSQL does
  if (b === null) return -1;
  if (PG_NUMERIC.has(oid)) return Number(a) - Number(b);
  if (oid === 1016 || oid === 1007) {
    const pa = a.slice(1, -1).split(',').map(Number), pb = b.slice(1, -1).split(',').map(Number);
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
    return pa.length - pb.length;
  }
  return a < b ? -1 : 1;
}

async function northbankChecks(session, file) {
  const results = [], sql = fileText(file), want = file.expected, facts = file.facts || {};
  const timed = async text => { const started = performance.now(); const run = await session.run(text); return { run, ms: Math.round(performance.now() - started) }; };
  if (file.name !== 'task01') {
    const probe = await session.run("SELECT to_regclass('work.clean_transactions') IS NOT NULL;");
    if (lastRows(probe)?.rows[0]?.[0] !== 't') {
      const first = ps.set.tasks[0].files[0];
      const { run, ms } = await timed(fileText(first));
      results.push({ name: 'task01 first: later files use work.clean_transactions', ok: !run.error, ms, message: run.error ? `task01.sql failed: ${run.error.message}` : 'Ran task01.sql in this session, as the grader runs the files in order.' });
    }
  }
  const { run: first, ms } = await timed(sql);
  if (first.error) {
    results.push({ name: 'Runs without errors', ok: false, ms, message: `${first.error.message}${first.error.position ? ` (${lineAndColumn(sql, first.error.position)})` : ''}${first.error.hint ? '\nHINT: ' + first.error.hint : ''}` });
    return { results, run: first, sql };
  }
  const last = lastRows(first);
  if (!last) { results.push({ name: 'Returns rows', ok: false, ms, message: 'No statement returns rows. The last statement that returns rows is graded: end with a SELECT.' }); return { results, run: first, sql }; }
  results.push({ name: 'Runs without errors', ok: true, ms, message: `${last.rowCount} rows${ms > GRADER_SECONDS * 1000 ? `. It took over ${GRADER_SECONDS} s here; WebAssembly is slower than the grader's server, but check your plan.` : ''}` });
  if (want) {
    const names = want.columns.map(c => c.name);
    const sameNames = JSON.stringify(names) === JSON.stringify(last.fields);
    results.push({ name: 'Column names and order', ok: sameNames, message: sameNames ? names.join(', ') : `yours:    ${last.fields.join(', ')}\nexpected: ${names.join(', ')}` });
    if (sameNames) {
      const wrong = want.columns.map((c, i) => [c, PG_TYPES[last.types?.[i]] || 'type ' + last.types?.[i]]).filter(([c, got]) => (/^char\(/.test(c.sqlType) ? got !== 'char' : got !== c.sqlType));
      results.push({ name: 'Column types', ok: !wrong.length, message: wrong.length ? wrong.map(([c, got]) => `${c.name}: ${got}, expected ${c.sqlType}`).join('\n') + '\nCast in the final SELECT, for example count(*)::bigint or x::timestamptz.' : want.columns.map(c => c.sqlType).join(', ') });
      if (want.order.length && last.rows.length > 1) {
        const keys = want.order.map(o => ({ ...o, i: last.fields.indexOf(o.column) })).filter(o => o.i >= 0);
        let bad = -1;
        for (let r = 1; r < last.rows.length && bad < 0; r++) {
          for (const k of keys) {
            const c = compareSql(last.rows[r - 1][k.i], last.rows[r][k.i], last.types[k.i]) * (k.desc ? -1 : 1);
            if (c < 0) break;
            if (c > 0) { bad = r; break; }
          }
        }
        const shown = last.rows.length < last.rowCount ? ` (the first ${last.rows.length} rows)` : '';
        results.push({ name: 'Row order', ok: bad < 0, message: bad < 0 ? `ordered by ${want.order.map(o => o.column + (o.desc ? ' DESC' : '')).join(', ')}${shown}` : `rows ${bad} and ${bad + 1} are out of order for ORDER BY ${want.order.map(o => o.column + (o.desc ? ' DESC' : '')).join(', ')}:\n${last.rows[bad - 1].map(v => v ?? 'NULL').join(' | ')}\n${last.rows[bad].map(v => v ?? 'NULL').join(' | ')}` });
      }
    }
  }
  if (facts.rows) results.push({ name: `${facts.rows} rows${file.name === 'task04' ? ' on this sample' : ''}`, ok: last.rowCount === facts.rows, message: last.rowCount === facts.rows ? '' : `yours has ${last.rowCount} rows${file.name === 'task04' ? '. TASKS.md: if you get thousands of rows, a rule is wrong.' : ''}` });
  if (facts.counts) {
    const got = Object.fromEntries(last.rows.map(r => [r[0], Number(r[1])]));
    const wrong = Object.entries(facts.counts).filter(([issue, n]) => got[issue] !== n).map(([issue, n]) => `${issue}: ${got[issue] ?? 'missing'}, expected ${n}`);
    results.push({ name: 'The six counts on this sample', ok: !wrong.length, message: wrong.length ? wrong.join('\n') : Object.entries(facts.counts).map(([k, v]) => `${k} ${v}`).join(', ') });
  }
  if (facts.view) {
    const v = await session.run(`SELECT table_type FROM information_schema.tables WHERE table_schema = 'work' AND table_name = 'clean_transactions';
      SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'nb' AND table_name = 'transactions' ORDER BY ordinal_position;
      SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'work' AND table_name = 'clean_transactions' ORDER BY ordinal_position;`);
    const [kind, base, view] = v.results || [];
    const problems = [];
    if (kind?.rows[0]?.[0] !== 'VIEW') problems.push(kind?.rows.length ? `work.clean_transactions is a ${kind.rows[0][0].toLowerCase()}, not a view` : 'work.clean_transactions does not exist');
    else {
      const want = new Map([...base.rows.filter(r => r[0] !== 'status'), ['signed_amount', 'numeric'], ['business_date', 'date']]);
      const got = new Map(view.rows);
      for (const [name, type] of want) if (!got.has(name)) problems.push(`missing column ${name}`); else if (got.get(name) !== type) problems.push(`${name} is ${got.get(name)}, expected ${type}`);
      for (const name of got.keys()) if (!want.has(name)) problems.push(`extra column ${name}${name === 'status' ? ' (drop status)' : ''}`);
    }
    results.push({ name: 'The view work.clean_transactions', ok: !problems.length, message: problems.join('\n') || 'a view with every column of nb.transactions except status, plus signed_amount numeric and business_date date' });
  }
  const { run: second, ms: ms2 } = await timed(sql);
  const again = lastRows(second);
  const same = !second.error && again && again.rowCount === last.rowCount && JSON.stringify(again.rows) === JSON.stringify(last.rows);
  results.push({ name: 'Re-runnable: the second run gives the same result', ok: Boolean(same), ms: ms2, message: second.error ? `The second run failed: ${second.error.message}\nUse CREATE OR REPLACE, DROP … IF EXISTS and CREATE INDEX IF NOT EXISTS.` : same ? '' : 'The second run returned different rows.' });
  return { results, run: first, sql };
}

function northbankEditor(task, right) {
  const session = setSqlSession();
  let active = task.files[0];
  const holder = el('div', { class: 'ps-editor' });
  const output = el('div', { class: 'ps-output', 'aria-live': 'polite' });
  const mountEditor = () => { holder.innerHTML = ''; holder.appendChild(mainEditor({ value: fileText(active), language: 'sql', minRows: 18, label: active.name + '.sql', onRun: run, onChange: v => save(fileKey(active.name), v), words: schemaWords(session) })); };
  let buttons = [];
  const busy = on => buttons.forEach(b => { b.disabled = on; });
  async function run() {
    if (session.busy) return;
    busy(true); output.innerHTML = '<p class="ws-hint">Running…</p>';
    const sql = fileText(active);
    try { renderSqlRun(output, await session.run(sql), sql); } catch (error) { output.innerHTML = errorBox(error); } finally { busy(false); }
  }
  async function check() {
    if (session.busy) return;
    busy(true); output.innerHTML = '<p class="ws-hint">Running your file twice and checking it… The first run loads the sample into PostgreSQL in your browser.</p>';
    try {
      const all = [];
      let shown = null;
      for (const file of task.files) {
        const { results, run: r, sql } = await northbankChecks(session, file);
        all.push(...(task.files.length > 1 ? results.map(x => ({ ...x, name: `${file.name}.sql · ${x.name}` })) : results));
        if (file === active) shown = { r, sql };
      }
      output.innerHTML = '';
      output.appendChild(resultsList(all));
      psMark(task.id, all.every(r => r.ok !== false) ? 'pass' : 'fail');
      if (shown) { const table = el('div'); renderSqlRun(table, shown.r, shown.sql); output.appendChild(el('details', { class: 'ps-more' }, `<summary>Result of ${escapeHtml(active.name)}.sql</summary>`)).appendChild(table); }
    } catch (error) { output.innerHTML = errorBox(error); } finally { busy(false); }
  }
  if (task.files.length > 1) right.appendChild(fileTabs(task.files.map(f => ({ ...f, label: f.name + '.sql' })), active.name, f => { active = task.files.find(x => x.name === f.name); mountEditor(); }, 'Task files'));
  right.appendChild(toolbar([
    { label: 'Run checks ▶', primary: true, onClick: check, ref: b => buttons.push(b) },
    { label: 'Run', onClick: run, title: 'Ctrl+Enter or ⌘+Enter', ref: b => buttons.push(b) },
    { label: 'Stop', onClick: () => { session.stop(); busy(false); output.innerHTML = '<p class="ws-hint">Stopped. The database reloads on the next run, so objects in work are gone.</p>'; } },
    { label: 'Reset file', onClick: () => { if (!confirm(`Put ${active.name}.sql back to the template? Your SQL in this file is deleted from this browser.`)) return; save(fileKey(active.name), active.starter); mountEditor(); } },
    { label: 'Download all 11 files (ZIP)', onClick: () => {
      const files = ps.set.tasks.flatMap(t => t.files);
      const blob = zip(files.map(f => ({ name: f.name + '.sql', text: fileText(f) })));
      const a = el('a', { href: URL.createObjectURL(blob), download: 'northbank_stage1_submission.zip' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } },
  ], 'Ctrl/⌘+Enter runs · saved in this browser'));
  right.appendChild(holder);
  mountEditor();
  right.appendChild(output);
  right.appendChild(schemaBrowser(session));
  session.ensure().catch(error => { output.innerHTML = errorBox(error); });
}

// ------------------------------------------------------------------ Telegram SQL and banking BI
function sqlTaskEditor(task, right) {
  const session = setSqlSession();
  const table = (String(task.body).match(/create table\s+(\w+)/i) || [])[1];
  const starter = ps.set.schema === 'interview_bi'
    ? `-- ${task.code}: ${task.title}\n-- The five datasets are loaded in schema interview_bi.\n\nselect * from card_transactions limit 20;\n`
    : `-- ${task.code}: ${task.title}\n-- The tables are loaded in schema interview_sql.\n\nselect * from ${table || 'icc_world_cup'};\n`;
  const key = taskKey(task);
  const output = el('div', { class: 'ps-output', 'aria-live': 'polite' });
  let buttons = [];
  const busy = on => buttons.forEach(b => { b.disabled = on; });
  const area = mainEditor({ value: saved(key, starter), language: 'sql', minRows: 16, label: task.code + ' SQL', onRun: () => run(), onChange: v => save(key, v), words: schemaWords(session) });
  async function run() {
    if (session.busy) return;
    busy(true); output.innerHTML = '<p class="ws-hint">Running…</p>';
    try { renderSqlRun(output, await session.run(area.value), area.value); if (!task.solution && psStatuses()[task.id] !== 'solved') psMark(task.id, 'fail'); }
    catch (error) { output.innerHTML = errorBox(error); } finally { busy(false); }
  }
  async function check() {
    if (session.busy) return;
    busy(true); output.innerHTML = '<p class="ws-hint">Comparing with the supplied solution…</p>';
    try {
      const mine = await session.run(area.value);
      const a = lastRows(mine);
      const results = [];
      if (mine.error || !a) {
        results.push({ name: 'Runs and returns rows', ok: false, message: mine.error ? mine.error.message : 'Your script returns no rows. End it with a SELECT.' });
      } else {
        const theirs = await session.run(`SET search_path = ${ps.set.schema}, public;\n` + task.solution);
        const b = lastRows(theirs);
        const count = rows => rows.reduce((m, r) => m.set(JSON.stringify(r), (m.get(JSON.stringify(r)) || 0) + 1), new Map());
        const ca = count(a.rows), cb = count(b.rows);
        const onlyMine = [...ca].filter(([r, n]) => (cb.get(r) || 0) < n).map(([r]) => r), onlyTheirs = [...cb].filter(([r, n]) => (ca.get(r) || 0) < n).map(([r]) => r);
        const sample = rows => rows.slice(0, 3).map(r => JSON.parse(r).map(v => v ?? 'NULL').join(' | ')).join('\n');
        const same = !onlyMine.length && !onlyTheirs.length;
        results.push({ name: 'Runs and returns rows', ok: true, message: `${a.rowCount} rows` });
        results.push({ name: 'Same rows as the supplied solution', ok: same, message: same ? `${a.rowCount} rows; column names are not compared` : `yours: ${a.rowCount} rows, the solution: ${b.rowCount}${onlyMine.length ? `\nOnly in yours:\n${sample(onlyMine)}` : ''}${onlyTheirs.length ? `\nOnly in the solution:\n${sample(onlyTheirs)}` : ''}` });
        if (same) results.push({ name: 'Same row order', ok: JSON.stringify(a.rows) === JSON.stringify(b.rows) ? true : null, message: JSON.stringify(a.rows) === JSON.stringify(b.rows) ? '' : 'The order differs from the solution. Check whether the question asks for an order.' });
      }
      output.innerHTML = '';
      output.appendChild(resultsList(results));
      psMark(task.id, results.every(r => r.ok !== false) ? 'pass' : 'fail');
      if (a) output.insertAdjacentHTML('beforeend', `<p class="ws-hint">Your result:</p>${resultTable(a)}`);
    } catch (error) { output.innerHTML = errorBox(error); } finally { busy(false); }
  }
  const tools = [];
  if (task.solution) tools.push({ label: 'Run checks ▶', primary: true, onClick: check, ref: b => buttons.push(b) });
  tools.push({ label: task.solution ? 'Run' : 'Run ▶', primary: !task.solution, onClick: run, title: 'Ctrl+Enter or ⌘+Enter', ref: b => buttons.push(b) });
  tools.push({ label: 'Stop', onClick: () => { session.stop(); busy(false); output.innerHTML = '<p class="ws-hint">Stopped. The database restarts with fresh data on the next run.</p>'; } });
  right.appendChild(toolbar(tools, 'Ctrl/⌘+Enter runs · saved in this browser'));
  right.append(area, output, schemaBrowser(session));
  if (!task.solution) { const bar = right.querySelector('.ws-toolbar'); bar.insertBefore(solvedToggle(task), bar.querySelector('.ws-hint')); }
  session.ensure().catch(error => { output.innerHTML = errorBox(error); });
}

// ------------------------------------------------------------------ Python exercises
function pythonTaskEditor(task, right) {
  ps.session ||= pythonSession();
  const session = ps.session, key = taskKey(task);
  const output = el('div', { class: 'ws-output ws-console', 'aria-live': 'polite' });
  const needsInput = /input\s*\(|asks? the user|user to (input|enter)|enter a/i.test(task.body + task.title);
  const stdinBox = el('details', { class: 'ws-input-box', open: needsInput }, '<summary>Input for <code>input()</code>: one line per call</summary>');
  const stdin = el('textarea', { rows: 3, class: 'ws-editor ws-stdin-text', 'aria-label': 'Program input, one line per input() call' });
  stdin.value = saved(key + ':stdin', '');
  stdin.addEventListener('input', () => save(key + ':stdin', stdin.value));
  stdinBox.appendChild(stdin);
  let runButton;
  async function run() {
    if (session.busy) return;
    runButton.disabled = true; output.textContent = '';
    try {
      const result = await session.run(area.value, stdin.value, event => renderStream(output, event));
      if (result.ok && !output.textContent) output.appendChild(el('span', { class: 'ws-hint' }, 'Finished with no output. Use print() or end with an expression to see a value.'));
      if (psStatuses()[task.id] !== 'solved') psMark(task.id, 'fail');
    } catch (error) { renderStream(output, { stream: 'stderr', text: error.message }); }
    finally { runButton.disabled = false; }
  }
  const area = mainEditor({ value: saved(key, `# ${task.code}: ${task.title}\n\n`), language: 'python', minRows: 14, label: task.code + ' Python', onRun: run, onChange: v => save(key, v) });
  const bar = toolbar([
    { label: 'Run ▶', primary: true, onClick: run, title: 'Ctrl+Enter or ⌘+Enter', ref: b => { runButton = b; } },
    { label: 'Stop', onClick: () => { session.stop(); runButton.disabled = false; renderStream(output, { stream: 'stderr', text: '\nStopped. Python restarted.\n' }); } },
    { label: 'Clear variables', onClick: async () => { try { await session.reset(); output.textContent = 'Variables cleared.'; } catch (error) { output.textContent = error.message; } } },
  ], 'Python in your browser · Ctrl/⌘+Enter runs');
  bar.insertBefore(solvedToggle(task), bar.querySelector('.ws-hint'));
  right.append(bar, area, stdinBox, output);
}
