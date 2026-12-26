const test = require('node:test');
const assert = require('node:assert/strict');
const RecallPlan = require('../public/recall-plan');
const ProgressPatch = require('../public/progress-patch');
const sources = {
  aws: require('../data/aws-roadmap.json'), blockm: require('../data/block-m-roadmap.json'), spark: require('../data/roadmap.json'),
  production: require('../data/production-roadmap.json'), databricks: require('../data/databricks-roadmap.json'), apis: require('../data/apis-roadmap.json'),
};
const bank = RecallPlan.bank(sources);
const ids = list => list.map(q => q.id);
// Ticks every question line of some days: ticked('aws:d1', 'blockm:d2').
function ticked(...days) {
  const ticks = {};
  for (const q of bank) if (days.includes(q.dayKey)) (ticks[q.track] ||= {})[q.tick] = true;
  return ticks;
}

test('the questions come from the roadmaps: every Check yourself line, the LMS theory checklists and the Spark checklist', () => {
  assert.equal(new Set(ids(bank)).size, bank.length, 'one id per question');
  for (const track of ['aws', 'blockm', 'production', 'databricks', 'apis']) for (const day of sources[track].days) {
    let part = ''; const lines = [];
    for (const b of day.blocks) { if (b.t === 'label') part = b.text; else if (part === 'Check yourself' && b.t === 'list') lines.push(...b.items); }
    const mine = bank.filter(q => q.dayKey === `${track}:${day.key}` && q.kind === 'check');
    assert.deepEqual(mine.map(q => q.text), lines.map(i => i.text).filter(t => !/still not know/.test(t)), `${track} ${day.key}`);
  }
  // The LMS checklists: questions of the theory days, word for word; a task day's checklist is work, not questions.
  const lms = bank.filter(q => q.track === 'blockm' && q.kind === 'checklist');
  assert.ok(lms.length > 200 && lms.every(q => q.text.includes('?') && !q.graded));
  assert.ok(lms.some(q => q.text === '4.1.1. What is a database transaction?'));
  assert.ok(!lms.some(q => q.number >= 22), 'the SADA days are graded work');
  assert.ok(bank.some(q => q.dayKey === 'blockm:d19' && q.graded));
  const asks = sources.spark.flatMap(d => d.parts.flatMap(p => p.activities.flatMap(a => a.blocks.flatMap(b => b.items.flatMap(i => i.asks || [])))));
  assert.deepEqual(bank.filter(q => q.track === 'spark').map(q => q.text), asks);
});

test('only what was learned is asked: the question\'s own line must be ticked, and the day planned for today waits', () => {
  assert.deepEqual(RecallPlan.learned(bank, {}), []);
  const one = bank.find(q => q.dayKey === 'aws:d3');
  assert.deepEqual(ids(RecallPlan.learned(bank, { aws: { [one.tick]: true } })), [one.id], 'the other lines of the day stay out');
  const recall = {}, day = RecallPlan.forDay(recall, bank, ticked('aws:d1', 'aws:d2'), '2026-12-26', { skipDay: 'aws:d2' });
  assert.equal(day.questions.length, 5);
  assert.ok(day.questions.every(q => q.dayKey === 'aws:d1'));
  const none = {}; assert.deepEqual(RecallPlan.forDay(none, bank, {}, '2026-12-26'), { questions: [], changed: false });
  assert.deepEqual(none.days, {}, 'nothing is saved for a learner who has ticked nothing');
});

test('the day\'s questions stay the same, and unticking a line takes its question away unless it was answered', () => {
  const recall = {}, ticks = ticked('aws:d1', 'aws:d2', 'blockm:d1'), date = '2026-12-26';
  const first = RecallPlan.forDay(recall, bank, ticks, date);
  assert.equal(first.changed, true);
  const again = RecallPlan.forDay(JSON.parse(JSON.stringify(recall)), bank, { ...ticks, ...ticked('aws:d1', 'aws:d2', 'aws:d3', 'blockm:d1') }, date);
  assert.deepEqual([ids(again.questions), again.changed], [ids(first.questions), false], 'more ticks do not change today\'s list');
  const [a, b] = first.questions;
  recall.answers[a.id] = { [date]: 'knew' };
  delete ticks[a.track][a.tick]; delete ticks[b.track][b.tick];
  const after = RecallPlan.forDay(recall, bank, ticks, date);
  assert.ok(ids(after.questions).includes(a.id) && !ids(after.questions).includes(b.id));
  assert.equal(after.questions.length, 5, 'its place is filled');
  assert.equal(RecallPlan.forDay(recall, bank, ticks, date, { more: 5 }).questions.length, 10);
});

