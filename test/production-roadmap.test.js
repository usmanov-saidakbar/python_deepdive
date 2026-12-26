'use strict';
// data/production-roadmap.json feeds production.html, the Production roadmap: what job posts ask of a strong middle data
// engineer and no other roadmap teaches (Airflow on call, ClickHouse, Kafka, streaming, quality, lineage, Kubernetes,
// migrations). It is built from ../production-roadmap.md by scripts/build_databricks_roadmap.py. These checks catch a
// build that lost a day or repeated a task id, a day without its ticket or practice, a skill of the job report that is
// taught nowhere any more, and lab files that no longer fit together.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/production-roadmap.json'), 'utf8'));
const LAB = path.join(__dirname, '../public/downloads/production-lab');
const lab = name => fs.readFileSync(path.join(LAB, name), 'utf8');
const LAST_DAY = 18;
const days = data.days;
const study = days.filter(d => d.number >= 1);
const tasksOf = day => day.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const labelsOf = day => day.blocks.filter(b => b.t === 'label').map(b => b.text);
const textsOf = blocks => blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : []);
const overview = heading => textsOf(data.overview.find(s => s.heading === heading).blocks).join('\n');
const texts = [
  ...data.overview.flatMap(s => textsOf(s.blocks)),
  ...days.flatMap(d => textsOf(d.blocks)),
  ...data.trackers.flatMap(t => t.items.map(i => i.text)),
];
// The blocks under the first label that starts with `name`, up to the next label.
function part(day, name) {
  const start = day.blocks.findIndex(b => b.t === 'label' && b.text.startsWith(name));
  const rest = day.blocks.slice(start + 1);
  const end = rest.findIndex(b => b.t === 'label');
  return start < 0 ? [] : end < 0 ? rest : rest.slice(0, end);
}
const itemsOf = blocks => blocks.flatMap(b => b.t === 'list' ? b.items : []);

test('the roadmap is Day 0 and full study days in order, each in a stage', () => {
  assert.equal(data.title, 'Production Data Engineering Roadmap');
  assert.deepEqual(days.map(d => d.number), Array.from({ length: LAST_DAY + 1 }, (_, i) => i));
  assert.equal(days[0].minutes, 120, 'setup');
  const stageOf = n => n <= 4 ? 1 : n <= 7 ? 2 : n <= 10 ? 3 : n <= 14 ? 4 : 5;
  study.forEach(day => {
    assert.equal(day.minutes, 420, `${day.label} is a 7-hour day`);
    assert.equal(day.key, `d${day.number}`, 'saved ticks live under this key');
    assert.ok(day.week.startsWith(`Stage ${stageOf(day.number)}: `), `${day.label}: ${day.week}`);
  });
});

test('what job posts ask of a middle and a strong middle engineer is taught on the day the overview names', () => {
  // From de-demand-report/data-engineer-demand-report.md, sections 4.3, 4.4 and 7: [day, what must be in that day].
  const asked = {
    'Docker': [1, /What is an image/, /multi-stage/i], 'idempotent loads and re-runs': [2, /idempotent|same output/i, /data interval/],
    'backfills': [3, /Backfill/], 'sensors and dependencies': [3, /Sensors/, /Assets/], 'monitoring and incidents': [4, /Deadline alerts/, /postmortem/i],
    'ClickHouse, and how it differs from PostgreSQL': [5, /sparse/, /PostgreSQL/], 'incremental loads into ClickHouse': [6, /ReplacingMergeTree/, /materialized views/i],
    'optimization': [7, /query_log/, /Projections/], 'replication and backups': [7, /Keeper/, /Backup/],
    'Kafka': [8, /consumer groups/i, /Exactly once|exactly once/], 'streaming': [9, /watermark/i, /checkpoint/i], 'near real time': [10, /SLO/, /Kafka table engine/],
    'data quality checks': [11, /Data tests/, /Great Expectations/], 'reconciliation with the source': [11, /reconcile\.py/], 'data contracts': [11, /Data contracts/],
    'lineage': [12, /OpenLineage/], 'data catalogs': [12, /DataHub/, /OpenMetadata/], 'access control': [12, /row policy/],
    'Kubernetes': [13, /Pods/, /KubernetesPodOperator/], 'migrations': [14, /Parallel change/, /cutover/], 'architecture and design documents': [15, /design document/i],
    'estimates': [15, /Estimate/], 'ownership in production': [17, /runbook/], 'code review': [18, /Code review|code review/], 'reading query plans': [18, /EXPLAIN/],
  };
  for (const [skill, [number, ...patterns]] of Object.entries(asked)) {
    const text = textsOf(days.find(d => d.number === number).blocks).join('\n');
    patterns.forEach(p => assert.match(text, p, `${skill} is on Day ${number}`));
  }
  const map = overview('What the job posts ask, and where you learn it');
  for (const words of ['Docker:** Day 1', 'Airflow in production:** Days 2, 3 and 4', 'ClickHouse:** Days 5, 6 and 7', 'Kafka:** Day 8', 'Kubernetes:** Day 13', 'Migrations:** Day 14',
    'Data Warehouse roadmap', 'Spark course', 'AWS roadmap', 'Databricks roadmap', 'Web APIs roadmap']) assert.ok(map.includes(words), words);
});

