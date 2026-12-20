'use strict';
// Problem sets for the in-site player (/workspace.html?set=<id>): each set opens with its own
// documents (README, DATASET.md, TASKS.md, verbatim where the assignment has them), then gives the
// tasks one at a time with an editor and checks that run in the browser. Built from the course's
// own files, so the player never drifts from the downloads.
//
// No answers go in. The exceptions are the Telegram SQL questions' supplied solutions, which the
// question API already serves and the player uses only for "Check against the solution".
const fs = require('fs');
const path = require('path');
const DeadlinePlan = require('../public/deadline-plan.js');

const ROOT = path.join(__dirname, '..');
const text = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const json = rel => JSON.parse(text(rel));

// ------------------------------------------------------------------ ShipFast Week 2 (Python kit)
function shipfast() {
  const kit = json('public/projects/shipfast-week2.json');
  const project = DeadlinePlan.PROJECTS.find(p => p.id === 'shipfast-week2');
  const tasks = project.tasks.filter(t => /^t\d+$/.test(t.id)).map(t => ({
    id: t.id, code: t.code, title: t.title, points: t.points, file: t.module,
    parts: kit.tasks[t.id] || [],
    local: t.id === 't9' ? 'T9 needs a PostgreSQL server, and there is none in a browser. Write load.py here (the check imports it), then test the upsert on your computer: `docker compose up -d` in the kit folder.' : '',
  }));
  return {
    id: 'shipfast-week2', kind: 'python-kit', title: project.title, short: project.short, source: project.source,
    summary: `${tasks.length} tasks · ${tasks.reduce((n, t) => n + t.points, 0)} points · due ${project.dueText}`,
    docs: kit.docs.map(d => ({ id: d.id, title: d.title, markdown: d.markdown })),
    tasks,
    files: Object.entries(kit.files).filter(([name]) => name !== 'shipfast/__init__.py').map(([name, starter]) => ({ name, starter })),
    kit: { zip: kit.zip.url, folder: kit.zip.folder, bytes: kit.zip.bytes, harness: '/problem-sets/shipfast-week2/harness.py' },
    deadline: { project: project.id, due: project.due },
    storage: 'shipfast:',
    howItRuns: 'Python runs inside this page (Pyodide, with pandas). The starter kit is unpacked into the page\'s own file system, and your files replace its stubs on every run. **Run checks** runs the public tests plus practice checks built from the examples and rules in DATASET.md and TASKS.md, and from the numbers TASKS.md gives for the public data. The T7 and T10 checks talk to the kit\'s own mock API (mock_api/server.py, unchanged), answering inside the page. The mentor grades with many more hidden tests on a different dataset, so passing here is a good sign, not a score.',
  };
}

// ------------------------------------------------------------------ NorthBank Stage 1 (SQL files)
const NB = 'interview/northbank-stage1';
const NB_FILES = { T7: ['task07a', 'task07b'] };
const nbFiles = id => NB_FILES[id] || ['task' + String(id.slice(1)).padStart(2, '0')];