test('the ratings decide when a question comes back; knowing it three times in a row ends it', () => {
  const next = ratings => { const s = RecallPlan.state(ratings); return s.finished ? 'finished' : s.next; };
  assert.equal(next({ '2026-12-26': 'forgot' }), '2026-12-27');
  assert.equal(next({ '2026-12-26': 'partly' }), '2026-12-29');
  assert.equal(next({ '2026-12-26': 'knew' }), '2027-01-02');
  assert.equal(next({ '2026-12-26': 'knew', '2027-01-02': 'knew' }), '2027-01-23');
  assert.equal(next({ '2026-12-26': 'knew', '2027-01-02': 'partly', '2027-01-05': 'knew' }), '2027-01-26', 'partly keeps the place');
  assert.equal(next({ '2026-12-26': 'knew', '2027-01-02': 'forgot', '2027-01-03': 'knew' }), '2027-01-10', 'forgot starts again');
  assert.equal(next({ '2026-12-26': 'knew', '2027-01-02': 'knew', '2027-01-23': 'knew' }), 'finished');
  assert.deepEqual([next(undefined), next({ x: 'knew', '2026-12-26': 'other' })], [null, null]);
  // ChatGPT's scores do the same: 1 and 2 are "forgot", 3 is "partly", 4 and 5 are "knew".
  assert.deepEqual([1, 2, 3, 4, 5].map(score => next({ '2026-12-26': score })), ['2026-12-27', '2026-12-27', '2026-12-29', '2027-01-02', '2027-01-02']);
  assert.equal(next({ '2026-12-26': 4, '2027-01-02': 'knew', '2027-01-23': 5 }), 'finished');
  assert.deepEqual([0, 6, 4.5, '4', null].map(RecallPlan.levelOf), [null, null, null, null, null]);
});

test('ChatGPT\'s result block is read in the forms it may take, and a line without a clear score is not', () => {
  const { date, scores } = RecallPlan.parseResult(['Well done! Here is your result:', '```', 'LMS result 2026-12-26', 'aws:d5-24 = 4 | nothing', 'blockm:d3-31 = 2 | locks, and which level | blocks', '```',
    '- **[spark:v2-d3-t-1#0]**: 3/5 – the default is 200', '`databricks:d2-28` = **5**', 'apis:d1-20 = 1', 'aws:d1-26 = SCORE | WHAT I MISSED', 'aws:d1-27 = 45 | x', 'aws:d1-28 = 4.5 | x', 'other:d1-1 = 4 | x'].join('\r\n'));
  assert.equal(date, '2026-12-26');
  assert.deepEqual(scores, {
    'aws:d5-24': { score: 4, missed: '' }, 'blockm:d3-31': { score: 2, missed: 'locks, and which level | blocks' }, 'spark:v2-d3-t-1#0': { score: 3, missed: 'the default is 200' },
    'databricks:d2-28': { score: 5, missed: '' }, 'apis:d1-20': { score: 1, missed: '' },
  });
  assert.deepEqual(RecallPlan.parseResult(''), { date: null, scores: {} });
});

test('a pasted result is saved under its own day and only for that day\'s questions', () => {
  const recall = { days: { '2026-12-25': { 'aws:d1-26': 0 }, '2026-12-26': { 'aws:d5-24': 0, 'aws:d5-25': 1 } }, answers: { 'aws:d5-24': { '2026-12-26': 'knew' } }, missed: { 'aws:d5-24': 'old note', 'aws:d5-25': 'old note' } };
  const result = 'LMS result 2026-12-26\naws:d5-24 = 2 | the rerun\naws:d5-25 = 5 | nothing\naws:d9-9 = 5 | nothing';
  assert.deepEqual(RecallPlan.applyResult(recall, result, '2026-12-26'), { found: 3, saved: 2 });
  assert.deepEqual(recall.answers, { 'aws:d5-24': { '2026-12-26': 2 }, 'aws:d5-25': { '2026-12-26': 5 } }, 'the checked score replaces the own rating');
  assert.deepEqual(recall.missed, { 'aws:d5-24': 'the rerun' });
  // Yesterday's check, pasted after midnight, counts for yesterday.
  assert.deepEqual(RecallPlan.applyResult(recall, 'LMS result 2026-12-25\naws:d1-26 = 4 | nothing', '2026-12-26'), { found: 1, saved: 1 });
  assert.deepEqual(recall.answers['aws:d1-26'], { '2026-12-25': 4 });
  // A date in the future or a day without questions falls back to today.
  assert.deepEqual(RecallPlan.applyResult(recall, 'LMS result 2030-01-01\naws:d5-25 = 3', '2026-12-26'), { found: 1, saved: 1 });
  assert.deepEqual(recall.answers['aws:d5-25'], { '2026-12-26': 3 });
  assert.deepEqual(RecallPlan.applyResult({}, 'hello', '2026-12-26'), { found: 0, saved: 0 });
});

