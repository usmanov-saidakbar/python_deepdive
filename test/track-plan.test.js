'use strict';
// The data engineering track of the daily plan (public/track-plan.js): the AWS basics first (setup and Days 1-8 of the
// AWS roadmap), then the Data Warehouse roadmap, then the rest of the AWS roadmap, then the Spark course, then
// Zillacode's 52 problems four a day, then the Production roadmap, then the Databricks roadmap, then the Web APIs roadmap. One track day per study
// day, after the topic and the four problems. These checks cover the order, the plan, the forecast, the pace and the
// mirror of days finished on the roadmap pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const Track = require('../public/track-plan');
const Career = require('../public/career-plan');
const Deadline = require('../public/deadline-plan');
const Engine = require('../public/prep-engine');
const { summary } = require('../lib/competence');
const catalog = require('../data/preparation-catalog.json');
const spark = require('../data/roadmap.json');
const zillacode = require('../data/zillacode-problems.json');
const databricks = require('../data/databricks-roadmap.json');
const apis = require('../data/apis-roadmap.json');
const blockm = require('../data/block-m-roadmap.json');
const aws = require('../data/aws-roadmap.json');
const production = require('../data/production-roadmap.json');

const plan = Track.build({ aws, blockm, spark, zillacode, production, databricks, apis });
const learner = () => ({ profile: { daysPerWeek: 5 }, skills: {}, lessons: {}, log: {}, routines: {}, checked: {}, track: plan });
const mark = { done: true, on: '2026-12-21' };
const finishPart = (p, part) => { for (const d of plan.days.filter(d => Track.partOf(d) === part)) Track.markDone(p.checked, d, mark); return p; };
const today = '2026-12-22';
const trackTaskOf = day => day.tasks.filter(t => t.type === 'track');

test('the track is the AWS basics (9 days), the Data Warehouse roadmap (31 days), AWS in depth (20 days), then the Spark course (15 days), Zillacode (13 sets of 4, easiest first), the Production roadmap (19 days), the Databricks roadmap (15 days) and the Web APIs roadmap (13 days)', () => {
  assert.deepEqual(plan.days.map(Track.partOf), [...Array(9).fill('awsBasics'), ...Array(31).fill('blockm'), ...Array(20).fill('aws'), ...Array(15).fill('spark'), ...Array(13).fill('zillacode'), ...Array(19).fill('production'), ...Array(15).fill('databricks'), ...Array(13).fill('apis')]);
  assert.deepEqual([...new Set(plan.days.map(Track.partOf))], Track.PARTS);
  assert.deepEqual(plan.days.slice(0, 9).map(d => d.key), Array.from({ length: 9 }, (_, i) => 'aws:d' + i));
  assert.deepEqual(plan.days.slice(40, 60).map(d => d.key), Array.from({ length: 20 }, (_, i) => 'aws:d' + (i + 9)));
  assert.ok(plan.days.filter(d => d.track === 'aws').every(d => d.minutes === (d.number ? 420 : 120)), 'a 2-hour setup, then 7-hour days');
  assert.deepEqual(plan.days.slice(9, 40).map(d => d.key), Array.from({ length: 31 }, (_, i) => 'blockm:d' + i));
  assert.deepEqual([plan.days[9].minutes, plan.days[10].minutes, plan.days[39].minutes], [90, 420, 420], 'a 90-minute setup, then 7-hour days');
  assert.deepEqual(plan.days.slice(60, 75).map(d => d.key), Array.from({ length: 15 }, (_, i) => 'spark:d' + (i + 1)));
  assert.equal(plan.days[60].minutes, 85, 'Spark Day 1 is "≈ 1 h 25 min"');
  assert.equal(plan.days[71].minutes, 180, 'Spark Day 12 is "≈ 3 h"');
  assert.deepEqual([{ track: 'aws', dayKey: 'aws:d8' }, { track: 'aws', dayKey: 'aws:d9' }, { track: 'spark', dayKey: 'spark:d9' }].map(Track.partOf), ['awsBasics', 'aws', 'spark'], 'a saved task knows its part from its key');
  const sets = plan.days.filter(d => d.track === 'zillacode');
  assert.deepEqual(sets.flatMap(s => s.problems), zillacode.problems.map(p => p.number), 'every problem once, in the list order');
  assert.ok(sets.every(s => s.problems.length === 4));
  assert.deepEqual([sets[0].title, sets[5].title, sets[12].title], ['4 Easy problems', '1 Easy and 3 Medium problems', '4 Hard problems']);
  assert.equal(sets[0].minutes, 80);
  assert.deepEqual(plan.days.slice(88, 107).map(d => [d.key, d.minutes]), Array.from({ length: 19 }, (_, i) => ['production:d' + i, i ? 420 : 120]));
  assert.equal(plan.days.filter(d => d.track === 'databricks').at(-1).key, 'databricks:d14');
  assert.deepEqual([plan.days.at(-13).key, plan.days.at(-1).key], ['apis:d0', 'apis:d12']);
  assert.equal(plan.days.at(-1).minutes, 420);
  assert.equal(Track.build({}), null);
  assert.equal(Track.minutesOf('≈ 2 h 30 min'), 150);
  assert.equal(Track.minutesOf('≈ 1 h'), 60);
});

