'use strict';
// The Databricks roadmap is part of the daily plan: one roadmap day per study day, after the topic and the
// four problems, until its 15 days are done. These checks cover the plan, the forecast, the pace and the
// mirror of finished roadmap days (public/databricks-plan.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const Plan = require('../public/databricks-plan');
const Career = require('../public/career-plan');
const Deadline = require('../public/deadline-plan');
const { summary } = require('../lib/competence');
const catalog = require('../data/preparation-catalog.json');
const roadmap = require('../data/databricks-roadmap.json');

const plan = Plan.fromRoadmap(roadmap);
const learner = () => ({ profile: { daysPerWeek: 5 }, skills: {}, lessons: {}, log: {}, routines: {}, checked: {}, databricks: plan });
const finish = (p, ...keys) => { for (const key of keys) p.checked[Plan.markKey(key)] = { done: true, on: '2026-12-21' }; return p; };
const today = '2026-12-22';

test('the roadmap gives the planner 15 days (Day 0 to Day 14) with their minutes, about 74 hours in all', () => {
  assert.equal(plan.days.length, 15);
  assert.deepEqual(plan.days.map(d => d.number), Array.from({ length: 15 }, (_, i) => i));
  assert.ok(plan.days.every(d => d.minutes >= 30 && d.minutes <= 400 && d.title && d.label));
  assert.equal(plan.days.reduce((n, d) => n + d.minutes, 0), 4440);
  assert.equal(Plan.fromRoadmap({ days: [] }), null);
});

test('every study day gets the next unfinished roadmap day after the topic and the problems', () => {
  const p = learner();
  let day = Career.dayPlan(catalog, catalog.problems, p, null, today);
  const last = day.tasks.at(-1);
  assert.deepEqual([last.type, last.dayKey, last.label], ['databricks', 'd0', 'Day 0']);
  assert.equal(day.tasks.filter(t => t.type === 'databricks').length, 1, 'one roadmap day per study day');
  assert.ok(day.tasks.some(t => t.type === 'learn') && day.tasks.filter(t => t.problem).length === 4, 'the regular plan is still there');
  const without = Career.dayPlan(catalog, catalog.problems, { ...p, databricks: null }, null, today);
  assert.equal(day.minutes, without.minutes + 30, 'its minutes are in the day');
  assert.deepEqual(day.tasks.slice(0, -1).map(t => t.type), without.tasks.map(t => t.type));
  finish(p, 'd0', 'd1');
  day = Career.dayPlan(catalog, catalog.problems, p, null, today);
  assert.equal(day.tasks.at(-1).dayKey, 'd2', 'finished days are skipped');
  finish(p, ...plan.days.map(d => d.key));
  day = Career.dayPlan(catalog, catalog.problems, p, null, today);
  assert.ok(!day.tasks.some(t => t.type === 'databricks'), 'all done: the plan is the regular plan again');
});

test('a deadline project still comes first and has no roadmap day, and the task key does not depend on the date', () => {
  const day = Career.dayPlan(catalog, catalog.problems, learner(), null, '2026-12-16');
  assert.ok(day.tasks.every(t => t.type === 'deadline'));
  assert.equal(Career.taskKey('2026-12-22', { type: 'databricks', dayKey: 'd3' }), 'databricks:d3');
  assert.equal(Career.taskKey('2027-01-05', { type: 'databricks', dayKey: 'd3' }), 'databricks:d3');
  assert.ok(Deadline.PROJECTS.length >= 1);
});

test('the forecast puts one roadmap day on each study day: 15 study days, about 21 calendar days at 5 a week', () => {
  const state = summary({});
  const r = Career.forecast(catalog, catalog.problems, learner(), state, today);
  assert.deepEqual(r.roadmap.left, 15);
  assert.equal(r.roadmap.days, Math.floor(14 * 7 / 5), 'the last day is the 15th study day: offset of k = 14');
  const seven = Career.forecast(catalog, catalog.problems, { ...learner(), profile: { daysPerWeek: 7 } }, state, today);
  assert.equal(seven.roadmap.days, 14);
  const done = Career.forecast(catalog, catalog.problems, finish(learner(), 'd0', 'd1', 'd2'), state, today);
  assert.equal(done.roadmap.left, 12);
  assert.ok(done.roadmap.days < r.roadmap.days, 'finishing days early brings the end forward');
  const none = Career.forecast(catalog, catalog.problems, { ...learner(), databricks: null }, state, today);
  assert.equal(none.roadmap, null);
});

test('the roadmap runs alongside the levels: it never moves the days left to Junior, Middle or Strong Middle', () => {
  const state = summary({});
  const withRoadmap = Career.forecast(catalog, catalog.problems, learner(), state, today);
  const without = Career.forecast(catalog, catalog.problems, { ...learner(), databricks: null }, state, today);
  assert.deepEqual(withRoadmap.levels, without.levels);
});

test('estimates report the roadmap, and its tasks do not count toward the pace that reaches the levels', () => {
  const state = summary({});
  const e = Career.estimates(catalog, learner(), state, today);
  assert.equal(e.roadmap.left, 15);
  assert.equal(e.roadmap.date, require('../public/prep-engine').addDays(today, e.roadmap.days));
  assert.equal(Career.estimates(catalog, { ...learner(), databricks: null }, state, today).roadmap, null);
  // Ten days of saved checklists where only the roadmap day was left undone give the same pace as without it.
  const make = withRoadmap => {
    const p = learner();
    for (let i = 1; i <= 10; i++) {
      const date = require('../public/prep-engine').addDays(today, -i);
      const tasks = [{ type: 'learn', skillId: 'sql-core', minutes: 60 }, { type: 'learn', skillId: 'python-core', minutes: 60 }];
      if (withRoadmap) tasks.push({ type: 'databricks', dayKey: 'd' + i, minutes: 360 });
      p.routines[date] = { tasks };
      p.checked[Career.taskKey(date, tasks[0])] = { done: true };
      p.checked[Career.taskKey(date, tasks[1])] = { done: true };
    }
    return Career.estimates(catalog, p, state, today).recentPace;
  };
  assert.equal(make(true), make(false));
});

test('a finished roadmap day is mirrored into the progress marks, and unticking a line takes the mark away again', () => {
  const day = roadmap.days.find(d => d.key === 'd1');
  const ids = Plan.taskIds(day);
  assert.ok(ids.length >= 20);
  const ticks = Object.fromEntries(ids.map(id => [id, true]));
  const checked = {};
  assert.equal(Plan.syncMarks(roadmap, ticks, checked, '2026-12-22'), true);
  assert.deepEqual(checked['databricks:d1'], { done: true, on: '2026-12-22', src: 'roadmap' });
  assert.equal(Object.keys(checked).length, 1, 'only the finished day is marked');
  assert.equal(Plan.syncMarks(roadmap, ticks, checked, '2026-12-23'), false, 'nothing changes the second time');
  assert.equal(checked['databricks:d1'].on, '2026-12-22', 'the first date is kept');
  const partial = { ...ticks }; delete partial[ids[0]];
  assert.equal(Plan.syncMarks(roadmap, partial, checked, '2026-12-23'), true);
  assert.deepEqual(checked, {});
  // A mark that did not come from the roadmap's ticks stays.
  checked['databricks:d2'] = { done: true, on: '2026-12-20' };
  Plan.syncMarks(roadmap, {}, checked, '2026-12-23');
  assert.ok(checked['databricks:d2']);
  assert.deepEqual(Plan.tally(roadmap, partial).d1, { total: ids.length, ticked: ids.length - 1, complete: false });
});
