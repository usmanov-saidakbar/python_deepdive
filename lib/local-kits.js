'use strict';
// Download kits for the Local exercises page: every exercise you solve on your own computer
// (topic exercises, reviewed projects, interview task sets) as a ZIP with its full task text,
// starter files and the data it needs. Built on request from the course's own files, so a
// kit never drifts from the page. No answers go in: solution notebooks, solution files and
// the SQL questions' reference solutions stay out.
//
// Every ZIP unpacks into one local-exercises/ folder: shared datasets under datasets/, one
// folder per exercise (topics/, projects/, interview/). Several single downloads merge into
// the same layout as the all-in-one ZIP.
const fs = require('fs');
const path = require('path');
const { entry, archive } = require('./zip-writer');
const { projects, rubric } = require('./competence-bank');

const ROOT = path.join(__dirname, '..');
const TOP = 'local-exercises';
const LEVELS = { 1: 'Junior', 2: 'Middle', 3: 'Strong Middle' };
const PSQL = 'docker compose exec -w /work db psql -U de -d de';
const PSQL_HOST = 'psql postgresql://de:de@localhost:5433/de';
const REPO = 'https://github.com/usmanov-saidakbar/python_deepdive';

const read = rel => fs.readFileSync(path.join(ROOT, rel));
const text = rel => read(rel).toString('utf8');
const json = rel => JSON.parse(text(rel));

// ------------------------------------------------------------------ datasets
const PRACTICE_TABLES = ['card_transactions', 'card_info', 'loans', 'currency', 'customers'];
const NORTHBANK_TABLES = ['customers', 'accounts', 'merchants', 'transactions', 'fx_rates', 'balance_snapshots', 'aml_alerts'];

const DATASETS = {
  practice: {
    title: 'Practice database',
    summary: 'schema `interview_sql` (`icc_world_cup`, `emp`, `customer_orders`, `entries`) and schema `interview_bi` (`card_transactions`, `card_info`, `loans`, `currency`, `customers`). The CSV files and `Technical-Task.xlsx` are in the same folder for pandas or Power BI.',
    files: () => [
      ['datasets/practice/README.md', practiceReadme()],
      ['datasets/practice/load.sql', practiceLoad()],
      ...PRACTICE_TABLES.map(t => [`datasets/practice/${t}.csv`, read(`interview/telegram/${t}.csv`)]),
      ['datasets/practice/Technical-Task.xlsx', read('public/interview-assets/telegram/Technical-Task.xlsx')],
    ],
  },
  northbank: {
    title: 'NorthBank sample',
    summary: 'a verbatim sample of the NorthBank Stage 1 dataset in schema `nb` (every row of 1 in 20 customers, all anomaly types kept), plus its rulebook `DATASET.md` and `TASKS.md`. Create your own tables, views and indexes in schema `work`.',
    files: () => [
      ['datasets/northbank/README.md', northbankReadme()],
      ['datasets/northbank/load.sql', northbankLoad()],
      ['datasets/northbank/00_schema.sql', read('public/datasets/northbank-sample/schema.sql')],
      ['datasets/northbank/manifest.json', read('public/datasets/northbank-sample/manifest.json')],
      ['datasets/northbank/DATASET.md', read('interview/northbank-stage1/DATASET.md')],
      ['datasets/northbank/TASKS.md', read('interview/northbank-stage1/TASKS.md')],
      ...NORTHBANK_TABLES.map(t => [`datasets/northbank/${t}.csv.gz`, read(`public/datasets/northbank-sample/${t}.csv.gz`)]),
    ],
  },
};