test('every study day gets the next unfinished track day after the topic and the problems: AWS basics, Data Warehouse, AWS in depth, then Spark, Zillacode, Production, Databricks and Web APIs', () => {
  const p = learner();
  let day = Career.dayPlan(catalog, catalog.problems, p, null, today);
  const last = day.tasks.at(-1);
  assert.deepEqual([last.type, last.track, last.dayKey, last.label], ['track', 'aws', 'aws:d0', 'Day 0']);
  assert.match(last.reason, /^The basics of AWS, .* come first/);
  assert.equal(trackTaskOf(day).length, 1, 'one track day per study day');
  assert.ok(day.tasks.some(t => t.type === 'learn') && day.tasks.filter(t => t.problem).length === 4, 'the regular plan is still there');
  const without = Career.dayPlan(catalog, catalog.problems, { ...p, track: null }, null, today);
  assert.equal(day.minutes, without.minutes + 120, 'its minutes are in the day');
  assert.deepEqual(day.tasks.slice(0, -1).map(t => t.type), without.tasks.map(t => t.type));

  p.checked['aws:d0'] = mark;
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0].dayKey, 'aws:d1', 'finished days are skipped');
  // Days of later parts finished early don't jump the queue: the AWS basics still come first.
  p.checked['blockm:d0'] = mark;
  p.checked['spark:d1'] = mark;
  p.checked['databricks:d0'] = mark;
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0].dayKey, 'aws:d1');

  finishPart(p, 'awsBasics');
  let next = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.equal(next.dayKey, 'blockm:d1', 'after AWS Day 8 comes the Data Warehouse roadmap, not AWS Day 9');
  assert.match(next.reason, /^The Data Warehouse module of the Innowise course comes right after the AWS basics/);
  finishPart(p, 'blockm');
  next = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.equal(next.dayKey, 'aws:d9', 'then AWS in depth');
  assert.match(next.reason, /^After the Data Warehouse roadmap: AWS in depth/);

  finishPart(p, 'aws');
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0].dayKey, 'spark:d2', 'then the Spark course, without the day finished early');

  finishPart(p, 'spark');
  let task = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.deepEqual([task.track, task.label, task.problems], ['zillacode', 'Set 1', [1, 5, 6, 8]]);
  for (const n of [1, 5, 6]) p.checked[Track.problemKey(n)] = mark;
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0].label, 'Set 1', 'a set is done when all four are solved');
  p.checked[Track.problemKey(8)] = mark;
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0].label, 'Set 2');

  finishPart(p, 'zillacode');
  task = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.deepEqual([task.dayKey, task.minutes], ['production:d0', 120], 'then the Production roadmap, from its setup day');
  assert.match(task.reason, /what job posts ask of a strong middle engineer/);
  finishPart(p, 'production');
  task = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.equal(task.dayKey, 'databricks:d1', 'then the Databricks roadmap, from its first unfinished day');
  finishPart(p, 'databricks');
  task = trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today))[0];
  assert.deepEqual([task.dayKey, task.minutes], ['apis:d0', 45], 'then the Web APIs roadmap, from its setup day');
  assert.match(task.reason, /Web APIs roadmap/);
  finishPart(p, 'apis');
  assert.equal(trackTaskOf(Career.dayPlan(catalog, catalog.problems, p, null, today)).length, 0, 'all done: the plan is the regular plan again');
});

test('a deadline project still comes first and has no track day; task keys do not depend on the date; old plans still read', () => {
  const day = Career.dayPlan(catalog, catalog.problems, learner(), null, '2026-12-16');
  assert.ok(day.tasks.every(t => t.type === 'deadline'));
  assert.ok(Deadline.PROJECTS.length >= 1);
  assert.equal(Career.taskKey('2026-12-22', { type: 'track', track: 'spark', dayKey: 'spark:d3' }), 'spark:d3');
  assert.equal(Career.taskKey('2027-01-05', { type: 'track', track: 'spark', dayKey: 'spark:d3' }), 'spark:d3');
  assert.equal(Career.taskKey('2026-12-22', { type: 'databricks', dayKey: 'd3' }), 'databricks:d3', 'a saved plan from before keeps its key');
  assert.deepEqual(Track.fromLegacy({ type: 'databricks', dayKey: 'd3', minutes: 270 }), { type: 'track', track: 'databricks', dayKey: 'databricks:d3', minutes: 270 });
  const learn = { type: 'learn', skillId: 'sql-basics' };
  assert.equal(Track.fromLegacy(learn), learn);
  const set = { type: 'track', track: 'zillacode', dayKey: 'zillacode:set1', problems: [1, 5] };
  assert.equal(Track.isDone({ 'zillacode:1': mark }, set), false);
  assert.equal(Track.isDone({ 'zillacode:1': mark, 'zillacode:5': mark }, set), true);
});