test('due questions come first, but never fill the day while there are new ones; every day is asked once before any twice', () => {
  const learned = RecallPlan.learned(bank, ticked('aws:d1', 'aws:d2', 'aws:d3', 'blockm:d1', 'blockm:d2'));
  const marks = { 'aws:d1': { on: '2026-12-20' }, 'aws:d2': { on: '2026-12-21' }, 'aws:d3': { on: '2026-12-22' }, 'blockm:d1': { on: '2026-12-23' }, 'blockm:d2': { on: '2026-12-24' } };
  const first = RecallPlan.pick(learned, {}, '2026-12-26', { marks });
  assert.deepEqual(first.map(q => q.dayKey), ['blockm:d2', 'aws:d3', 'blockm:d1', 'aws:d2', 'aws:d1'], 'the last finished day first, the roadmaps mixed');
  assert.ok(first.every(q => q.kind === 'check'), 'Check yourself before the long LMS questions');
  const answers = Object.fromEntries(first.map(q => [q.id, { '2026-12-26': 'forgot' }]));
  const second = RecallPlan.pick(learned, answers, '2026-12-27', { marks });
  assert.equal(second.filter(q => answers[q.id]).length, 3);
  assert.equal(new Set(ids(second)).size, 5);
  // With nothing new left, all due ones come.
  assert.equal(RecallPlan.pick(first, answers, '2026-12-27').length, 5);
  assert.equal(RecallPlan.pick(first, answers, '2026-12-26').length, 0, 'not due yet');
});

test('a learner who finishes a day every day meets every finished day\'s questions, and old answers stay small and mergeable', () => {
  const recall = {}, days = sources.aws.days.filter(d => d.number > 0).map(d => 'aws:' + d.key), seen = new Set();
  days.forEach((_, i) => {
    const date = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    const { questions } = RecallPlan.forDay(recall, bank, ticked(...days.slice(0, i)), date, { skipDay: days[i] });
    assert.ok(questions.every(q => days.slice(0, i).includes(q.dayKey)), `${date}: only finished days`);
    for (const q of questions) { (recall.answers[q.id] ||= {})[date] = 'knew'; seen.add(q.dayKey); }
  });
  assert.equal(seen.size, days.length - 1);
  // Two devices rate different questions: both ratings survive the merge.
  const before = { recall: structuredClone(recall) }, a = structuredClone(before), b = structuredClone(before);
  a.recall.answers['aws:x'] = { '2026-12-30': 'knew' }; b.recall.answers['aws:y'] = { '2026-12-30': 'forgot' };
  const merged = ProgressPatch.apply(ProgressPatch.apply(before, ProgressPatch.diff(before, a)), ProgressPatch.diff(before, b));
  assert.deepEqual([merged.recall.answers['aws:x'], merged.recall.answers['aws:y']], [{ '2026-12-30': 'knew' }, { '2026-12-30': 'forgot' }]);
});

test('a lesson\'s warm-up asks about one, three and seven days back, only from ticked lines of its own roadmap', () => {
  const all = ticked(...bank.map(q => q.dayKey));
  assert.deepEqual(RecallPlan.warmup(bank, all, 'aws', 12).map(q => q.number), [11, 9, 5]);
  assert.deepEqual(RecallPlan.warmup(bank, all, 'aws', 4).map(q => q.number), [3, 1, 2]);
  assert.deepEqual(RecallPlan.warmup(bank, all, 'aws', 1), []);
  assert.deepEqual(RecallPlan.warmup(bank, ticked('blockm:d1'), 'aws', 12), []);
  const [out] = RecallPlan.warmup(bank, all, 'aws', 12);
  assert.ok(!ids(RecallPlan.warmup(bank, all, 'aws', 12, [out.id])).includes(out.id), 'not a question Today already asks');
});
