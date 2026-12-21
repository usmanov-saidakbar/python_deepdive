'use strict';
// data/databricks-roadmap.json feeds the "2-week roadmap" view of the Databricks page. It is built from the
// Markdown roadmap by scripts/build_databricks_roadmap.py; these checks catch a build that lost a day,
// repeated a task id (a tick would then tick two tasks), changed the key a day's saved ticks live under,
// or let a non-https link through.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/databricks-roadmap.json'), 'utf8'));
const tasksOf = entry => entry.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const days = data.days;
const texts = [
  ...data.overview.flatMap(s => s.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : [])),
  ...data.days.flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.t === 'image' ? b.pins.map(p => p.text) : [b.text])),
  ...data.trackers.flatMap(t => t.items.map(i => i.text)),
];

test('the roadmap is Day 0 to Day 14 in order, and every day has tasks', () => {
  assert.deepEqual(days.map(d => d.number), Array.from({ length: 15 }, (_, i) => i), 'Day 0 to Day 14, so it stays a 14-day roadmap');
  data.days.forEach(entry => {
    assert.ok(entry.title, `${entry.label} has a title`);
    assert.equal(entry.label, `Day ${entry.number}`);
    assert.ok(tasksOf(entry).length > 0, `${entry.label} has tasks`);
  });
});

test('task ids are unique across days and trackers and say where they belong', () => {
  const ids = [
    ...data.days.flatMap(entry => tasksOf(entry).map(t => [t.id, `${entry.key}-`])),
    ...data.trackers.flatMap((tracker, i) => tracker.items.map(t => [t.id, `t${i + 1}-`])),
  ];
  assert.equal(new Set(ids.map(([id]) => id)).size, ids.length, 'no id is used twice');
  ids.forEach(([id, prefix]) => assert.ok(id.startsWith(prefix), `${id} starts with ${prefix}`));
});

test('day keys are unique, and Day N keeps the key dN its saved ticks and notes live under', () => {
  const keys = data.days.map(entry => entry.key);
  assert.equal(new Set(keys).size, keys.length);
  days.forEach(day => assert.equal(day.key, `d${day.number}`));
});

test('the overview and trackers are present and no line is empty', () => {
  assert.ok(data.overview.length > 0 && data.trackers.length > 0);
  data.trackers.forEach(tracker => assert.ok(tracker.items.length > 0, `${tracker.title} has items`));
  texts.forEach(text => assert.ok(String(text).trim(), 'no empty text'));
});

test('links in the roadmap text are https, or a view of the page such as #lessons', () => {
  for (const text of texts) {
    for (const [, url] of text.matchAll(/\]\(([^)\s]+)\)/g)) assert.match(url, /^(https:\/\/|#(lessons|roadmap)$)/, `link ${url}`);
  }
});

test('the five Databricks courses sit inside the 14 days: each day that has a Course part says which course and how long', () => {
  const partsOf = day => day.blocks.filter(b => b.t === 'label' && /^Course \d/.test(b.text)).map(b => b.text);
  const where = {};
  for (const day of days) for (const label of partsOf(day)) {
    const [, number] = label.match(/^Course (\d)/);
    (where[number] ||= []).push(day.number);
    assert.match(label, /about \d/, `${day.label}: "${label}" says how long`);
  }
  assert.deepEqual(where, { 1: [1], 2: [8, 9], 3: [2, 4, 5], 4: [10, 11], 5: [12, 13] });
  const text = data.days.map(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : [b.text || ''])).flat().join('\n');
  for (const title of ['Get started with Databricks for data engineering', 'Build data pipelines with Apache Spark Declarative Pipelines',
    'Data ingestion with Lakeflow Connect', 'Deploy workloads with Lakeflow Jobs', 'DevOps essentials for data engineering'])
    assert.ok(text.includes(title), title);
  assert.ok(!data.days.some(d => /^Course/.test(d.label)), 'no day or tab of its own for a course');
});

test('every day lists its Learn and Build items one concept or action per line, not as a few long paragraphs', () => {
  for (const day of days.filter(d => d.number >= 1 && d.number <= 12)) {
    assert.ok(tasksOf(day).length >= 12, `${day.label} has ${tasksOf(day).length} tasks`);
  }
});

test('the Databricks courses tracker names each course and the days it is taken on', () => {
  const tracker = data.trackers.find(t => t.title === 'Databricks courses');
  assert.ok(tracker, 'a tracker for the courses');
  assert.deepEqual(tracker.items.map(i => i.when), ['Day 1', 'Days 8 and 9', 'Days 2, 4, and 5', 'Days 10 and 11', 'Days 12 and 13']);
});

test('Day 1 has the screenshot of the learning page, with a pin on the course card', () => {
  const image = days.find(d => d.number === 1).blocks.find(b => b.t === 'image');
  assert.ok(image, 'Day 1 has an image');
  assert.match(image.src, /^\/roadmap-images\/[\w.-]+$/);
  assert.ok(fs.existsSync(path.join(__dirname, '../public', image.src)), 'the image file is in public/');
  assert.ok(image.pins.length >= 1);
  image.pins.forEach(pin => {
    assert.ok(pin.x >= 0 && pin.x <= 100 && pin.y >= 0 && pin.y <= 100, `pin ${pin.n} is inside the picture`);
    assert.ok(pin.text);
  });
});

test('every day says how long it takes, for the daily plan: Day 0 half an hour, the rest 4 to 7 hours', () => {
  days.forEach(day => assert.ok(Number.isInteger(day.minutes) && day.minutes >= 30 && day.minutes <= 420, `${day.label}: ${day.minutes}`));
  assert.equal(days[0].minutes, 30);
  days.slice(1).forEach(day => assert.ok(day.minutes >= 240, `${day.label} is at least 4 hours`));
});

test('every day from 1 to 14 has a job task: a Build (or the Day 13 on-call drill) with a ticket and steps you can prove', () => {
  for (const day of days.filter(d => d.number >= 1)) {
    const i = day.blocks.findIndex(b => b.t === 'label' && /^(Build|Practice) — (job task|on-call drill), about /.test(b.text));
    assert.ok(i >= 0, `${day.label} has a job task`);
    const ticket = day.blocks[i + 1], steps = day.blocks[i + 2];
    assert.ok(ticket.t === 'p' && /^Ticket: "/.test(ticket.text) && !ticket.id, `${day.label}: the ticket comes first and is not a checkbox`);
    assert.ok(steps.t === 'list' && steps.items.length >= 7, `${day.label}: ${steps.items?.length} steps`);
  }
  assert.ok(!days.some(d => d.blocks.some(b => b.t === 'label' && b.text === 'Optional build')), 'no build is optional any more');
});
