'use strict';
// Online workspace: every exercise that used to need a local download runs here.
// SQL runs in PostgreSQL compiled to WebAssembly, Python in Pyodide, and PySpark DataFrame code on
// SQLFrame (the PySpark API on DuckDB) inside Pyodide. Real Spark (plans, partitions, Spark UI) is in Colab.

const params = new URLSearchParams(location.search);
const root = document.getElementById('ws-root');
const statusLine = document.getElementById('ws-status');
const NORTHBANK_FILES = ['task01', 'task02', 'task03', 'task04', 'task05', 'task06', 'task07a', 'task07b', 'task08', 'task09', 'task10'];
const BI_FILES = ['card_transactions', 'card_info', 'loans', 'currency', 'customers'].map(name => ({ name: name + '.csv', url: '/interview-assets/telegram/' + name + '.csv' }));
const GRADER_SECONDS = 45;

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
function el(tag, attrs = {}, html = '') {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  if (html) node.innerHTML = html;
  return node;
}
function setStatus(text) { statusLine.textContent = text || ''; }
function setHeading(title, subtitle) {
  document.getElementById('ws-title').textContent = title;
  if (subtitle !== undefined) document.getElementById('ws-subtitle').textContent = subtitle;
  document.title = title + ' · SaidakbaR * LMS';
}
function saved(key, fallback) { try { const v = localStorage.getItem('ws:' + key); return v === null ? fallback : v; } catch { return fallback; } }
function save(key, value) { try { localStorage.setItem('ws:' + key, value); } catch { /* storage full or blocked: the editor keeps working */ } }
async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status}).`);
  return response.json();
}

// Markdown with headings (notebooks use them; the shared renderer covers the rest).
function markdown(text) {
  let html = '', chunk = [];
  const flush = () => { if (chunk.join('').trim()) html += InterviewMarkdown.render(chunk.join('\n')); chunk = []; };
  for (const line of String(text || '').split('\n')) {
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) { flush(); html += `<h${Math.min(6, heading[1].length + 2)} class="ws-md-heading">${InterviewMarkdown.inline(heading[2])}</h${Math.min(6, heading[1].length + 2)}>`; }
    else chunk.push(line);
  }
  flush();
  return html;
}

// A code editor (public/code-keys.js): Tab indents, Enter keeps the indentation, Ctrl/⌘+Enter runs,
// and on phones a bar of coding keys and suggestions sits above the keyboard.
function codeEditor({ value, language, onRun, onChange, minRows = 8, label, words }) {
  const area = el('textarea', { class: 'ws-editor', 'aria-label': label || (language === 'sql' ? 'SQL editor' : 'Python editor') });
  area.value = value;
  const fit = () => { area.style.height = 'auto'; area.style.height = Math.max(minRows * 20 + 24, area.scrollHeight + 2) + 'px'; };
  area.addEventListener('input', () => { fit(); onChange && onChange(area.value); });
  CodeKeys.enhance(area, { language, onRun, words });
  requestAnimationFrame(fit);
  return area;
}

// Table and column names for SQL suggestions, from the running database.
function schemaWords(session) {
  return () => session.schema().then(tables => tables.flatMap(t => [t.table_name, ...String(t.columns || '').split(', ').map(c => c.split(' ')[0])]));
}

function toolbar(buttons, note) {
  const bar = el('div', { class: 'ws-toolbar' });
  for (const b of buttons) {
    const button = el('button', { type: 'button', class: b.primary ? 'button-primary' : 'button-quiet', title: b.title }, escapeHtml(b.label));
    button.addEventListener('click', b.onClick);
    b.ref && b.ref(button);
    bar.appendChild(button);
  }
  if (note) bar.appendChild(el('span', { class: 'ws-hint' }, note));
  return bar;
}

function questionCard({ title, body, image, solution, solutionLanguage, links = [], open = true }) {
  const card = el('details', { class: 'ws-card ws-question', open });
  card.innerHTML = `<summary>${escapeHtml(title)}</summary><div class="md">${markdown(body)}</div>
    ${image ? `<details><summary>Expected output</summary><img class="prep-output" src="${escapeHtml(image)}" alt="Expected output for ${escapeHtml(title)}" loading="lazy"></details>` : ''}
    ${solution ? `<details><summary>Reveal supplied solution</summary><pre class="md-code"><code>${escapeHtml(solution)}</code></pre></details>` : ''}
    ${links.length ? `<p class="ws-links">${links.map(l => `<a href="${escapeHtml(l.url)}"${l.external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(l.title)}</a>`).join(' · ')}</p>` : ''}`;
  return card;
}

// ------------------------------------------------------------------ SQL

function sqlSession({ datasets, setup = '', schemas }) {
  const runtime = OnlineRuntime.sql();
  runtime.onStatus(setStatus);
  let opened = null;
  let running = 0; // user runs only: the preload that starts with the page must not block "Run"
  const ensure = () => (opened ||= runtime.call('open', { datasets, setup }).catch(error => { opened = null; throw error; }));
  const guard = async work => { running++; try { await ensure(); return await work(); } finally { running--; } };
  return {
    ensure,
    run(sql) { return guard(() => runtime.call('query', { sql })); },
    files(files) { return guard(() => runtime.call('files', { files })); },
    async schema() { await ensure(); return runtime.call('schema', { schemas }); },
    stop() { runtime.stop(); opened = null; },
    get busy() { return running > 0; },
  };
}

function lineAndColumn(text, position) {
  const before = text.slice(0, Math.max(0, position - 1));
  const line = before.split('\n').length;
  return `line ${line}, column ${position - before.lastIndexOf('\n') - 1}`;
}

function resultTable(result) {
  if (!result || !result.fields.length) return '';
  const head = result.fields.map(f => `<th>${escapeHtml(f)}</th>`).join('');
  const rows = result.rows.map(r => `<tr>${r.map(v => v === null ? '<td class="ws-null">NULL</td>' : `<td>${escapeHtml(v)}</td>`).join('')}</tr>`).join('');
  const more = result.rowCount > result.rows.length ? `<p class="ws-hint">Showing the first ${result.rows.length} of ${result.rowCount} rows.</p>` : '';
  return `<div class="ws-table"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>${more}`;
}

function errorBox(error, sqlText) {
  const where = error.position && sqlText ? ` (${lineAndColumn(sqlText, error.position)})` : '';
  return `<div class="ws-error"><strong>ERROR${error.code ? ' ' + escapeHtml(error.code) : ''}:</strong> ${escapeHtml(error.message)}${escapeHtml(where)}
    ${error.detail ? `<br>DETAIL: ${escapeHtml(error.detail)}` : ''}${error.hint ? `<br>HINT: ${escapeHtml(error.hint)}` : ''}</div>`;
}

function renderSqlRun(out, run, sqlText) {
  const shown = [...run.results].reverse().find(r => r.fields.length);
  const log = run.results.map(r => `<li${r === shown ? ' class="shown"' : ''}><code>${escapeHtml(r.summary)}</code><span>${r.fields.length ? `${r.rowCount} row${r.rowCount === 1 ? '' : 's'}` : r.affectedRows ? `${r.affectedRows} rows affected` : 'done'} · ${r.ms} ms</span></li>`).join('');
  out.innerHTML = `${log ? `<ol class="ws-log">${log}</ol>` : ''}${run.error ? errorBox(run.error, sqlText) : ''}${shown ? `<p class="ws-hint">Result of the last statement that returned rows:</p>${resultTable(shown)}` : ''}`;
  if (!run.results.length && !run.error) out.innerHTML = '<p class="ws-hint">Nothing to run: the editor has only comments.</p>';
}

function schemaBrowser(session, note) {
  const box = el('details', { class: 'ws-card ws-schema' }, `<summary>Tables and columns</summary><div class="ws-schema-body"><p class="ws-hint">Loading…</p></div>`);
  let loaded = false;
  box.addEventListener('toggle', async () => {
    if (!box.open || loaded) return;
    const body = box.querySelector('.ws-schema-body');
    try {
      const tables = await session.schema();
      loaded = true;
      body.innerHTML = (note ? `<p class="ws-hint">${note}</p>` : '') + (tables.length ? `<ul>${tables.map(t => `<li><code>${escapeHtml(t.table_schema)}.${escapeHtml(t.table_name)}</code> <span>${escapeHtml(t.columns)}</span></li>`).join('')}</ul>` : '<p class="ws-hint">No tables yet. Create some with CREATE TABLE.</p>');
    } catch (error) { body.innerHTML = errorBox(error); }
  });
  return box;
}

function sqlWorkspace({ key, datasets, setup, schemas, starter, question, solution, solutionSetup = '', schemaNote, intro }) {
  const session = sqlSession({ datasets, setup, schemas });
  if (intro) root.appendChild(intro);
  if (question) root.appendChild(question);
  const output = el('div', { class: 'ws-output', 'aria-live': 'polite' });
  let runButton;
  const run = async () => {
    if (session.busy) return;
    runButton.disabled = true;
    output.innerHTML = '<p class="ws-hint">Running…</p>';
    try { renderSqlRun(output, await session.run(area.value), area.value); }
    catch (error) { output.innerHTML = errorBox(error); }
    finally { runButton.disabled = false; }
  };
  const area = codeEditor({ value: saved(key, starter), language: 'sql', onRun: run, onChange: v => save(key, v), words: schemaWords(session) });
  const buttons = [
    { label: 'Run ▶', primary: true, onClick: run, title: 'Ctrl+Enter or ⌘+Enter', ref: b => { runButton = b; } },
    { label: 'Stop', onClick: () => { session.stop(); runButton.disabled = false; output.innerHTML = '<p class="ws-hint">Stopped. The database restarts with fresh data on the next run, so tables you created are gone.</p>'; } },
  ];
  if (solution) buttons.push({ label: 'Check against the solution', onClick: async () => {
    if (session.busy) return;
    output.innerHTML = '<p class="ws-hint">Comparing…</p>';
    try {
      const mine = await session.run(area.value);
      if (mine.error) { renderSqlRun(output, mine, area.value); return; }
      const theirs = await session.run(solutionSetup + solution);
      const last = run => [...run.results].reverse().find(r => r.fields.length);
      const a = last(mine), b = last(theirs);
      if (!a) { output.innerHTML = '<div class="ws-error">Your script returns no rows to compare. End it with a SELECT.</div>'; return; }
      const count = rows => rows.reduce((m, r) => m.set(JSON.stringify(r), (m.get(JSON.stringify(r)) || 0) + 1), new Map());
      const ca = count(a.rows), cb = count(b.rows);
      const onlyMine = [...ca].filter(([r, n]) => (cb.get(r) || 0) < n).map(([r]) => r);
      const onlyTheirs = [...cb].filter(([r, n]) => (ca.get(r) || 0) < n).map(([r]) => r);
      const same = !onlyMine.length && !onlyTheirs.length;
      const ordered = same && JSON.stringify(a.rows) === JSON.stringify(b.rows);
      const sample = rows => rows.slice(0, 3).map(r => `<code>${escapeHtml(JSON.parse(r).map(v => v ?? 'NULL').join(' | '))}</code>`).join('<br>');
      output.innerHTML = (same
        ? `<div class="ws-ok">✓ Same rows as the supplied solution (${a.rowCount}).${ordered ? '' : ' The order differs: check what the question asks for.'} Column names are not compared.</div>`
        : `<div class="ws-error">✗ Different results: yours returned ${a.rowCount} rows, the solution ${b.rowCount}.${onlyMine.length ? `<br>Only in yours:<br>${sample(onlyMine)}` : ''}${onlyTheirs.length ? `<br>Only in the solution:<br>${sample(onlyTheirs)}` : ''}</div>`)
        + `<p class="ws-hint">Your result:</p>${resultTable(a)}`;
    } catch (error) { output.innerHTML = errorBox(error); }
  } });
  root.appendChild(toolbar(buttons, 'Ctrl/⌘+Enter runs · Esc then Tab leaves the editor · your SQL is saved in this browser'));
  root.appendChild(area);
  root.appendChild(output);
  root.appendChild(schemaBrowser(session, schemaNote));
  session.ensure().catch(error => { output.innerHTML = errorBox(error); });
  return session;
}

// ------------------------------------------------------------------ NorthBank (task files, like the grader)

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function zip(files) { // stored (uncompressed) zip: enough for a few SQL files
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.name), data = enc.encode(file.text);
    let crc = 0xFFFFFFFF; for (const b of data) crc = crcTable[(crc ^ b) & 0xFF] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [8, 0, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2]].forEach(([o, v, s]) => s === 4 ? local.setUint32(o, v, true) : local.setUint16(o, v, true));
    const dir = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [42, offset, 4]].forEach(([o, v, s]) => s === 4 ? dir.setUint32(o, v, true) : dir.setUint16(o, v, true));
    parts.push(local, name, data); central.push(dir, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]].forEach(([o, v, s]) => s === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true));
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

function taskTemplate(name) {
  return `-- ${name}.sql — see the task for the exact expected columns and order.\n-- Create helper objects only in schema \`work\`. The LAST statement that returns rows is graded.\n` +
    (name === 'task01' ? '\n-- task01 must also create the view work.clean_transactions (see TASKS.md, T1).\n' : '\n');
}

