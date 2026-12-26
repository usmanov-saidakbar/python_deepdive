'use strict';
// data/aws-roadmap.json feeds aws.html, the AWS data engineering roadmap. It is built from ../aws-roadmap.md by
// scripts/build_databricks_roadmap.py. These checks catch a build that lost a day or repeated a task id, a study day
// without its job ticket or its own-practice part, a link that is not https, and a first stage that no longer covers
// every tool the learner asked to know after 8 days.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/aws-roadmap.json'), 'utf8'));
const LAST_DAY = 28;
const days = data.days;
const study = days.filter(d => d.number >= 1);
const tasksOf = day => day.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const labelsOf = day => day.blocks.filter(b => b.t === 'label').map(b => b.text);
const textsOf = blocks => blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : []);
const texts = [
  ...data.overview.flatMap(s => textsOf(s.blocks)),
  ...days.flatMap(d => textsOf(d.blocks)),
  ...days.flatMap(d => d.blocks).flatMap(b => b.items || []).flatMap(i => i.must || []),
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
  assert.equal(data.title, 'AWS Data Engineering Roadmap');
  assert.deepEqual(days.map(d => d.number), Array.from({ length: LAST_DAY + 1 }, (_, i) => i));
  assert.equal(days[0].minutes, 120, 'setup');
  assert.equal(days[0].week, '', 'setup is before the stages');
  study.forEach(day => {
    assert.equal(day.minutes, 420, `${day.label} is a 7-hour day`);
    assert.equal(day.key, `d${day.number}`, 'saved ticks live under this key');
    assert.match(day.week, day.number <= 8 ? /^Stage 1: / : day.number <= 24 ? /^Stage 2: / : /^Stage 3: /, day.label);
  });
});

test('the first 8 days cover every tool the learner must know at least the basics of', () => {
  const must = {
    'S3 and IAM': [1, /What is Amazon S3/, /How IAM works/], Terraform: [1, /What is Terraform/], modules: [2, /Modules/],
    Athena: [3, /What is Amazon Athena/], 'Glue Data Catalog': [3, /Data Catalog/], 'Apache Iceberg': [4, /Iceberg/],
    'Glue jobs': [5, /Spark jobs in Glue/], CDC: [6, /CDC ships every insert/], DMS: [6, /How DMS works/],
    'zero-ETL': [7, /What is zero-ETL/], 'CI/CD': [8, /CI checks every change/], 'Azure DevOps': [8, /Azure Pipelines/],
  };
  for (const [tool, [number, ...patterns]] of Object.entries(must)) {
    const day = days.find(d => d.number === number);
    const learn = itemsOf(part(day, 'Learn')).map(i => i.text).join('\n');
    patterns.forEach(p => assert.match(learn, p, `${tool} is in the Learn part of Day ${number}`));
  }
  const list = data.overview.find(s => s.heading === 'What you know after the first 8 days');
  const said = textsOf(list.blocks).join('\n');
  for (const name of ['S3', 'Terraform', 'Athena', 'Apache Iceberg', 'Glue jobs', 'CDC and DMS', 'Zero-ETL', 'CI/CD', 'ADO']) assert.ok(said.includes(name), name);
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
    // The capstone days also read the learner's own docs/ folder, which has no link.
    assert.ok(linked / learn.length >= (day.number > 24 ? 0.5 : 0.8), `${day.label}: Learn items link their official page (${linked} of ${learn.length})`);
    const build = part(day, 'Build');
    assert.ok(build[0].t === 'p' && build[0].text.startsWith('Ticket: "') && !build[0].id, `${day.label}: the ticket is text, not a checkbox`);
    assert.ok(itemsOf(build).length >= 8, `${day.label} has at least 8 build steps`);
    assert.ok(itemsOf(part(day, 'Practice')).length >= 3, `${day.label} has at least 3 practice tasks`);
    assert.ok(itemsOf(part(day, 'Check yourself')).length >= 5, `${day.label} has at least 5 questions`);
    assert.ok(textsOf(day.blocks).some(t => t.startsWith('Cost today: ')), `${day.label} says what it costs`);
  }
});

test('every Learn topic with an official page lists 3 to 6 points it must cover, and at most three a day are looked up in the docs', () => {
  for (const day of study) {
    const learn = itemsOf(part(day, 'Learn'));
    for (const item of learn) {
      if (/\]\(https:/.test(item.text)) assert.ok(item.must?.length >= 3 && item.must.length <= 6, `${day.label}: ${item.text.slice(0, 60)}`);
      for (const point of item.must || []) assert.ok(point.length <= 320 && point.replace(/\(https:[^)]*\)/, '').length <= 210, `${day.label}, short enough to keep the prompt short: ${point}`);
    }
    const all = learn.flatMap(i => i.must || []), docs = all.filter(p => p.startsWith('Docs: '));
    assert.equal(new Set(all).size, all.length, `${day.label} has no point twice`);
    assert.ok(docs.length <= 3, `${day.label} sends to the docs ${docs.length} times`);
    docs.forEach(p => assert.match(p, /\?( \[[^\]]+\]\(https:[^)]+\)| What [^?]+\?)?$/, `a question, so the answer is not given away: ${p}`));
    // Only Learn topics have points: the Build and Practice parts must not give their steps away.
    assert.equal(day.blocks.flatMap(b => b.items || []).filter(i => i.must).length, learn.filter(i => i.must).length, day.label);
  }
  assert.equal(study.flatMap(d => itemsOf(part(d, 'Learn'))).filter(i => i.must).length, 158);
});

test('a day that pays for RDS, DMS, Redshift or Kinesis by the hour ends its Build by destroying them', () => {
  const paid = study.filter(d => /\b(RDS|DMS|Redshift|Kinesis)\b/.test(textsOf(d.blocks).find(t => t.startsWith('Cost today: '))));
  assert.ok(paid.length >= 2);
  for (const day of paid) assert.match(itemsOf(part(day, 'Build')).slice(-3).map(i => i.text).join('\n'), /\b(destroy|delete the integration)\b/i, `${day.label} cleans up`);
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
});

test('the money and safety rules are in the overview', () => {
  const rules = textsOf(data.overview.find(s => s.heading === 'Rules for money and safety').blocks).join(' ');
  for (const words of ['us-east-1', 'budget alarm', 'destroy it every evening', 'Never put an AWS key', '.tfstate']) assert.ok(rules.includes(words), words);
});

test('the shop database has what DMS and zero-ETL need: a primary key on every table and no cascading deletes', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../public/downloads/aws-lab/shop_schema.sql'), 'utf8').replace(/--.*$/gm, '');
  const tables = sql.split(/CREATE TABLE IF NOT EXISTS /).slice(1);
  assert.deepEqual(tables.map(t => t.split(/\s/)[0]), ['shop.customers', 'shop.products', 'shop.orders', 'shop.order_items']);
  tables.forEach(t => assert.match(t, /PRIMARY KEY/));
  assert.doesNotMatch(sql, /ON DELETE|ON UPDATE/i);
});
