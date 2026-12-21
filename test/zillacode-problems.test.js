'use strict';
// data/zillacode-problems.json is Zillacode's own problem table (scripts/build_zillacode_problems.py), in the
// order the daily plan gives it after the Spark course: Easy, then Medium, then Hard, each by number.
const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../data/zillacode-problems.json');

test('all 52 Zillacode problems, each once, with a local link and planning minutes', () => {
  const numbers = data.problems.map(p => p.number);
  assert.equal(numbers.length, 52);
  assert.deepEqual([...numbers].sort((a, b) => a - b), Array.from({ length: 52 }, (_, i) => i + 1));
  for (const p of data.problems) {
    assert.ok(p.title && p.topics.length, `problem ${p.number}`);
    assert.equal(p.url, `http://localhost:5173/ide/${p.number}`);
    assert.equal(p.minutes, { Easy: 20, Medium: 35, Hard: 50 }[p.difficulty]);
  }
});

test('easiest first: Easy, then Medium, then Hard, each by number', () => {
  const rank = { Easy: 0, Medium: 1, Hard: 2 };
  const order = data.problems.map(p => [rank[p.difficulty], p.number]);
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1][0] < order[i][0] || (order[i - 1][0] === order[i][0] && order[i - 1][1] < order[i][1]), `position ${i}`);
  assert.deepEqual(['Easy', 'Medium', 'Hard'].map(d => data.problems.filter(p => p.difficulty === d).length), [21, 16, 15]);
});