test('the forecast puts one track day on each study day: 135 study days, with an end date for each part', () => {
  const state = summary({});
  const r = Career.forecast(catalog, catalog.problems, learner(), state, today);
  const at = k => Math.floor(k * 7 / 5);
  assert.equal(r.roadmap.left, 135);
  assert.equal(r.roadmap.days, at(134), 'the last day is the 135th study day');
  assert.deepEqual(r.roadmap.parts, { awsBasics: { left: 9, days: at(8) }, blockm: { left: 31, days: at(39) }, aws: { left: 20, days: at(59) }, spark: { left: 15, days: at(74) }, zillacode: { left: 13, days: at(87) }, production: { left: 19, days: at(106) }, databricks: { left: 15, days: at(121) }, apis: { left: 13, days: at(134) } });
  const seven = Career.forecast(catalog, catalog.problems, { ...learner(), profile: { daysPerWeek: 7 } }, state, today);
  assert.equal(seven.roadmap.days, 134);
  assert.equal(seven.roadmap.parts.awsBasics.days, 8, 'the basics take 9 days at 7 study days a week');
  const basicsDone = Career.forecast(catalog, catalog.problems, finishPart(learner(), 'awsBasics'), state, today);
  assert.equal(basicsDone.roadmap.left, 126);
  assert.deepEqual(basicsDone.roadmap.parts.awsBasics, { left: 0, days: 0 });
  assert.equal(basicsDone.roadmap.parts.blockm.days, at(30));
  const none = Career.forecast(catalog, catalog.problems, { ...learner(), track: null }, state, today);
  assert.equal(none.roadmap, null);
});

test('the track runs alongside the levels: it never moves the days left to Junior, Middle or Strong Middle', () => {
  const state = summary({});
  const withTrack = Career.forecast(catalog, catalog.problems, learner(), state, today);
  const without = Career.forecast(catalog, catalog.problems, { ...learner(), track: null }, state, today);
  assert.deepEqual(withTrack.levels, without.levels);
});

test('estimates report the track and its parts, and track tasks do not count toward the pace that reaches the levels', () => {
  const state = summary({});
  const e = Career.estimates(catalog, learner(), state, today);
  assert.equal(e.roadmap.left, 135);
  assert.equal(e.roadmap.date, Engine.addDays(today, e.roadmap.days));
  assert.equal(e.roadmap.parts.zillacode.date, Engine.addDays(today, e.roadmap.parts.zillacode.days));
  assert.equal(Career.estimates(catalog, { ...learner(), track: null }, state, today).roadmap, null);
  // Ten days of saved checklists where only the track day was left undone give the same pace as without it.
  const make = (extra) => {
    const p = learner();
    for (let i = 1; i <= 10; i++) {
      const date = Engine.addDays(today, -i);
      const tasks = [{ type: 'learn', skillId: 'sql-core', minutes: 60 }, { type: 'learn', skillId: 'python-core', minutes: 60 }];
      if (extra) tasks.push(extra(i));
      p.routines[date] = { tasks };
      p.checked[Career.taskKey(date, tasks[0])] = { done: true };
      p.checked[Career.taskKey(date, tasks[1])] = { done: true };
    }
    return Career.estimates(catalog, p, state, today).recentPace;
  };
  const plain = make(null);
  assert.equal(make(i => ({ type: 'track', track: 'spark', dayKey: 'spark:d' + i, minutes: 90 })), plain);
  assert.equal(make(i => ({ type: 'databricks', dayKey: 'd' + i, minutes: 360 })), plain, 'old saved plans too');
});

test('a Spark course day finished on its page is mirrored into the marks; optional items are not required', () => {
  const tally = Track.tally('spark', spark, {});
  assert.deepEqual(tally['spark:d10'], { total: 6, ticked: 0, complete: false }, 'Day 10 has 8 items, 2 of them optional');
  assert.deepEqual(tally['spark:d11'], { total: 6, ticked: 0, complete: false }, 'Day 11 has 9 items, 3 of them optional');
  const items = spark.find(d => d.day === 10).parts.flatMap(p => p.activities.flatMap(a => a.blocks.flatMap(b => b.items)));
  const required = Object.fromEntries(items.filter(i => !/optional/i.test(i.title)).map(i => [i.id, true]));
  const checked = {};
  assert.equal(Track.syncMarks('spark', spark, required, checked, today), true);
  assert.deepEqual(checked, { 'spark:d10': { done: true, on: today, src: 'roadmap' } });
  assert.equal(Track.syncMarks('spark', spark, required, checked, '2026-12-23'), false, 'nothing changes the second time');
  const partial = { ...required }; delete partial[Object.keys(required)[0]];
  assert.equal(Track.syncMarks('spark', spark, partial, checked, '2026-12-23'), true);
  assert.deepEqual(checked, {});
});