function practiceLoad() {
  const seed = text('public/datasets/telegram/seed.sql');
  let copies = 0;
  const body = seed.replace(/^COPY (\w+) FROM '\/seed\/telegram\/([\w.-]+)' WITH \(FORMAT csv, HEADER true\);[ \t]*$/gm, (_, table, file) => {
    copies++;
    return `\\copy ${table} FROM 'datasets/practice/${file}' WITH (FORMAT csv, HEADER true)`;
  });
  if (copies !== PRACTICE_TABLES.length) throw new Error(`seed.sql: expected ${PRACTICE_TABLES.length} COPY lines, found ${copies}`);
  return `-- Practice data for the SQL exercises: schema interview_sql (icc_world_cup, emp,
-- customer_orders, entries) and schema interview_bi (the five banking tables).
-- The same seed the site's online PostgreSQL runs. Running it again starts both schemas afresh.
--
-- Run it from the local-exercises folder: the \\copy paths below are relative to it.
--   ${PSQL} -f datasets/practice/load.sql
--   or, with psql installed: ${PSQL_HOST} -f datasets/practice/load.sql
\\set ON_ERROR_STOP on
SET client_min_messages = warning;
DROP SCHEMA IF EXISTS interview_sql CASCADE;
DROP SCHEMA IF EXISTS interview_bi CASCADE;

${body.trim()}

\\echo 'Practice data loaded: schemas interview_sql and interview_bi.'
`;
}

function practiceReadme() {
  const ref = interviewSets().find(s => s.id === 'telegram-banking-bi')?.reference || [];
  return `# Practice database

Used by the SQL, data quality, BI and modelling exercises.

| Schema | Tables |
|---|---|
| \`interview_sql\` | \`icc_world_cup\`, \`emp\`, \`customer_orders\`, \`entries\` (small tables from the SQL interview exercises) |
| \`interview_bi\` | \`card_transactions\`, \`card_info\`, \`loans\`, \`currency\`, \`customers\` (the banking assessment data) |

Load it from the \`local-exercises\` folder after \`docker compose up -d\`:

    ${PSQL} -f datasets/practice/load.sql

\`load.sql\` drops and recreates both schemas, so run it again whenever you want clean data.

## The banking files

The same five tables as CSV, for pandas, plus the original workbook \`Technical-Task.xlsx\`
(the assessment text is in its first sheet).

${ref.map(r => `- **${r.title}**: ${r.body}`).join('\n')}
`;
}

function northbankLoad() {
  return `-- NorthBank Stage 1: a verbatim sample of the public dataset in schema nb, and an empty
-- schema work for your own objects. See README.md in this folder for what the sample keeps.
-- Running it again reloads nb (TRUNCATE + load); your objects in work are kept.
--
-- Run it from the local-exercises folder: the \\copy paths below are relative to it.
--   ${PSQL} -f datasets/northbank/load.sql
--   or, with psql and gzip installed: ${PSQL_HOST} -f datasets/northbank/load.sql
\\set ON_ERROR_STOP on
SET client_min_messages = warning;
\\ir 00_schema.sql
TRUNCATE ${NORTHBANK_TABLES.slice().reverse().map(t => 'nb.' + t).join(', ')};
${NORTHBANK_TABLES.map(t => `\\copy nb.${t} FROM PROGRAM 'gzip -dc datasets/northbank/${t}.csv.gz' WITH (FORMAT csv, HEADER true)`).join('\n')}
CREATE SCHEMA IF NOT EXISTS work;
ANALYZE;
\\echo 'NorthBank sample loaded. Start your session with: SET search_path = work, nb, public;'
SELECT 'transactions' AS table_name, count(*) AS row_count FROM nb.transactions
UNION ALL SELECT 'accounts', count(*) FROM nb.accounts
UNION ALL SELECT 'customers', count(*) FROM nb.customers;
`;
}

function northbankReadme() {
  const m = json('public/datasets/northbank-sample/manifest.json');
  return `# NorthBank sample

A verbatim sample of the NorthBank Stage 1 dataset, small enough for a laptop:
${Object.entries(m.rows).map(([t, n]) => `\`nb.${t}\` ${n.toLocaleString('en-US')} rows`).join(', ')}.

Rule: ${m.rule}. Every sampled customer keeps all of their rows, all five AML chains are
complete, and every reconciliation break and data-quality issue type is included
(\`manifest.json\` lists the counts). Numbers differ from the full 2.78 million-transaction
dataset; the NorthBank grader uses hidden data anyway, so write from the rules in \`DATASET.md\`.

Load it from the \`local-exercises\` folder after \`docker compose up -d\`:

    ${PSQL} -f datasets/northbank/load.sql

Then, in every session:

    SET search_path = work, nb, public;

Treat \`nb\` as read-only and create your tables, views and indexes in \`work\`, as the
assignment requires.

The full dataset (6 chunks, about 128 MB) is in the course repository:
${REPO}/tree/main/interview/northbank-stage1/dataset
`;
}