test('every study day has Learn with official links, a job ticket, practice without steps, and Check yourself', () => {
  for (const day of study) {
    const labels = labelsOf(day);
    assert.match(labels[0], /^Learn — about /, `${day.label} starts with Learn`);
    assert.match(labels[1], /^Build — (job task|on-call drill), about \d/, `${day.label}: then a job task`);
    assert.match(labels[2], /^Practice — on your own, about \d+ minutes$/, `${day.label}: then practice`);
    assert.equal(labels.at(-1), 'Check yourself', `${day.label} ends with Check yourself`);
    const learn = itemsOf(part(day, 'Learn'));
    assert.ok(learn.length >= 4, `${day.label} has at least 4 Learn items`);
    const linked = learn.filter(i => /\]\(https:/.test(i.text)).length;
    // The capstone days also read the learner's own notes, which have no link.
    assert.ok(linked / learn.length >= (day.number > 14 ? 0.5 : 0.8), `${day.label}: Learn items link their official page (${linked} of ${learn.length})`);
    const build = part(day, 'Build');
    assert.ok(build[0].t === 'p' && build[0].text.startsWith('Ticket: "') && !build[0].id, `${day.label}: the ticket is text, not a checkbox`);
    assert.ok(itemsOf(build).length >= 10, `${day.label} has at least 10 build steps`);
    assert.ok(itemsOf(part(day, 'Practice')).length >= 3, `${day.label} has at least 3 practice tasks`);
    assert.ok(itemsOf(part(day, 'Check yourself')).length >= 5, `${day.label} has at least 5 questions`);
    assert.ok(textsOf(day.blocks).includes('Cost today: nothing.'), `${day.label} is free`);
  }
});

test('task ids are unique, trackers point at real days, and every study day has a project deliverable', () => {
  const ids = [...days.flatMap(d => tasksOf(d).map(t => t.id)), ...data.trackers.flatMap(t => t.items.map(i => i.id))];
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(data.trackers.map(t => t.title), ['Skills', 'Practice project', 'Work without AI']);
  for (const tracker of data.trackers) for (const item of tracker.items) {
    assert.ok(item.when, `${item.text} says which day`);
    for (const n of item.when.match(/\d+/g)) assert.ok(days.some(d => d.number === Number(n)), `${item.text}: Day ${n} exists`);
  }
  const delivered = new Set(data.trackers[1].items.flatMap(i => i.when.match(/\d+/g).map(Number)));
  study.forEach(d => assert.ok(delivered.has(d.number), `${d.label} is in the practice project`));
});

test('links are https or a file of this site that exists, and no line is empty', () => {
  for (const text of texts) {
    assert.ok(String(text).trim());
    for (const [, url] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      if (url.startsWith('/')) assert.ok(fs.existsSync(path.join(__dirname, '../public', url)), url);
      else assert.match(url, /^https:\/\//, url);
    }
  }
  const used = texts.join('\n');
  for (const file of fs.readdirSync(LAB)) assert.ok(used.includes(`/downloads/production-lab/${file}`), `${file} is linked from the roadmap`);
});

test('the lab platform fits together: open only to this computer, one password, and the settings the days rely on', () => {
  for (const name of ['compose.yml', 'clickhouse-cluster.yml']) {
    const yml = lab(name), ports = [...yml.matchAll(/ports: \[([^\]]+)\]/g)].flatMap(m => m[1].split(','));
    assert.ok(ports.length);
    ports.forEach(p => assert.match(p, /"127\.0\.0\.1:/, `${name}: ${p} is open to this computer only`));
  }
  const compose = lab('compose.yml');
  assert.match(compose, /AIRFLOW__CORE__FERNET_KEY: \S{44}\n/, 'every Airflow container shares one key, or deferred tasks fail');
  assert.match(compose, /AIRFLOW__CORE__PARALLELISM: "8"/, 'Day 3 blocks all 8 slots with sensors');
  assert.match(compose, /KAFKA_AUTO_CREATE_TOPICS_ENABLE: "false"/, 'Day 8 shows what a wrong topic name does');
  // Iceberg's runtime must be the one for this Spark version.
  const spark = lab('spark.Dockerfile'), [, version] = /FROM apache\/spark:(\d+\.\d+)\.\d+-python3/.exec(spark);
  assert.ok(spark.includes(`iceberg-spark-runtime-${version}_2.13`) && spark.includes(`clickhouse-spark-runtime-${version}_2.13`));
  assert.match(lab('spark-defaults.conf'), /jdbc\.password +lab-secret\n/);
  for (const name of ['airflow', 'iceberg', 'marquez']) assert.match(lab('meta-init.sql'), new RegExp(`CREATE DATABASE ${name}\\b`));
});

test('the exercise files hold their problems and give no answers away', () => {
  assert.equal([...lab('slow_queries.sql').matchAll(/^-- \d+\. /gm)].length, 10);
  assert.match(lab('slow_queries.sql'), /the result must stay exactly the same/i);
  const legacy = lab('legacy_dwh.sql');
  for (const rule of ["'Asia/Tashkent'", '@shop.test', "'gift'", "'returned'", 'manual_adjustments', 'ORDER BY rate_date DESC LIMIT 1']) assert.ok(legacy.includes(rule), rule);
  const pull = lab('review_dag.py');
  assert.match(pull, /at least 12 real problems/);
  assert.doesNotMatch(pull, /#\s*(bug|problem|wrong|fix)/i, 'the problems are not marked');
});