test('a Databricks roadmap day is mirrored the same way, and a mark that did not come from the page stays', () => {
  const day = databricks.days.find(d => d.key === 'd1');
  const ids = day.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.id) : b.id ? [b.id] : []);
  const ticks = Object.fromEntries(ids.map(id => [id, true]));
  const checked = {};
  assert.equal(Track.syncMarks('databricks', databricks, ticks, checked, today), true);
  assert.deepEqual(checked['databricks:d1'], { done: true, on: today, src: 'roadmap' });
  assert.equal(Object.keys(checked).length, 1, 'only the finished day is marked');
  const partial = { ...ticks }; delete partial[ids[0]];
  Track.syncMarks('databricks', databricks, partial, checked, '2026-12-23');
  assert.deepEqual(checked, {});
  checked['databricks:d2'] = { done: true, on: '2026-12-20' };
  Track.syncMarks('databricks', databricks, {}, checked, '2026-12-23');
  assert.ok(checked['databricks:d2']);
  assert.deepEqual(Track.tally('databricks', databricks, partial)['databricks:d1'], { total: ids.length, ticked: ids.length - 1, complete: false });
});

test('an AWS roadmap day is mirrored from aws.html under "aws:" keys, and the practice part must be ticked too', () => {
  const day = aws.days.find(d => d.key === 'd6');
  const ids = day.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.id) : b.id ? [b.id] : []);
  const ticks = Object.fromEntries(ids.map(id => [id, true]));
  const checked = {};
  assert.equal(Track.syncMarks('aws', aws, ticks, checked, today), true);
  assert.deepEqual(checked, { 'aws:d6': { done: true, on: today, src: 'roadmap' } });
  const at = day.blocks.findIndex(b => b.t === 'label' && /^Practice/.test(b.text));
  const practice = day.blocks.slice(at + 1).find(b => b.t === 'list').items[0].id;
  const partial = { ...ticks }; delete partial[practice];
  Track.syncMarks('aws', aws, partial, checked, '2026-12-23');
  assert.deepEqual(checked, {}, 'one open practice task keeps the day open');
});

test('a Web APIs roadmap day is mirrored from its own page under "apis:" keys, apart from the Databricks days', () => {
  const day = apis.days.find(d => d.key === 'd5');
  const ids = day.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.id) : b.id ? [b.id] : []);
  assert.ok(ids.length > 10 && ids.every(id => id.startsWith('d5-')));
  const ticks = Object.fromEntries(ids.map(id => [id, true]));
  const checked = {};
  assert.equal(Track.syncMarks('apis', apis, ticks, checked, today), true);
  assert.deepEqual(checked, { 'apis:d5': { done: true, on: today, src: 'roadmap' } }, 'the same tick ids on the Databricks page would not count here');
  assert.deepEqual(Track.tally('databricks', databricks, ticks)['databricks:d5'].complete, false);
  const partial = { ...ticks }; delete partial[ids.at(-1)];
  Track.syncMarks('apis', apis, partial, checked, '2026-12-23');
  assert.deepEqual(checked, {});
  assert.deepEqual(Track.roadmapDays('apis', apis).map(d => d.key).slice(0, 2), ['apis:d0', 'apis:d1']);
});

test('a Data Warehouse roadmap day is mirrored from data-warehouse.html under "blockm:" keys, apart from the other roadmaps', () => {
  const day = blockm.days.find(d => d.key === 'd3');
  const ids = day.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.id) : b.id ? [b.id] : []);
  assert.ok(ids.length > 20 && ids.every(id => id.startsWith('d3-')), 'red LMS questions are ticks of the day too');
  const ticks = Object.fromEntries(ids.map(id => [id, true]));
  const checked = {};
  assert.equal(Track.syncMarks('blockm', blockm, ticks, checked, today), true);
  assert.deepEqual(checked, { 'blockm:d3': { done: true, on: today, src: 'roadmap' } });
  const partial = { ...ticks }; delete partial[ids[0]];
  Track.syncMarks('blockm', blockm, partial, checked, '2026-12-23');
  assert.deepEqual(checked, {}, 'one unanswered question keeps the day open');
  assert.deepEqual(Track.roadmapDays('blockm', blockm).map(d => d.key).slice(0, 2), ['blockm:d0', 'blockm:d1']);
});