// ------------------------------------------------------------------ helpers
// "Do A. Test B; record C." -> ["Do A.", "Test B.", "Record C."]
function checklist(task) {
  return String(task || '').split(/(?<=\.)\s+(?=[A-Z])|;\s+/).map(s => s.trim()).filter(Boolean)
    .map(s => s[0].toUpperCase() + s.slice(1)).map(s => /[.?!]$/.test(s) ? s : s + '.');
}

function wrap(textValue, width = 88, prefix = '') {
  const lines = [];
  let line = '';
  for (const word of String(textValue).split(/\s+/).filter(Boolean)) {
    if (line && (prefix + line + ' ' + word).length > width) { lines.push(prefix + line); line = word; }
    else line = line ? line + ' ' + word : word;
  }
  if (line) lines.push(prefix + line);
  return lines.join('\n');
}

const table = rows => ['| File | What it is |', '|---|---|', ...rows.map(([f, what]) => `| \`${f}\` | ${what} |`)].join('\n');

const SETUP = {
  python: kit => `Python 3.12 or newer. From this folder:

    python3 -m venv .venv
    source .venv/bin/activate          # Windows: .venv\\Scripts\\activate
    pip install -r requirements.txt
    python -m pytest -q

Write the code in \`exercise.py\` and the tests in \`test_exercise.py\`. The one test there
fails on purpose until you replace it with real ones.`,
  spark: () => `PySpark 4 needs Java 17 (or 21) and Python 3.10 or newer. From this folder:

    python3 -m venv .venv
    source .venv/bin/activate          # Windows: .venv\\Scripts\\activate
    pip install -r requirements.txt
    python exercise.py

A notebook in this folder opens in Jupyter or VS Code (\`pip install notebook\`, then
\`jupyter notebook\`), or in Google Colab, where its first cell installs Java and PySpark.
The Spark UI is at http://localhost:4040 while a session runs.`,
  sql: kit => `PostgreSQL 16 with the data loaded: see \`README.md\` at the top of the \`local-exercises\`
folder. In short, from the \`local-exercises\` folder:

    docker compose up -d
${kit.data.map(d => `    ${PSQL} -f datasets/${d}/load.sql`).join('\n')}
    ${PSQL} -f ${kit.folder}/answer.sql

With psql installed on your computer you can use \`${PSQL_HOST}\` instead of the
\`docker compose exec …\` part. Write your queries in \`answer.sql\`.`,
  written: () => `Write your answer in \`ANSWER.md\`: there is one heading per checklist item. Keep it short
enough to explain out loud in a few minutes, and state your assumptions.`,
  shell: kit => `Any Unix shell (macOS, Linux, or Git Bash / WSL on Windows). Finish \`check_csv.sh\` and try
it on the practice files, from this folder:

    bash check_csv.sh ../../datasets/practice/loans.csv
    bash check_csv.sh missing.csv          # must fail with a clear message`,
};

// What each topic exercise is solved with. Skills not listed here go by area.
const KINDS = {
  'python-iterators': { starters: ['python'], extras: ['events'] },
  storage: { starters: ['python'], data: ['practice'], pip: ['pandas', 'pyarrow'] },
  'sql-plans': { starters: ['sql'], data: ['northbank'] },
  'sql-temporal': { starters: ['sql'], data: ['northbank'] },
  'sql-recursion': { starters: ['sql'], data: ['northbank'] },
  'data-modeling': { starters: ['written'], data: ['practice'] },
  'dbt-models': { starters: ['written'], data: ['practice'] },
  'bi-basics': { starters: ['written', 'sql'], data: ['practice'] },
  'bi-dax': { starters: ['written', 'sql'], data: ['practice'] },
  'spark-streaming': { starters: ['spark'] },
  security: { starters: ['written', 'sql'], data: ['practice'] },
  'shell-git': { starters: ['shell', 'written'], data: ['practice'] },
};
function kindOf(skill) {
  const own = KINDS[skill.id];
  const byArea = ['Python', 'Advanced Python'].includes(skill.area) ? { starters: ['python'] }
    : ['SQL', 'Data quality'].includes(skill.area) ? { starters: ['sql'], data: ['practice'] }
    : skill.area === 'PySpark' ? { starters: ['spark'] }
    : { starters: ['written'] };
  return { data: [], extras: [], pip: [], ...(own || byArea) };
}

