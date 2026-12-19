'use strict';
// data/databricks-roadmap.json feeds the "2-week roadmap" view of the Databricks page. It is built from the
// Markdown roadmap by scripts/build_databricks_roadmap.py; these checks catch a build that lost a day,
// repeated a task id (a tick would then tick two tasks) or let a non-https link through.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/databricks-roadmap.json'), 'utf8'));
const dayTasks = day => day.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const texts = [
  ...data.overview.flatMap(s => s.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : [])),
  ...data.days.flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : [b.text])),
  ...data.trackers.flatMap(t => t.items.map(i => i.text)),
];

test('the roadmap has Day 0 to Day N in order, and every day has tasks', () => {
  assert.ok(data.days.length >= 2);
  data.days.forEach((day, index) => {
    assert.equal(day.day, index, `day ${index} is in position ${index}`);
    assert.ok(day.title, `day ${day.day} has a title`);
    assert.ok(dayTasks(day).length > 0, `day ${day.day} has tasks`);
  });
});

test('task ids are unique across days and trackers and say where they belong', () => {
  const ids = [
    ...data.days.flatMap(day => dayTasks(day).map(t => [t.id, `${day.key}-`])),
    ...data.trackers.flatMap((tracker, i) => tracker.items.map(t => [t.id, `t${i + 1}-`])),
  ];
  assert.equal(new Set(ids.map(([id]) => id)).size, ids.length, 'no id is used twice');
  ids.forEach(([id, prefix]) => assert.ok(id.startsWith(prefix), `${id} starts with ${prefix}`));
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

test('Day 1 is the Databricks course, and the days that follow keep the keys they were saved under', () => {
  assert.equal(data.days[1].day, 1);
  assert.equal(data.days[1].key, 'dc');
  assert.match(data.days[1].blocks.map(b => b.text || b.items.map(i => i.text).join(' ')).join(' '), /\(#lessons\)/);
  data.days.slice(2).forEach(day => assert.equal(day.key, `d${day.day - 1}`, `Day ${day.day} keeps key d${day.day - 1}`));
});