async function northbankWorkspace(set, focus) {
  setHeading('NorthBank Stage 1 · online', 'Real PostgreSQL in your browser, with a sample of the NorthBank data. Write one file per task; files run in order in one session, as the grader runs them.');
  const manifest = await getJson('/datasets/northbank-sample/manifest.json').catch(() => null);
  const intro = el('div', { class: 'ws-card' });
  intro.innerHTML = `<p><strong>Data:</strong> ${manifest ? `${manifest.rows.customers.toLocaleString()} customers and ${manifest.rows.transactions.toLocaleString()} transactions, a verbatim sample of the public dataset (2.78 million transactions need about 9 GB in a browser)` : 'a sample of the public dataset'}. Every sampled account keeps its full history, all five AML chains are complete, and every reconciliation break and data-quality issue type is included. Numbers differ from the full data; the grader uses hidden data anyway, so write from the rules.</p>
    <p class="ws-hint">The session runs as role <code>intern</code> with <code>search_path = work, nb, public</code>: <code>nb</code> is read-only, as in grading. WebAssembly is slower than a native server, so a file that takes longer than ${GRADER_SECONDS} s here may still pass; one that is fast here will be fast there.</p>`;
  const reference = el('details', { class: 'ws-card' }, `<summary>Dataset, rulebook and answer format</summary>${(set.reference || []).map(r => `<h4 class="iq-ref-title">${escapeHtml(r.title)}</h4><div class="md">${InterviewMarkdown.render(r.body)}</div>`).join('')}`);
  root.append(intro, reference);

  const session = sqlSession({ datasets: ['northbank'], setup: 'SET ROLE intern; SET search_path = work, nb, public;', schemas: ['nb', 'work'] });
  const questionFor = name => set.questions.find(q => q.id === 'T' + Number(name.match(/\d+/)[0]));
  let active = NORTHBANK_FILES.find(n => questionFor(n)?.id === focus) || 'task01';
  const tabs = el('div', { class: 'ws-tabs', role: 'tablist', 'aria-label': 'Task files' });
  const panel = el('div', { class: 'ws-panel' });
  const output = el('div', { class: 'ws-output', 'aria-live': 'polite' });
  let runButton;

  const runFile = async () => {
    if (session.busy) return;
    runButton.disabled = true; output.innerHTML = '<p class="ws-hint">Running…</p>';
    const sql = saved('northbank:' + active, taskTemplate(active));
    try { renderSqlRun(output, await session.run(sql), sql); }
    catch (error) { output.innerHTML = errorBox(error); }
    finally { runButton.disabled = false; }
  };
  const runAll = async () => {
    if (session.busy) return;
    runButton.disabled = true; output.innerHTML = '<p class="ws-hint">Running task01 … task10 in order…</p>';
    try {
      const report = await session.files(NORTHBANK_FILES.map(name => ({ name: name + '.sql', sql: saved('northbank:' + name, taskTemplate(name)) })));
      output.innerHTML = `<div class="ws-table"><table><thead><tr><th>File</th><th>Result</th><th>Time</th></tr></thead><tbody>${report.map(r => `<tr><td>${escapeHtml(r.name)}</td><td>${r.error ? `<span class="ws-bad">${escapeHtml(r.error.message)}</span>` : r.last ? `${r.last.rowCount} rows · ${escapeHtml(r.last.fields.join(', '))}` : '<span class="ws-hint">no rows returned</span>'}</td><td>${(r.ms / 1000).toFixed(1)} s${r.ms > GRADER_SECONDS * 1000 ? ' ⚠' : ''}</td></tr>`).join('')}</tbody></table></div><p class="ws-hint">Run all twice to check that your files are re-runnable, as the grader requires.</p>`;
    } catch (error) { output.innerHTML = errorBox(error); }
    finally { runButton.disabled = false; }
  };

  function showTab(name) {
    active = name;
    tabs.querySelectorAll('button').forEach(b => { const on = b.dataset.file === name; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    const q = questionFor(name);
    panel.innerHTML = '';
    if (q) panel.appendChild(questionCard({ title: `${q.id} — ${q.title}`, body: q.body, open: false }));
    panel.appendChild(codeEditor({ value: saved('northbank:' + name, taskTemplate(name)), language: 'sql', onRun: runFile, onChange: v => save('northbank:' + name, v), minRows: 14, label: name + '.sql', words: schemaWords(session) }));
    history.replaceState(null, '', '?q=' + encodeURIComponent('real:northbank-stage1:' + (q ? q.id : 'T1')));
  }
  for (const name of NORTHBANK_FILES) {
    const b = el('button', { type: 'button', role: 'tab', class: 'tab', 'data-file': name }, name + '.sql');
    b.addEventListener('click', () => showTab(name));
    tabs.appendChild(b);
  }
  root.append(tabs, toolbar([
    { label: 'Run this file ▶', primary: true, onClick: runFile, title: 'Ctrl+Enter or ⌘+Enter', ref: b => { runButton = b; } },
    { label: 'Run all files in order', onClick: runAll },
    { label: 'Stop', onClick: () => { session.stop(); runButton.disabled = false; output.innerHTML = '<p class="ws-hint">Stopped. The database reloads on the next run, so objects in work are gone: run your files again.</p>'; } },
    { label: 'Download submission .zip', onClick: () => {
      const blob = zip(NORTHBANK_FILES.map(name => ({ name: name + '.sql', text: saved('northbank:' + name, taskTemplate(name)) })));
      const a = el('a', { href: URL.createObjectURL(blob), download: 'northbank_stage1_submission.zip' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } },
  ], 'Your files are saved in this browser'), panel, output);
  root.appendChild(schemaBrowser(session));
  showTab(active);
  session.ensure().catch(error => { output.innerHTML = errorBox(error); });
}

// ------------------------------------------------------------------ Python

function renderStream(pre, event) {
  if (event.stream === 'html') { // pandas.DataFrame.to_html output: cell values are escaped by pandas
    pre.appendChild(el('div', { class: 'ws-table ws-frame' }, event.text));
    return;
  }
  const span = el('span', { class: 'ws-' + event.stream });
  span.textContent = event.text;
  pre.appendChild(span);
}

// spark: true makes "from pyspark.sql import …" use SQLFrame (the PySpark API on DuckDB) in this session.
function pythonSession({ spark = false } = {}) {
  const runtime = OnlineRuntime.python();
  runtime.onStatus(setStatus);
  let mounted = null, prepared = null;
  const prepare = () => spark ? (prepared ||= runtime.call('spark').catch(error => { prepared = null; throw error; })) : Promise.resolve();
  return {
    async run(code, stdin, onEvent) { await prepare(); return runtime.call('run', { code, stdin }, onEvent); },
    mount(files) { return (mounted ||= runtime.call('files', { files }).catch(error => { mounted = null; throw error; })); },
    reset() { return runtime.call('reset'); },
    stop() { runtime.stop(); mounted = null; prepared = null; },
    get busy() { return runtime.busy; },
  };
}

function pythonWorkspace({ key, starter, question, files, filesNote, spark = false }) {
  const session = pythonSession({ spark });
  if (question) root.appendChild(question);
  if (files) root.appendChild(el('p', { class: 'ws-hint' }, filesNote || `Files in the working folder: ${files.map(f => `<code>${escapeHtml(f.name)}</code>`).join(', ')}.`));
  const output = el('div', { class: 'ws-output ws-console', 'aria-live': 'polite' });
  const needsInput = /input\s*\(/.test(starter + (question?.textContent || '')) || /asks? the user|user to input|enter a/i.test(question?.textContent || '');
  const stdinBox = el('details', { class: 'ws-input-box', open: needsInput }, '<summary>Input for <code>input()</code>: one line per call</summary>');
  const stdin = el('textarea', { rows: 3, class: 'ws-editor ws-stdin-text', 'aria-label': 'Program input, one line per input() call' });
  stdin.value = saved(key + ':stdin', '');
  stdin.addEventListener('input', () => save(key + ':stdin', stdin.value));
  stdinBox.appendChild(stdin);
  let runButton;
  const run = async () => {
    if (session.busy) return;
    runButton.disabled = true; output.textContent = '';
    try {
      if (files) await session.mount(files);
      const result = await session.run(area.value, stdin.value, event => renderStream(output, event));
      if (result.ok && !output.textContent) output.appendChild(el('span', { class: 'ws-hint' }, 'Finished with no output. Use print() or end with an expression to see a value.'));
    } catch (error) { renderStream(output, { stream: 'stderr', text: error.message }); }
    finally { runButton.disabled = false; }
  };
  const area = codeEditor({ value: saved(key, starter), language: 'python', onRun: run, onChange: v => save(key, v) });
  root.appendChild(toolbar([
    { label: 'Run ▶', primary: true, onClick: run, title: 'Ctrl+Enter or ⌘+Enter', ref: b => { runButton = b; } },
    { label: 'Stop', onClick: () => { session.stop(); runButton.disabled = false; renderStream(output, { stream: 'stderr', text: '\nStopped. Python restarted.\n' }); } },
    { label: 'Clear variables', onClick: async () => { try { await session.reset(); output.textContent = 'Variables cleared.'; } catch (error) { output.textContent = error.message; } } },
  ], spark ? 'PySpark API on SQLFrame (DuckDB) in your browser · Ctrl/⌘+Enter runs' : 'Python 3.14 in your browser · pandas and numpy load when imported · Ctrl/⌘+Enter runs'));
  root.append(area, stdinBox, output);
}

// ------------------------------------------------------------------ PySpark (SQLFrame)

function sparkNote(colab) {
  return el('div', { class: 'ws-card' }, `<p><strong>PySpark runs here on SQLFrame.</strong> Your DataFrame code (createDataFrame, select, filter, joins, groupBy, Window, the <code>F</code> functions) runs inside this page on DuckDB, so it works on a phone with nothing to install. It is not Spark: execution plans, partitions, shuffles, AQE, caching and the Spark UI are missing, and a few Spark rules (non-ANSI casts, date patterns) differ. For those cells, and to check a result on real Spark, use Google Colab.</p><p><a class="button-quiet" href="${escapeHtml(colab)}" target="_blank" rel="noopener">Open in Google Colab ↗</a></p>`);
}
// A cell that needs Spark itself (sparkContext, a function SQLFrame lacks, Spark's own cast and
// date rules) says where it can run.
function sparkHint(output, colab) {
  if (!/sparkContext|DuckDBSession|sqlframe|not supported|has no attribute|UnsupportedOperation|ConversionException|InvalidInputException|IOException/i.test(output.textContent)) return;
  output.hidden = false;
  output.appendChild(el('p', { class: 'ws-hint ws-spark-hint' }, `This cell relies on Spark itself (a Spark-only feature, or a rule where Spark and DuckDB differ), so SQLFrame can't run it in the browser. Run it in <a href="${escapeHtml(colab)}" target="_blank" rel="noopener">Google Colab ↗</a>.`));
}

// ------------------------------------------------------------------ Notebooks

async function notebookWorkspace(path) {
  if (!OnlineRuntime.isNotebook(path)) throw new Error('Only notebooks from this site can be opened here.');
  const nb = await getJson(path);
  const name = decodeURIComponent(path.split('/').pop());
  const firstHeading = nb.cells.map(c => [].concat(c.source).join('')).join('\n').match(/^#{1,3}\s+(.+)$/m);
  const spark = OnlineRuntime.isSparkNotebook(path) || nb.cells.some(c => c.cell_type === 'code' && /\bpyspark\b/.test([].concat(c.source).join('')));
  setHeading(firstHeading ? firstHeading[1].replace(/[*_`]/g, '') : name, `${name} · ${spark ? 'PySpark cells run inside this page on SQLFrame (the PySpark API on DuckDB)' : 'cells run in Python inside this page'}, sharing one session like a Jupyter kernel.`);
  const colab = OnlineRuntime.colabUrl(path);
  if (spark) root.appendChild(sparkNote(colab));
  const storeKey = 'nb:' + path;
  let edits = {};
  try { edits = JSON.parse(saved(storeKey, '{}')); } catch { edits = {}; }
  const session = pythonSession({ spark });
  const runners = [];
  let counter = 0;

  const cellsBox = el('div', { class: 'ws-notebook' });
  nb.cells.forEach((cell, index) => {
    const source = [].concat(cell.source).join('');
    if (cell.cell_type === 'markdown') { cellsBox.appendChild(el('div', { class: 'ws-cell ws-md md' }, markdown(source))); return; }
    if (cell.cell_type !== 'code') return;
    const box = el('div', { class: 'ws-cell ws-code-cell' });
    const prompt = el('span', { class: 'ws-prompt' }, '[ ]');
    const output = el('div', { class: 'ws-output ws-console', hidden: true });
    let button;
    const run = async () => {
      button.disabled = true; output.hidden = false; output.textContent = ''; prompt.textContent = '[*]';
      try {
        const result = await session.run(area.value, stdin ? stdin.value : '', event => renderStream(output, event));
        prompt.textContent = `[${++counter}]`;
        if (!output.textContent) output.hidden = true;
        if (spark && !result.ok) sparkHint(output, colab);
        return result.ok;
      } catch (error) { renderStream(output, { stream: 'stderr', text: error.message }); prompt.textContent = '[!]'; return false; }
      finally { button.disabled = false; }
    };
    const area = codeEditor({ value: edits[index] ?? source, language: 'python', minRows: Math.min(8, source.split('\n').length || 1), onRun: run,
      onChange: v => { if (v === source) delete edits[index]; else edits[index] = v; save(storeKey, JSON.stringify(edits)); },
      words: () => runners.flatMap(r => r.area.value.match(/[A-Za-z_][A-Za-z0-9_]{2,}/g) || []) }); // names from every cell
    button = el('button', { type: 'button', class: 'button-quiet ws-run-cell', title: 'Run this cell (Ctrl/⌘+Enter)' }, '▶ Run');
    button.addEventListener('click', run);
    const head = el('div', { class: 'ws-cell-head' });
    head.append(prompt, button);
    // A browser tab can't pause Python for typing, so input() reads these lines, one per call.
    const stdin = /\binput\s*\(/.test(source) ? el('textarea', { rows: 2, class: 'ws-editor ws-stdin-text', placeholder: 'Input for input(): one line per call', 'aria-label': 'Input for input() in this cell, one line per call' }) : null;
    box.append(head, area, ...(stdin ? [stdin] : []), output);
    runners.push({ run, area, index });
    cellsBox.appendChild(box);
  });

  {
    root.appendChild(toolbar([
      { label: 'Run all ▶', primary: true, onClick: async () => { for (const r of runners) if (!(await r.run())) break; } },
      { label: 'Restart Python', onClick: async () => { session.stop(); counter = 0; cellsBox.querySelectorAll('.ws-prompt').forEach(p => { p.textContent = '[ ]'; }); } },
      { label: 'Undo my edits', onClick: () => { if (!confirm('Put every cell back to the original notebook? Your edits in this browser are deleted.')) return; save(storeKey, '{}'); location.reload(); } },
      { label: 'Download with my edits', onClick: () => {
        const copy = JSON.parse(JSON.stringify(nb));
        for (const r of runners) { copy.cells[r.index].source = r.area.value; copy.cells[r.index].outputs = []; copy.cells[r.index].execution_count = null; }
        const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(copy, null, 1)], { type: 'application/x-ipynb+json' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      } },
    ], 'Edits are saved in this browser'));
  }
  root.appendChild(cellsBox);
}

// ------------------------------------------------------------------ Entry points

function landing() {
  const python = [['Python foundations', 'assignment_question.ipynb', 'assignment_solution.ipynb'], ['Lists', 'list_Assignment.ipynb', 'list_assignment_solution.ipynb'],
    ['Tuples', 'tuple_assignment.ipynb', 'tuple_assignment_solution.ipynb'], ['Control flow', 'assignments-.ipynb', 'assignment_solutions.ipynb']];
  const spark = [['Day 12: DataFrames and Zillacode drills', 'zillacode_prep_day12.ipynb'], ['Day 13: plans, pruning and measuring', 'zillacode_prep_day13.ipynb'],
    ['Days 14–15: joins, skew, layout and caching', 'zillacode_prep_day14_15.ipynb'], ['Empty PySpark sandbox', 'pyspark_sandbox.ipynb']];
  const nbLink = file => '/workspace.html?notebook=' + encodeURIComponent('/interview-assets/telegram/' + file);
  root.innerHTML = `<div class="ws-grid">
    <section class="ws-card"><h2>SQL</h2><p>Real PostgreSQL running in this page.</p><ul>
      <li><a href="?sql=telegram">Telegram SQL exercises and banking BI data</a> <span class="ws-hint">schemas interview_sql and interview_bi</span></li>
      <li><a href="?q=real%3Anorthbank-stage1%3AT1">NorthBank Stage 1, tasks T1–T10</a> <span class="ws-hint">sample of the dataset</span></li>
      <li><a href="?sql=scratch">Empty database</a> <span class="ws-hint">for your own tables</span></li></ul></section>
    <section class="ws-card"><h2>Python</h2><p>Python 3.14 with pandas and numpy, running in this page.</p><ul>
      <li><a href="?python">Empty Python editor</a></li>
      <li><a href="?python&files=bi">Python with the banking CSV files</a></li>
      ${python.map(([title, q, s]) => `<li>${title}: <a href="${nbLink(q)}">questions</a> · <a href="${nbLink(s)}">solutions</a></li>`).join('')}</ul></section>
    <section class="ws-card"><h2>PySpark</h2><p>The PySpark DataFrame API runs in this page on SQLFrame (DuckDB). Plans, partitions and the Spark UI need real Spark: each notebook also opens in Google Colab, where the first cell installs Java 17 and PySpark 4.2.</p><ul>
      ${spark.map(([title, file]) => `<li><a href="/workspace.html?notebook=${encodeURIComponent('/spark-lab/notebooks/' + file)}">${title}</a> · <a href="${OnlineRuntime.colabUrl('/spark-lab/notebooks/' + file)}" target="_blank" rel="noopener">Colab ↗</a></li>`).join('')}</ul></section>
    <section class="ws-card"><h2>DAX</h2><p>Power BI Desktop runs only on Windows. Practise DAX queries online at <a href="https://dax.do/" target="_blank" rel="noopener">dax.do ↗</a>, and explore the banking data with SQL or pandas here.</p></section>
  </div>`;
}

const LAB_STARTERS = {
  sql: topic => `-- Work exercise: ${topic}\n-- This database is yours: create the tables you need, add test rows, then write the query.\n-- Practice data is loaded too: interview_sql (customer_orders, emp, …) and interview_bi (card_transactions, loans, …).\n\nCREATE TABLE orders (order_id int, customer_id int, order_date date, amount numeric(10,2));\nINSERT INTO orders VALUES (1, 1, '2025-01-01', 10.00), (2, 1, '2025-01-01', 5.00), (3, 2, '2025-01-02', 7.50);\n\nSELECT * FROM orders;\n`,
  python: topic => `# Work exercise: ${topic}\n# Write the implementation and a few tests here. Files you write live in this browser session.\n\n`,
  spark: topic => `# Work exercise: ${topic}\n# The PySpark DataFrame API, running in your browser on SQLFrame (DuckDB).\nfrom pyspark.sql import SparkSession, functions as F, Window as W\n\nspark = SparkSession.builder.getOrCreate()\nevents = spark.createDataFrame([\n    {"user_id": 1, "event": "view", "amount": 0.0},\n    {"user_id": 1, "event": "buy", "amount": 25.5},\n    {"user_id": 2, "event": "view", "amount": 0.0},\n])\nevents.groupBy("user_id").agg(F.sum("amount").alias("spent")).show()\n`,
};

async function realQuestion(id) {
  const [, setId, qId] = id.split(':');
  const data = await getJson('/api/interview-questions');
  const set = (data.sets || []).find(s => s.id === setId);
  const q = set && set.questions.find(x => x.id === qId);
  if (!q) throw new Error('This question no longer exists.');
  if (set.id === 'northbank-stage1') return northbankWorkspace(set, q.id);
  const links = (set.downloads || []).map(d => ({ title: d.title.replace(/\.ipynb$/, '').replace(/[_+-]+/g, ' ').trim() + ' (online)', url: OnlineRuntime.resourceUrl(d.url) })).filter(l => l.url);
  setHeading(q.title, `${set.title} · ${q.id}`);
  if (set.track === 'sql') {
    const table = (q.body.match(/create table\s+(\w+)/i) || [])[1];
    return sqlWorkspace({ key: id, datasets: ['telegram'], setup: 'SET search_path = interview_sql, public;', schemas: ['interview_sql'],
      starter: `-- ${q.title}\n-- The tables are loaded in schema interview_sql.\n\nselect * from ${table || 'icc_world_cup'};\n`,
      question: questionCard({ title: 'Question', body: q.body, image: q.image, solution: q.solution }),
      solution: q.solution, solutionSetup: 'SET search_path = interview_sql, public;\n' });
  }
  if (set.track === 'bi') {
    root.appendChild(el('p', { class: 'ws-hint' }, 'Power BI Desktop runs only on Windows, so explore and clean the data here with SQL, or <a href="?python&files=bi">with pandas</a>. Practise DAX at <a href="https://dax.do/" target="_blank" rel="noopener">dax.do ↗</a>.'));
    return sqlWorkspace({ key: id, datasets: ['telegram'], setup: 'SET search_path = interview_bi, public;', schemas: ['interview_bi'],
      starter: `-- ${q.title}\n-- The five datasets are loaded in schema interview_bi.\n\nselect * from card_transactions limit 20;\n`,
      question: questionCard({ title: 'Task', body: q.body, open: false }) });
  }
  return pythonWorkspace({ key: id, starter: `# ${q.title}\n\n`, question: questionCard({ title: 'Question', body: q.body, links }) });
}

async function labQuestion(id) {
  const catalog = await getJson('/api/preparation-catalog');
  const problem = catalog.problems.find(p => p.id === id);
  const skill = problem && catalog.skills.find(s => s.id === problem.topic);
  if (!problem || !skill) throw new Error('This work exercise no longer exists.');
  setHeading(problem.title, `${skill.area} · work exercise`);
  const question = questionCard({ title: 'Exercise', body: problem.body, links: (skill.resources || []).filter(r => /^https?:/.test(r.url)).map(r => ({ title: r.title + ' ↗', url: r.url, external: true })) });
  if (OnlineRuntime.SPARK_AREAS.has(skill.area)) {
    root.appendChild(sparkNote(OnlineRuntime.colabUrl('/spark-lab/notebooks/pyspark_sandbox.ipynb')));
    return pythonWorkspace({ key: id, starter: LAB_STARTERS.spark(skill.title), question, spark: true });
  }
  if (OnlineRuntime.SQL_AREAS.has(skill.area)) {
    return sqlWorkspace({ key: id, datasets: ['telegram', 'scratch'], setup: 'SET search_path = public, interview_sql, interview_bi;', schemas: ['public', 'interview_sql', 'interview_bi'], starter: LAB_STARTERS.sql(skill.title), question });
  }
  return pythonWorkspace({ key: id, starter: LAB_STARTERS.python(skill.title), question });
}

async function main() {
  const q = params.get('q');
  if (q && /^real:[\w-]+:[\w-]+$/.test(q)) return realQuestion(q);
  if (q && /^lab:[\w-]+$/.test(q)) return labQuestion(q);
  if (params.get('notebook')) return notebookWorkspace(params.get('notebook'));
  const sql = params.get('sql');
  if (sql === 'northbank') {
    const data = await getJson('/api/interview-questions');
    return northbankWorkspace(data.sets.find(s => s.id === 'northbank-stage1'), 'T1');
  }
  if (sql === 'telegram') {
    setHeading('SQL · Telegram exercises and banking data', 'PostgreSQL in your browser with schemas interview_sql (four exercises) and interview_bi (banking BI datasets).');
    return sqlWorkspace({ key: 'sql:telegram', datasets: ['telegram'], setup: 'SET search_path = interview_sql, interview_bi, public;', schemas: ['interview_sql', 'interview_bi'],
      starter: '-- interview_sql: icc_world_cup, emp, customer_orders, entries\n-- interview_bi: card_transactions, card_info, loans, currency, customers\n\nselect * from icc_world_cup;\n' });
  }
  if (sql === 'scratch') {
    setHeading('SQL · empty database', 'PostgreSQL in your browser. Tables live until you close or reload the page.');
    return sqlWorkspace({ key: 'sql:scratch', datasets: ['scratch'], setup: '', schemas: ['public', 'work'],
      starter: 'CREATE TABLE t (id int PRIMARY KEY, name text);\nINSERT INTO t VALUES (1, \'a\'), (2, \'b\');\n\nSELECT * FROM t;\n' });
  }
  if (params.has('python')) {
    const bi = params.get('files') === 'bi';
    setHeading(bi ? 'Python · banking CSV files' : 'Python', 'Python 3.14 in your browser. pandas and numpy load automatically when you import them.');
    return pythonWorkspace({ key: bi ? 'python:bi' : 'python:scratch', files: bi ? BI_FILES : null,
      starter: bi ? "import pandas as pd\n\ncards = pd.read_csv('card_transactions.csv', parse_dates=['transaction_timestamp'])\ncards.head()\n" : "print('Hello, World!')\n" });
  }
  landing();
}

main().catch(error => {
  root.innerHTML = `<div class="ws-error">${escapeHtml(error.message)}</div><p><a href="/workspace.html">Open the workspace home</a></p>`;
});