// ------------------------------------------------------------------ topic exercises
let catalogCache = null, setsCache = null;
const catalog = () => catalogCache || (catalogCache = json('data/preparation-catalog.json'));
const interviewSets = () => setsCache || (setsCache = json('data/interview-questions.json').sets || []);

function topicKit(skill) {
  const kind = kindOf(skill), folder = `topics/${skill.id}`, items = checklist(skill.exercise);
  const kit = { id: 'topic-' + skill.id, title: skill.title, folder, group: 'topic', data: kind.data, files: [] };
  const add = (name, data, what, mode) => { kit.files.push([`${folder}/${name}`, data, mode]); if (what) rows.push([name, what]); };
  const rows = [['README.md', 'this file: the task, checklist, setup and what to read']];
  const notebooks = (skill.resources || []).filter(r => /^\/spark-lab\/notebooks\/[\w.-]+\.ipynb$/.test(r.url));
  const docs = (skill.resources || []).filter(r => /^https?:/.test(r.url));
  const searchPath = kind.data.includes('northbank') ? 'work, nb, public' : 'public, interview_sql, interview_bi';

  for (const starter of kind.starters) {
    if (starter === 'python') {
      add('exercise.py', `"""${skill.title}.\n\n${wrap(skill.exercise)}\n\nWrite your solution here and your tests in test_exercise.py, then run\n    python -m pytest -q\nfrom this folder. README.md has the checklist and the documentation to read first.\n"""\n`, 'your solution');
      add('test_exercise.py', `"""Tests for: ${skill.title}.\n\nThe task asks you to cover:\n${items.map(i => wrap(i, 86, '  ').replace(/^  /, '- ')).join('\n')}\n"""\nimport exercise  # noqa: F401  (your code in exercise.py)\n\n\ndef test_replace_me():\n    # Fails on purpose: replace it with real tests for the cases above.\n    raise AssertionError("write your first test")\n`, 'your tests (pytest)');
      add('requirements.txt', ['pytest', ...kind.pip].join('\n') + '\n', 'what to install: `pip install -r requirements.txt`');
    }
    if (starter === 'spark') {
      add('exercise.py', `"""${skill.title}.\n\n${wrap(skill.exercise)}\n\nRun it from this folder with:  python exercise.py\n"""\nfrom pyspark.sql import SparkSession, functions as F  # noqa: F401\n\nspark = SparkSession.builder.master("local[*]").appName("${skill.id}").getOrCreate()\n\n# Your code here.\n\nspark.stop()\n`, 'your PySpark script');
      add('requirements.txt', 'pyspark>=4.0\n', 'what to install: `pip install -r requirements.txt`');
      for (const nb of notebooks) add(path.basename(nb.url), read('public' + nb.url), 'the lab notebook this exercise uses');
    }
    if (starter === 'sql') {
      add('answer.sql', `-- ${skill.title}\n--\n${wrap(skill.exercise, 88, '-- ')}\n--\n-- Run from the local-exercises folder (its README.md starts PostgreSQL and loads the data):\n--   ${PSQL} -f ${folder}/answer.sql\n\nSET search_path = ${searchPath};\n\n-- Your queries below.\n`, 'your SQL');
    }
    if (starter === 'written') {
      add('ANSWER.md', `# ${skill.title}: my answer\n\n> ${skill.exercise}\n\n${items.map((item, i) => `## ${i + 1}. ${item.replace(/\.$/, '')}\n\n`).join('')}## Assumptions and open questions\n\n## What I read\n`, 'your written answer, one heading per checklist item');
    }
    if (starter === 'shell') {
      add('check_csv.sh', `#!/usr/bin/env bash\n# ${skill.title}\n#\n${wrap(skill.exercise, 88, '# ')}\n#\n# Usage: bash check_csv.sh <file.csv>\nset -euo pipefail\n\n# Your checks here: exit non-zero with a clear message when the file is missing or its\n# header is not the one you expect.\necho "check_csv.sh: not written yet" >&2\nexit 1\n`, 'the shell check to finish', 0o755);
    }
  }
  if (kind.extras.includes('events')) {
    add('make_events.py', `"""Writes a large JSONL input for this exercise: one JSON object per line, with about one
malformed line in 1,000 on purpose (cut-off JSON, plain text, empty lines).

    python make_events.py events.jsonl --lines 2000000
"""
import argparse
import json
import random
from datetime import datetime, timedelta, timezone

BROKEN = ['{"event_id": ', "not json at all", "", '{"event_id": 1, "amount": }']


def main() -> None:
    parser = argparse.ArgumentParser(description="Write a JSONL file of events.")
    parser.add_argument("path")
    parser.add_argument("--lines", type=int, default=1_000_000)
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()
    rnd = random.Random(args.seed)
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    with open(args.path, "w", encoding="utf-8") as out:
        for i in range(args.lines):
            if rnd.random() < 0.001:
                out.write(rnd.choice(BROKEN) + "\\n")
                continue
            event = {
                "event_id": i,
                "user_id": rnd.randrange(10_000),
                "type": rnd.choice(["view", "click", "buy"]),
                "amount": round(rnd.uniform(0, 500), 2),
                "ts": (start + timedelta(seconds=i)).isoformat(),
            }
            out.write(json.dumps(event) + "\\n")


if __name__ == "__main__":
    main()
`, 'makes a large JSONL input file with a few malformed lines');
  }

  const lessons = new Map((catalog().lessons || []).map(l => [l.id, l]));
  const lessonList = (skill.lessonIds || []).map(id => lessons.get(id)).filter(Boolean);
  const setup = kind.starters.map(s => SETUP[s](kit)).join('\n\n');
  const readme = `# ${skill.title}

${LEVELS[skill.level] || ''} · ${skill.area} · about ${skill.minutes || 25} minutes · from the Local exercises page

## The exercise

${skill.exercise}

## Checklist

${items.map(i => `- [ ] ${i}`).join('\n')}

## Why it matters at work

${skill.work}

## Be ready to explain

${skill.interview}

## Files

${table(rows)}
${kind.data.length ? `
## Data

${kind.data.map(d => `- \`../../datasets/${d}/\`: ${DATASETS[d].summary}`).join('\n')}
` : ''}
## Set up and run

${setup}

## Read first

${[...docs.map(r => `- [${r.title}](${r.url})`), ...notebooks.map(r => `- \`${path.basename(r.url)}\` in this folder: the lab notebook`)].join('\n') || '- The links on the Local exercises page.'}
${lessonList.length ? `
## Course lessons

${lessonList.map(l => `- ${l.title} (${l.course}, ${l.sectionTitle})`).join('\n')}
` : ''}
## When you are done

