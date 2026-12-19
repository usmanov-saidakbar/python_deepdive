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
const days = data.days.filter(e => e.kind === 'day');
const courses = data.days.filter(e => e.kind === 'course');
const texts = [
  ...data.overview.flatMap(s => s.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : [])),
  ...data.days.flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.t === 'image' ? b.pins.map(p => p.text) : [b.text])),
  ...data.trackers.flatMap(t => t.items.map(i => i.text)),
];

test('the roadmap is Day 0 to Day 14 in order, and every day and course has tasks', () => {
  assert.deepEqual(days.map(d => d.number), Array.from({ length: 15 }, (_, i) => i), 'Day 0 to Day 14, so it stays a 14-day roadmap');
  data.days.forEach(entry => {
    assert.ok(entry.title, `${entry.label} has a title`);
    assert.equal(entry.label, `${entry.kind === 'day' ? 'Day' : 'Course'} ${entry.number}`);
    assert.ok(tasksOf(entry).length > 0, `${entry.label} has tasks`);
  });
});

test('task ids are unique across days, courses and trackers and say where they belong', () => {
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

test('the five Databricks courses are one day each, outside the 14 days: Course 1 first, Courses 2 to 5 after Day 14', () => {
  assert.deepEqual(courses.map(c => c.number), [1, 2, 3, 4, 5]);
  assert.deepEqual(courses.slice(1).map(c => c.title), [
    'Build data pipelines with Apache Spark Declarative Pipelines',
    'Data ingestion with Lakeflow Connect',
    'Deploy workloads with Lakeflow Jobs',
    'DevOps essentials for data engineering',
  ]);
  const order = data.days.map(e => e.label);
  assert.deepEqual(order.slice(0, 3), ['Day 0', 'Course 1', 'Day 1']);
  assert.deepEqual(order.slice(-5), ['Day 14', 'Course 2', 'Course 3', 'Course 4', 'Course 5']);
  courses.forEach(c => assert.equal(c.week, '', 'a course is not part of a week'));
});

test('Course 1 is Databricks\' own onboarding course, with a screenshot whose pin points at the course card', () => {
  const course = courses[0];
  assert.match(course.title, /Get started with Databricks for data engineering/);
  const image = course.blocks.find(b => b.t === 'image');
  assert.ok(image, 'Course 1 has an image');
  assert.match(image.src, /^\/roadmap-images\/[\w.-]+$/);
  assert.ok(fs.existsSync(path.join(__dirname, '../public', image.src)), 'the image file is in public/');
  assert.ok(image.pins.length >= 1);
  image.pins.forEach(pin => {
    assert.ok(pin.x >= 0 && pin.x <= 100 && pin.y >= 0 && pin.y <= 100, `pin ${pin.n} is inside the picture`);
    assert.ok(pin.text);
  });
});