// "Expected output" tables and their row order, per task file, from TASKS.md.
function northbankExpected(tasksMd) {
  const out = {};
  const sections = tasksMd.split(/^## /m).slice(1);
  for (const section of sections) {
    const id = (section.match(/^(T\d+)\b/) || [])[1];
    if (!id) continue;
    const files = nbFiles(id);
    const tables = [];
    const lines = section.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!/^\|\s*column\s*\|\s*type\s*\|/.test(lines[i])) continue;
      const columns = [];
      for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
        const cells = lines[j].split('|').slice(1, -1).map(c => c.trim());
        columns.push({ name: cells[0].replace(/`/g, ''), type: cells[1], sqlType: (cells[1].match(/^(\w+\[\]|char\(\d+\)|\w+)/) || [])[1] });
      }
      // The order clause is in the paragraph before the table, or ("Order by `x`.") after it.
      const before = lines.slice(Math.max(0, i - 4), i).join(' ');
      let after = '';
      for (let j = i + 2 + columns.length; j < Math.min(lines.length, i + 6 + columns.length); j++) after += ' ' + lines[j];
      const order = (before.match(/ordered by `([^`]+)`/i) || after.match(/Order by `([^`]+)`/) || [])[1] || '';
      const rows = Number((before.match(/(\d+) rows/) || [])[1]) || null;
      tables.push({ columns, order: order.split(',').map(s => s.trim()).filter(Boolean).map(s => ({ column: s.replace(/\s+(asc|desc)$/i, ''), desc: /\sdesc$/i.test(s) })), rows });
    }
    files.forEach((file, k) => { if (tables[k]) out[file] = tables[k]; });
  }
  return out;
}

function northbank(questionSet) {
  const tasksMd = text(`${NB}/TASKS.md`);
  const expected = northbankExpected(tasksMd);
  const manifest = json('public/datasets/northbank-sample/manifest.json');
  const facts = {
    task01: { rows: 6, counts: manifest.t1_issue_rows_in_sample, view: 'work.clean_transactions' },
    task04: { rows: manifest.t4_breaks_in_sample },
    task10: { rows: 100 },
  };
  const tasks = questionSet.questions.map(q => ({
    id: q.id.toLowerCase(), code: q.id, title: q.title, body: q.body,
    files: nbFiles(q.id).map(name => ({ name, starter: text(`${NB}/submission/${name}.sql`), expected: expected[name] || null, facts: facts[name] || null })),
  }));
  return {
    id: 'northbank-stage1', kind: 'sql-files', title: 'NorthBank Stage 1 · Advanced SQL', short: 'NorthBank Stage 1', source: 'Real assessment',
    summary: `${tasks.length} tasks · 11 files · PostgreSQL in your browser`,
    docs: [['readme', 'README.md'], ['dataset', 'DATASET.md'], ['tasks', 'TASKS.md']].map(([id, title]) => ({ id, title, markdown: text(`${NB}/${title}`) })),
    tasks,
    sample: { rows: manifest.rows, note: manifest.caveat },
    storage: 'northbank:',
    howItRuns: `PostgreSQL runs inside this page (PGlite) with a verbatim sample of the dataset: ${manifest.rows.customers.toLocaleString('en-US')} customers and ${manifest.rows.transactions.toLocaleString('en-US')} transactions, every sampled account with its full history. The session runs as role \`intern\` with \`search_path = work, nb, public\`, and \`nb\` is read-only, as for the grader. **Run checks** runs your file twice (it must be re-runnable) and checks the columns, their types and the row order against TASKS.md, plus the numbers known for this sample: T1's six counts, T4's 13 breaks and T10's 100 rows. Files run in one session, in order, like the grader: T2–T10 need the view from task01.`,
  };
}

// ------------------------------------------------------------------ Telegram sets
const TRACK_KIND = { sql: 'sql', py: 'python', bi: 'sql' };
function telegram(set) {
  const kind = TRACK_KIND[set.track] || 'python';
  const about = [`**${set.title}**`, set.intro, set.data ? `**Data.** ${set.data}` : ''].filter(Boolean).join('\n\n');
  const docs = [{ id: 'about', title: 'About', markdown: about }];
  if (set.reference?.length) docs.push({ id: 'data', title: set.track === 'bi' ? 'The five datasets' : 'Reference', markdown: set.reference.map(r => `### ${r.title}\n\n${r.body}`).join('\n\n') });
  docs.push({ id: 'tasks', title: 'All tasks', markdown: set.questions.map(q => `- **${q.id}** · ${q.title.replace(/\s+/g, ' ')}`).join('\n') });
  const sqlTelegram = set.id === 'telegram-sql';
  return {
    id: set.id, kind, title: set.title, short: set.title.split(':')[0], source: 'Telegram exercises',
    summary: `${set.questions.length} tasks · ${kind === 'sql' ? 'PostgreSQL' : 'Python'} in your browser`,
    docs,
    tasks: set.questions.map(q => ({
      id: q.id.toLowerCase(), code: q.id, title: q.title.replace(/\s+/g, ' '), body: q.body,
      image: q.image || null, solution: sqlTelegram ? q.solution || null : null,
    })),
    schema: set.track === 'bi' ? 'interview_bi' : set.track === 'sql' ? 'interview_sql' : null,
    storage: `real:${set.id}:`,
    howItRuns: kind === 'sql'
      ? (sqlTelegram
        ? 'PostgreSQL runs inside this page with the four supplied tables in schema `interview_sql`. **Run checks** compares your rows with the supplied solution (row order included); **Run** shows your result.'
        : 'PostgreSQL runs inside this page with the five banking datasets in schema `interview_bi`. Power BI and DAX need Windows, so here you explore and clean the data with SQL. There is no single right answer: **Run** shows your result, and you mark a task solved yourself.')
      : 'Python runs inside this page. **Run** executes your code; `input()` reads the lines in the input box, one per call. These exercises have no hidden tests: compare with what the task asks and mark it solved yourself.',
  };
}

// ------------------------------------------------------------------ catalogue
let cache = null;
function build() {
  const sets = [shipfast()];
  let questions = { sets: [] };
  try { questions = json('data/interview-questions.json'); } catch { /* no interview data: ShipFast only */ }
  for (const set of questions.sets || []) {
    if (!set.questions?.length) continue;
    // One set whose files are missing (an image built without them) must not take the others down.
    try { sets.push(set.id === 'northbank-stage1' ? northbank(set) : telegram(set)); }
    catch (error) { console.error(`Problem set ${set.id} skipped: ${error.message}`); }
  }
  return sets;
}
function all() { return (cache ||= build()); }
function list() {
  return all().map(s => ({ id: s.id, kind: s.kind, title: s.title, short: s.short, source: s.source, summary: s.summary, tasks: s.tasks.map(t => ({ id: t.id, code: t.code, title: t.title })) }));
}
function get(id) { return all().find(s => s.id === id) || null; }

module.exports = { list, get, all, northbankExpected };