Tick **${skill.title}** on the Local exercises page and rate how it went: it comes back for a
re-solve later. No answer is included in this kit. Write it yourself, so you can explain
every line; the Learn with ChatGPT / Claude buttons on the page help when you are stuck.
`;
  kit.files.unshift([`${folder}/README.md`, readme]);
  return kit;
}

// ------------------------------------------------------------------ reviewed projects
const EVIDENCE = [
  ['test-report.md', 'Test report', 'Commands, cases and outcomes.'],
  ['failure-drill.md', 'Failure / recovery drill', 'What failed and how the result was reconciled.'],
  ['performance-report.md', 'Performance report', 'Measured runs, plan/cost and conditions.'],
  ['review-notes.md', 'Review and live change', 'Feedback, tradeoffs and required revisions.'],
];

function projectKit(project, index) {
  const folder = `projects/${index + 1}-${project.id}`;
  const skills = new Map(catalog().skills.map(s => [s.id, s]));
  const before = projects.find(p => project.requires.includes(p.id));
  const data = project.id === 'northbank-defense' ? ['northbank'] : [];
  const files = [];
  for (const [file, title, what] of EVIDENCE) files.push([`${folder}/docs/${file}`, `# ${title}\n\n> ${what} The review form needs at least 80 characters of concrete detail.\n\n`]);
  files.push([`${folder}/docs/decision-record.md`, `# Decision record: <the decision>\n\n## Context and requirements\n\n## Options considered\n\n## Decision and measured tradeoffs\n\n## When to revisit\n`]);
  const readme = `# ${project.title}

Reviewed project ${index + 1} of ${projects.length} · Level checkpoints on the Local exercises page${before ? ` · after “${before.title}”` : ''}

Build it in your own Git repository; this folder holds the brief and templates for the
evidence the review asks for. Nothing here is a solution.

## Deliverables

${project.deliverables.map(d => `- [ ] ${d}`).join('\n')}

## Failure / transfer drill

${project.drill}

## How it is reviewed

Every criterion is critical and scored 0–4. The project passes with at least 3/4 on each
and 85% in total, recorded by an external reviewer (a self-review stays a draft).

${rubric.map(r => `- ${r.title}`).join('\n')}

## What the review form asks for

- Repository / artifact HTTPS URL
- Full Git commit (40 hex characters)
- Reviewer name and review type (self-review draft, or external review recorded)
${EVIDENCE.map(([file, title, what]) => `- ${title}: ${what.toLowerCase().replace(/\.$/, '')} (draft it in \`docs/${file}\`)`).join('\n')}

