'use strict';
// data/apis-roadmap.json feeds apis.html, the Web APIs roadmap. It is built from ../web-apis-roadmap.md by
// scripts/build_databricks_roadmap.py; these checks catch a build that lost a day, repeated a task id,
// changed the key a day's saved ticks live under, let a non-https link through, or turned a day into
// reading only: every study day must end in a hands-on job task with proofs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/apis-roadmap.json'), 'utf8'));
const tasksOf = entry => entry.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const labelsOf = entry => entry.blocks.filter(b => b.t === 'label').map(b => b.text);
const days = data.days;
const study = days.filter(d => d.number >= 1);
const texts = [
  ...data.overview.flatMap(s => s.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.text ? [b.text] : [])),
  ...days.flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : [b.text])),
  ...data.trackers.flatMap(t => t.items.map(i => i.text)),
];

test('the roadmap is Day 0 to Day 12 in order, about 80 hours, and every day has tasks', () => {
  assert.equal(data.title, 'Web APIs and Hidden APIs Roadmap');
  assert.deepEqual(days.map(d => d.number), Array.from({ length: 13 }, (_, i) => i));
  days.forEach(day => {
    assert.equal(day.label, `Day ${day.number}`);
    assert.ok(day.title, `${day.label} has a title`);
    assert.ok(tasksOf(day).length > 0, `${day.label} has tasks`);
  });
  assert.equal(days[0].minutes, 45, 'setup');
  study.forEach(day => assert.ok(day.minutes >= 360 && day.minutes <= 420, `${day.label} is a 6 to 7 hour day`));
  const hours = days.reduce((n, d) => n + d.minutes, 0) / 60;
  assert.ok(hours > 75 && hours < 85, `about 80 hours, not ${hours}`);
});

test('every study day is practical: short Learn, then a Build job ticket with at least 6 steps, then Check yourself', () => {
  for (const day of study) {
    const labels = labelsOf(day);
    assert.match(labels[0], /^Learn — about /, `${day.label} starts with Learn`);
    const build = labels.find(l => /^Build — (job task|on-call drill), about \d/.test(l));
    assert.ok(build, `${day.label} has a Build job task`);
    assert.equal(labels.at(-1), 'Check yourself', `${day.label} ends with Check yourself`);
    const start = day.blocks.findIndex(b => b.t === 'label' && b.text === build);
    const ticket = day.blocks[start + 1];
    assert.ok(ticket.t === 'p' && ticket.text.startsWith('Ticket: "') && !ticket.id, `${day.label}: the ticket follows the Build label and is not a checkbox`);
    const steps = day.blocks[start + 2];
    assert.ok(steps.t === 'list' && steps.items.length >= 6, `${day.label} has at least 6 build steps`);
  }
});

test('task ids are unique across days and trackers, and Day N keeps the key dN its ticks are saved under', () => {
  const ids = [
    ...days.flatMap(day => tasksOf(day).map(t => [t.id, `${day.key}-`])),
    ...data.trackers.flatMap((tracker, i) => tracker.items.map(t => [t.id, `t${i + 1}-`])),
  ];
  assert.equal(new Set(ids.map(([id]) => id)).size, ids.length, 'no id is used twice');
  ids.forEach(([id, prefix]) => assert.ok(id.startsWith(prefix), `${id} starts with ${prefix}`));
  days.forEach(day => assert.equal(day.key, `d${day.number}`));
});

test('the trackers point at real days, and no line is empty', () => {
  assert.deepEqual(data.trackers.map(t => t.title), ['Skills', 'Practice project', 'Work without AI']);
  const numbers = new Set(days.map(d => d.number));
  for (const tracker of data.trackers) for (const item of tracker.items) {
    assert.ok(item.when, `${item.text} says which day`);
    for (const n of item.when.match(/\d+/g)) assert.ok(numbers.has(Number(n)), `${item.text}: Day ${n} exists`);
  }
  assert.equal(data.trackers[1].items.length, study.length, 'one project deliverable per study day');
  texts.forEach(text => assert.ok(String(text).trim(), 'no empty text'));
});

test('links are https only, and the scraping rules are in the overview', () => {
  let links = 0;
  for (const text of texts) {
    for (const [, url] of text.matchAll(/\]\(([^)\s]+)\)/g)) { links++; assert.match(url, /^https:\/\//, `link ${url}`); }
  }
  assert.ok(links > 50, 'every Learn line points at its page');
  const rules = data.overview.find(s => s.heading === 'Rules for scraping');
  assert.ok(rules, 'the overview has the scraping rules');
  const ruleText = rules.blocks.flatMap(b => b.items.map(i => i.text)).join(' ');
  for (const part of ['written permission', 'robots.txt', '1 request per second', 'captcha', '.gitignore']) assert.ok(ruleText.includes(part), part);
});