## Learn first

${project.skills.map(id => `- ${skills.get(id)?.title || id}: the topic kit \`topics/${id}/\``).join('\n')}
${data.length ? `
## Data

${data.map(d => `- \`../../datasets/${d}/\`: ${DATASETS[d].summary}`).join('\n')}
- The full dataset (2.78 million transactions): ${REPO}/tree/main/interview/northbank-stage1/dataset
` : ''}
## Files

${table([['README.md', 'this file'], ...EVIDENCE.map(([file, title]) => [`docs/${file}`, `template: ${title.toLowerCase()}`]), ['docs/decision-record.md', 'template for an architecture decision record']])}
`;
  files.unshift([`${folder}/README.md`, readme]);
  return { id: 'project-' + project.id, title: project.title, folder, group: 'project', data, files };
}

// ------------------------------------------------------------------ interview task sets
const questionList = set => set.questions.map(q => `## ${q.id} · ${q.title}\n\n${q.body.trim()}\n`).join('\n');

function setKit(set) {
  const folder = `interview/${set.id}`;
  const files = [], rows = [['README.md', 'this file: every question in full, setup and how to run']];
  const add = (name, data, what, mode) => { files.push([`${folder}/${name}`, data, mode]); if (what) rows.push([name, what]); };
  let data = [], setup = '', questions = questionList(set);

  if (set.id === 'northbank-stage1') {
    data = ['northbank'];
    const base = 'interview/northbank-stage1';
    add('ASSIGNMENT_README.md', read(`${base}/README.md`), 'the original README: setup, grading and how to submit');
    add('TASKS.md', read(`${base}/TASKS.md`), 'T1–T10, each with its exact expected output');
    add('DATASET.md', read(`${base}/DATASET.md`), 'the tables and the Ledger Rulebook (R1–R12)');
    for (const f of fs.readdirSync(path.join(ROOT, base, 'submission')).sort()) add(`submission/${f}`, read(`${base}/submission/${f}`));
    rows.push(['submission/', 'one file per task to fill in: task01.sql … task10.sql, task07a/b.sql']);
    add('sql/00_schema.sql', read(`${base}/sql/00_schema.sql`), 'the original schema');
    add('sql/01_load.sql', read(`${base}/sql/01_load.sql`), 'the original loader for the full dataset');
    add('docker-compose.yml', read(`${base}/docker-compose.yml`), 'the original stack for the full dataset (port 5432)');
    add('restore_data.sh', read(`${base}/restore_data.sh`), 'rebuilds the full dataset from its chunks', 0o755);
    questions = set.questions.map(q => `- ${q.id} · ${q.title}`).join('\n') + '\n\nThe full statements, with exact expected columns and order, are in `TASKS.md`.';
    setup = `Quickest: the sample in this ZIP. From the \`local-exercises\` folder:

    docker compose up -d
    ${PSQL} -f datasets/northbank/load.sql
    ${PSQL} -c "SET search_path = work, nb, public" -f ${folder}/submission/task01.sql

With the full dataset (2.78 million transactions, about 128 MB): download the six chunks
from ${REPO}/tree/main/interview/northbank-stage1/dataset into a \`dataset/\` folder here,
then run \`./restore_data.sh && docker compose up -d\` in this folder (the original setup on
port 5432, described in \`ASSIGNMENT_README.md\`).

Numbers on the sample differ from the full data. The grader uses hidden data anyway, so
write from the rules.`;
  } else if (set.track === 'sql') {
    data = ['practice'];
    for (const q of set.questions) {
      add(`${q.id.toLowerCase()}.sql`, `-- ${q.id} · ${q.title}\n-- The full question is in README.md. Run from the local-exercises folder:\n--   ${PSQL} -f ${folder}/${q.id.toLowerCase()}.sql\n\nSET search_path = interview_sql, public;\n\n-- Your query below.\n`);
      if (q.image) add(`expected/${path.basename(q.image)}`, read('public' + q.image));
    }
    rows.push([set.questions.map(q => q.id.toLowerCase() + '.sql').join(', '), 'one file per question for your query']);
    if (set.questions.some(q => q.image)) rows.push(['expected/', 'screenshots of the expected output']);
    setup = `PostgreSQL 16 with the practice data, from the \`local-exercises\` folder:

    docker compose up -d
    ${PSQL} -f datasets/practice/load.sql
    ${PSQL} -f ${folder}/${set.questions[0].id.toLowerCase()}.sql

The tables are in schema \`interview_sql\`. Compare your result with the screenshot in
\`expected/\`.`;
  } else if (set.track === 'bi') {
    data = ['practice'];
    add('ANSWER.md', `# ${set.title}: my answers\n\n${set.questions.map(q => `## ${q.id} · ${q.title}\n\n`).join('')}`, 'your answers, one heading per task');
    add('answer.sql', `-- ${set.title}\n-- Explore and clean the data here. Run from the local-exercises folder:\n--   ${PSQL} -f ${folder}/answer.sql\n\nSET search_path = interview_bi, public;\n\nSELECT * FROM card_transactions LIMIT 20;\n`, 'SQL for exploring and cleaning the data');
    setup = `The original workbook is \`../../datasets/practice/Technical-Task.xlsx\`; the five tables are
there as CSV files too. Power BI Desktop runs only on Windows: on a Mac use SQL or pandas, and
practise DAX at https://dax.do/. For SQL, from the \`local-exercises\` folder:

    docker compose up -d
    ${PSQL} -f datasets/practice/load.sql
    ${PSQL} -f ${folder}/answer.sql`;
  } else {
    const notebooks = (set.downloads || []).filter(d => /\.ipynb$/.test(d.url) && !/solution/i.test(d.url + d.title));
    for (const nb of notebooks) add(path.basename(nb.url), read('public' + nb.url), 'the original question notebook: answer in its empty cells');
    setup = `Python 3.12 or newer. Open the notebook in VS Code or Jupyter (\`pip install notebook\`, then
\`jupyter notebook\` in this folder), or answer in a plain \`.py\` file and run it with
\`python3\`.`;
  }

  const readme = `# ${set.title}

${set.intro}

## Questions

${questions}

## Files

${table(rows)}
${data.length ? `
## Data

${data.map(d => `- \`../../datasets/${d}/\`: ${DATASETS[d].summary}`).join('\n')}
` : ''}
## Set up and run

${setup}

## When you are done

Rate each question on the Local exercises page (Interview tasks → this set): it comes back for
a re-solve later. No solutions are included in this kit.
`;
  files.unshift([`${folder}/README.md`, readme]);
  return { id: 'set-' + set.id, title: set.title, folder, group: 'set', data, files };
}

// ------------------------------------------------------------------ the archive
function allKits() {
  const skills = [...catalog().skills].sort((a, b) => a.level - b.level);
  return [...skills.map(topicKit), ...projects.map(projectKit), ...interviewSets().map(setKit)];
}

const COMPOSE = `# PostgreSQL 16 for the SQL exercises in this folder, on port 5433 so it doesn't clash with
# a PostgreSQL you already run. User, password and database are all "de".
#   docker compose up -d
#   docker compose exec -w /work db psql -U de -d de -f datasets/practice/load.sql
# With psql on your computer: psql postgresql://de:de@localhost:5433/de
services:
  db:
    image: postgres:16.4
    environment:
      POSTGRES_DB: de
      POSTGRES_USER: de
      POSTGRES_PASSWORD: de
    ports: ["5433:5432"]
    volumes:
      - .:/work:ro
      - pgdata:/var/lib/postgresql/data
volumes:
  pgdata:
`;

function rootReadme(kits, all) {
  const data = [...new Set(kits.flatMap(k => k.data))];
  const kind = k => k.group === 'topic' ? 'Topic exercise' : k.group === 'project' ? 'Reviewed project' : 'Interview tasks';
  const usesSql = data.length > 0;
  const usesSpark = kits.some(k => k.files.some(([f, d]) => /requirements\.txt$/.test(f) && /pyspark/.test(String(d))));
  return `# Local exercises

${all ? 'Every exercise from the Local exercises page that you solve on your own computer' : `“${kits[0].title}” from the Local exercises page`}:
the full task, starter files and the data. No answers are included: write them yourself, so
you can explain every line. More kits download from the same page and unpack into this folder.

## What's inside

| Folder | Exercise | Kind |
|---|---|---|
${kits.map(k => `| \`${k.folder}/\` | ${k.title} | ${kind(k)} |`).join('\n')}
${data.map(d => `| \`datasets/${d}/\` | ${DATASETS[d].title} | Data |`).join('\n')}

Start with the \`README.md\` in an exercise folder.

## Set up once

**Python** (3.12 or newer): each Python exercise has a \`requirements.txt\`. Make a virtual
environment in its folder: \`python3 -m venv .venv\`, \`source .venv/bin/activate\`
(Windows: \`.venv\\Scripts\\activate\`), then \`pip install -r requirements.txt\`.
${usesSql ? `
**PostgreSQL 16** (SQL exercises): install Docker Desktop, then in this folder:

    docker compose up -d
${data.map(d => `    ${PSQL} -f datasets/${d}/load.sql`).join('\n')}

Each SQL exercise's README shows the command that runs its answer file. With psql installed
you can use \`${PSQL_HOST}\` instead (run it from this folder too: the load scripts use
paths relative to it). \`docker compose down\` stops the database; \`docker compose down -v\` also deletes its data.
` : ''}${usesSpark ? `
**PySpark**: Java 17 (or 21), then \`pip install -r requirements.txt\` in the exercise folder.
` : ''}
## Track your progress

Rate each attempt on the Local exercises page: the exercise comes back for a re-solve later.
`;
}

let datasetEntries = null;
function datasetEntry(d) {
  datasetEntries = datasetEntries || new Map();
  if (!datasetEntries.has(d)) datasetEntries.set(d, DATASETS[d].files().map(([name, data, mode]) => entry(`${TOP}/${name}`, data, mode)));
  return datasetEntries.get(d);
}

function build(kits, all) {
  const data = [...new Set(kits.flatMap(k => k.data))].sort();
  const entries = [entry(`${TOP}/README.md`, rootReadme(kits, all))];
  if (data.length) entries.push(entry(`${TOP}/docker-compose.yml`, COMPOSE));
  for (const d of data) entries.push(...datasetEntry(d));
  for (const k of kits) for (const [name, body, mode] of k.files) entries.push(entry(`${TOP}/${name}`, body, mode));
  return archive(entries);
}

// The ZIP for one kit id ('topic-<skill>', 'project-<id>', 'set-<id>') or 'all'; null if unknown.
function zip(id) {
  const kits = allKits();
  if (id === 'all') return build(kits, true);
  const kit = kits.find(k => k.id === id);
  return kit ? build([kit], false) : null;
}

// Served at /downloads/kits/<id>.zip; saved as <id>.zip, or local-exercises.zip for everything.
const url = id => `/downloads/kits/${id}.zip`;
const fileName = id => (id === 'all' ? TOP : id) + '.zip';

// Ids, titles and sizes, for the page's download buttons. Sizes need a build, so it's kept.
let indexCache = null;
function index() {
  if (indexCache) return indexCache;
  const kits = allKits().map(k => ({ id: k.id, title: k.title, folder: k.folder, url: url(k.id), bytes: build([k], false).length }));
  indexCache = { kits, all: { id: 'all', url: url('all'), bytes: zip('all').length } };
  return indexCache;
}

module.exports = { zip, index, fileName, allKits, checklist, TOP };
