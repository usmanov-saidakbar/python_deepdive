// Property tests: each rule is checked on thousands of seeded random cases, so a
// failure prints a reproducible counterexample instead of passing by luck.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../public/prep-engine');
const Career = require('../public/career-plan');
const ProgressPatch = require('../public/progress-patch');
const { createService, items, randomLab, expected, summary } = require('../lib/competence');
const catalog = require('../data/preparation-catalog.json');
const leetcode = require('../data/leetcode-plan.json');

function generator(seed) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { next, int: n => Math.floor(next() * n), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p };
}
const RATINGS = ['help', 'hard', 'ok', 'easy'];
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const CAPS = { Easy: 180, Medium: 90, Hard: 60 };
const HARD_DAYS = { Easy: 3, Medium: 3, Hard: 2 };
const day = engine.dayNumber;
const rank = d => (d === null ? Infinity : day(d)); // null = never due (retired)
const later = (a, b) => (a === b ? 0 : rank(a) - rank(b));
// A history the way the page writes it: unique days, the shown review date at index 3.
function history(g, difficulty, start = '2026-01-01') {
  const log = []; let date = start;
  for (let i = 0, n = 1 + g.int(9); i < n; i++) {
    const shown = engine.state(log, difficulty, date).due;
    log.push(shown && g.chance(0.7) ? [date, g.pick(RATINGS), null, shown] : [date, g.pick(RATINGS)]);
    const st = engine.state(log, difficulty, date), roll = g.next();
    if (st.due && roll < 0.5) date = st.due; // on time
    else if (st.due && roll < 0.75) date = engine.addDays(st.due, 1 + g.int(40)); // late
    else date = engine.addDays(date, 1 + g.int(10)); // early or a first attempt
  }
  return { log, next: date };
}

test('scheduler: Needed help returns tomorrow; Hard within the policy and never later than a sooner review', () => {
  const g = generator(1);
  for (let i = 0; i < 4000; i++) {
    const difficulty = g.pick(DIFFICULTIES), { log, next } = history(g, difficulty);
    const before = engine.state(log, difficulty, next);
    const help = engine.state([...log, [next, 'help']], difficulty, next);
    assert.equal(help.due, engine.addDays(next, 1));
    const hard = engine.state([...log, [next, 'hard']], difficulty, next);
    const gap = day(hard.due) - day(next);
    assert.ok(gap >= 1 && gap <= HARD_DAYS[difficulty], JSON.stringify({ log, next, difficulty, due: hard.due }));
    if (before.due && before.due > next) assert.ok(hard.due <= before.due, JSON.stringify({ log, next, difficulty }));
  }
});

test('scheduler: for the same history a better rating never gives an earlier review', () => {
  const g = generator(2);
  for (let i = 0; i < 4000; i++) {
    const difficulty = g.pick(DIFFICULTIES), { log, next } = history(g, difficulty);
    const shown = engine.state(log, difficulty, next).due;
    const dues = RATINGS.map(r => engine.state([...log, shown ? [next, r, null, shown] : [next, r]], difficulty, next).due);
    for (let k = 1; k < dues.length; k++) assert.ok(later(dues[k], dues[k - 1]) >= 0, JSON.stringify({ log, next, difficulty, dues }));
  }
});

test('scheduler: early practice never moves the due date, never counts as spaced and never retires', () => {
  const g = generator(3);
  for (let i = 0; i < 4000; i++) {
    const difficulty = g.pick(DIFFICULTIES), { log } = history(g, difficulty);
    const last = log.at(-1)[0], before = engine.state(log, difficulty, last);
    if (!before.due || day(before.due) - day(last) < 2) continue;
    const early = engine.addDays(last, 1 + g.int(day(before.due) - day(last) - 1));
    for (const r of ['ok', 'easy']) {
      const after = engine.state([...log, [early, r, null, before.due]], difficulty, early);
      assert.equal(after.due, before.due); assert.ok(after.streak <= before.streak); assert.equal(after.retired, before.retired);
      assert.ok(after.stability <= before.stability + 1e-9);
    }
  }
});

test('scheduler: daily repeats can never beat re-solving on the scheduled dates', () => {
  for (const difficulty of DIFFICULTIES) for (const rating of ['ok', 'easy']) {
    const onTime = [], spam = []; let date = '2026-01-01';
    for (let i = 0; i < 6; i++) { onTime.push([date, rating]); date = engine.state(onTime, difficulty, date).due || date; }
    for (let d = '2026-01-01'; d <= onTime.at(-1)[0]; d = engine.addDays(d, 1)) spam.push([d, rating]);
    const end = onTime.at(-1)[0];
    assert.ok(later(engine.state(spam, difficulty, end).due, engine.state(onTime, difficulty, end).due) <= 0, difficulty + ' ' + rating);
  }
});

test('scheduler: intervals stay within 1 day and the cap, and a later success never shortens the next interval', () => {
  const g = generator(4);
  for (let i = 0; i < 3000; i++) {
    const difficulty = g.pick(DIFFICULTIES), { log, next } = history(g, difficulty);
    const st = engine.state(log, difficulty, next);
    assert.ok(st.stability >= 1 && st.stability <= CAPS[difficulty]);
    if (st.due) { const gap = day(st.due) - day(log.at(-1)[0]); assert.ok(gap >= 1 && gap <= CAPS[difficulty]); }
    if (!st.due || st.retired) continue;
    const rating = g.pick(['ok', 'easy']);
    let previous = -Infinity;
    for (let late = 0; late <= 60; late += 5) {
      const date = engine.addDays(st.due, late), after = engine.state([...log, [date, rating, null, st.due]], difficulty, date);
      const gap = after.due === null ? Infinity : day(after.due) - day(date);
      assert.ok(gap >= previous, JSON.stringify({ log, rating, late })); previous = gap;
    }
  }
});

test('scheduler: replay ignores input order, invalid entries and future entries; same-day edits keep the last rating', () => {
  const g = generator(5);
  for (let i = 0; i < 2000; i++) {
    const difficulty = g.pick(DIFFICULTIES), { log, next } = history(g, difficulty);
    const shuffled = [...log].sort(() => g.next() - 0.5);
    const noisy = [...shuffled, ['2026-02-30', 'ok'], [next, 'bogus'], ['2099-01-01', 'easy'], null, 'x'];
    assert.deepEqual(engine.state(noisy, difficulty, next), engine.state(log, difficulty, next));
  }
  const edited = engine.state([['2026-03-01', 'easy'], ['2026-03-01', 'help']], 'Medium', '2026-03-01');
  assert.equal(edited.last[1], 'help'); assert.equal(edited.due, '2026-03-02');
});

test('scheduler: only Easy questions retire, after two spaced Easy ratings, and a struggle restarts reviews', () => {
  const easy = engine.state([['2026-01-01', 'easy'], ['2026-01-31', 'easy']], 'Easy', '2026-01-31');
  assert.equal(easy.retired, true); assert.equal(easy.due, null);
  for (const difficulty of ['Medium', 'Hard']) {
    const log = []; let date = '2026-01-01';
    for (let i = 0; i < 8; i++) { log.push([date, 'easy']); date = engine.state(log, difficulty, date).due; }
    assert.equal(engine.state(log, difficulty, date).retired, false); assert.ok(date);
  }
  const restarted = engine.state([['2026-01-01', 'easy'], ['2026-01-31', 'easy'], ['2026-03-01', 'hard']], 'Easy', '2026-03-01');
  assert.equal(restarted.retired, false); assert.ok(restarted.due > '2026-03-01');
});

test('scheduler: a re-solve on the review date it was shown stays on time after the rules change', () => {
  // Rules that lengthen the interval make the computed due date later than the one shown.
  const shown = '2026-01-08', log = [['2026-01-01', 'ok'], ['2026-01-05', 'ok', null, '2026-01-05']];
  const st = engine.state(log, 'Medium', '2026-01-05');
  assert.equal(st.streak, 2, 'a re-solve on or after the date shown counts as spaced');
  const early = engine.state([['2026-01-01', 'ok'], ['2026-01-05', 'ok', null, shown]], 'Medium', '2026-01-05');
  assert.equal(early.streak, 1, 'before both the shown and the computed date it is early practice');
});

const naiveQueue = (problems, progress, today) => {
  const candidates = problems.map(p => ({ p, st: engine.state(progress.log?.[p.id], p.difficulty, today) }))
    .filter(x => x.st.due && x.st.due <= today && x.st.last[0] !== today)
    .map(x => ({ ...x, score: (1 - x.st.recall) * 100 + Math.min(20, x.st.lapses * 4) + (x.p.difficulty === 'Hard' ? 4 : 0) }));
  const result = []; let previous = '';
  while (candidates.length) {
    candidates.sort((a, b) => (b.score - (b.p.topic === previous ? 10 : 0)) - (a.score - (a.p.topic === previous ? 10 : 0)) || a.p.id.localeCompare(b.p.id));
    const next = candidates.shift(); result.push(next); previous = next.p.topic;
  }
  return result;
};
test('review queue equals the greedy definition (highest priority, 10-point same-topic penalty)', () => {
  const g = generator(6);
  for (let i = 0; i < 300; i++) {
    const today = engine.addDays('2026-06-01', g.int(200)), problems = [], progress = { log: {} };
    for (let k = 0, n = g.int(80); k < n; k++) {
      const p = { id: 'p' + k + g.pick(['', ':a', '-b']), topic: g.pick(['sql', 'py', 'spark', 'joins']), difficulty: g.pick(DIFFICULTIES) };
      problems.push(p); progress.log[p.id] = history(g, p.difficulty, engine.addDays(today, -g.int(150))).log;
    }
    const fast = engine.reviewQueue(problems, progress, today).map(x => x.p.id);
    assert.deepEqual(fast, naiveQueue(problems, progress, today).map(x => x.p.id));
  }
});

function randomLearner(g, today) {
  const problems = [...leetcode.problems.map(p => ({ ...p, platform: 'LeetCode', skills: catalog.topicSkills[p.topic] || [] })), ...catalog.problems].filter(() => g.chance(0.6));
  const progress = { log: {}, skills: {}, lessons: {}, courseProgress: {}, profile: { target: 1 + g.int(3), focus: g.pick(['all', 'SQL', 'Python', 'PySpark']) } };
  if (g.chance(0.3)) progress.profile.requiredSkills = catalog.skills.filter(() => g.chance(0.1)).map(s => s.id);
  if (g.chance(0.3)) progress.assessmentSignals = catalog.skills.filter(() => g.chance(0.08)).map(s => ({ skill: s.id, incorrect: true }));
  for (const s of catalog.skills) if (g.chance(0.4)) progress.skills[s.id] = { level: g.int(4), date: engine.addDays(today, -g.int(60)) };
  for (const l of catalog.lessons) if (g.chance(0.3)) progress.courseProgress[l.videoId] = g.pick(['done', 'in_progress']);
  for (const p of problems) if (g.chance(0.4)) progress.log[p.id] = history(g, p.difficulty, engine.addDays(today, -g.int(200))).log;
  return { problems, progress };
}
test('daily plan: one big topic or two small, four problems, reviews at most two while new problems remain, prerequisites first', () => {
  const g = generator(7);
  for (let i = 0; i < 250; i++) {
    const today = engine.addDays('2026-06-01', g.int(200)), { problems, progress } = randomLearner(g, today);
    if (g.chance(0.2)) for (const id of Object.keys(progress.skills)) if (g.chance(0.3)) progress.skills[id] = { ...progress.skills[id], date: today };
    const plan = engine.dailyPlan(catalog, problems, progress, today);
    const topics = plan.tasks.filter(t => t.type === 'learn'), work = plan.tasks.filter(t => t.problem);
    assert.ok(topics.length <= 2);
    if (topics.length === 2) assert.ok(topics.every(t => t.size === 'small'), 'two topics only when both are small');
    for (const t of topics) assert.equal(t.size, t.minutes >= engine.BIG_TOPIC_MINUTES ? 'big' : 'small');
    assert.ok(work.length <= engine.PROBLEMS_PER_DAY);
    assert.equal(plan.minutes, plan.tasks.reduce((n, t) => n + t.minutes, 0));
    assert.ok(plan.tasks.every(t => t.minutes > 0));
    const ids = work.map(t => t.problem.id);
    assert.equal(new Set(ids).size, ids.length, 'a problem appears once');
    const reviews = work.filter(t => t.type === 'review'), practice = work.filter(t => t.type === 'practice');
    assert.ok(reviews.length <= engine.MAX_REVIEWS || practice.length < engine.PROBLEMS_PER_DAY - engine.MAX_REVIEWS, 'more than two reviews only when new problems ran out');
    if (work.length < engine.PROBLEMS_PER_DAY) assert.equal(reviews.length, plan.dueCount, 'a short day leaves no due review behind');
    const evidence = engine.knowledge(catalog.skills, problems, progress, today);
    const studied = new Set(topics.filter(t => t.stage === 1 && !t.revisit).map(t => t.skill.id));
    for (const t of plan.tasks) {
      const st = t.problem && engine.state(progress.log[t.problem.id], t.problem.difficulty, today);
      if (t.type === 'review') { assert.ok(st.due && st.due <= today && st.last[0] !== today); assert.equal(st.retired, false); }
      if (t.type === 'practice') {
        assert.equal(st.started, false);
        assert.ok(t.problem.skills.every(id => evidence.get(id).level >= 1 || studied.has(id)), 'practice waits for every prerequisite');
        assert.ok(!t.problem.careerStage || t.problem.careerStage <= progress.profile.target);
      }
      if (t.type === 'learn') {
        assert.ok(t.skill.requires.every(id => evidence.get(id).level >= 1), 'teach prerequisites first');
        assert.notEqual(progress.skills[t.skill.id]?.date, today, 'a topic studied today waits for another day');
        assert.equal(t.stage, t.revisit ? evidence.get(t.skill.id).level : Math.min(3, evidence.get(t.skill.id).level + 1));
      }
    }
    assert.deepEqual(engine.dailyPlan(catalog, problems, progress, today), plan, 'deterministic');
  }
});

test('skill evidence: a struggle stops asking for a revisit once the same problem is solved', () => {
  const today = '2026-03-01', problems = [{ id: 'q', skills: ['sql-basics'] }];
  const evidence = log => engine.knowledge(catalog.skills, problems, { log: { q: log } }, today).get('sql-basics');
  assert.ok(evidence([['2026-02-20', 'help']]).help > 0);
  assert.equal(evidence([['2026-02-20', 'help'], ['2026-02-25', 'ok']]).help, 0);
  assert.ok(evidence([['2026-02-20', 'ok'], ['2026-02-25', 'hard']]).help > 0, 'a newer struggle still counts');
  assert.equal(evidence([['2025-11-01', 'help']]).help, 0, 'older than 60 days');
});

test('sync outbox: compaction never changes the merged result', () => {
  const g = generator(8);
  const value = depth => depth > 1 || g.chance(0.4) ? g.pick([1, 'x', true, null, [1, 2]]) : Object.fromEntries(Array.from({ length: g.int(4) }, () => [g.pick(['a', 'b', 'c']), value(depth + 1)]));
  const days = ['2026-01-01', '2026-01-02', '2026-01-03'];
  for (let i = 0; i < 3000; i++) {
    const base = { a: value(0), log: { q: [[days[0], 'ok']] } }, changes = [];
    for (let k = 0, n = g.int(25); k < n; k++) {
      if (g.chance(0.3)) { const d = g.pick(days); changes.push({ path: ['log', g.pick(['q', 'r'])], day: d, value: [d, g.pick(RATINGS)], remove: g.chance(0.2) }); }
      else {
        const path = Array.from({ length: g.int(3) }, () => g.pick(['a', 'b', 'c', 'log']));
        changes.push({ path, value: path.length ? value(1) : { a: value(1) }, remove: g.chance(0.2) }); // progress itself is always an object
      }
    }
    const compacted = ProgressPatch.compact(changes);
    assert.deepEqual(ProgressPatch.apply(base, compacted), ProgressPatch.apply(base, changes));
  }
  const notes = Array.from({ length: 20000 }, (_, i) => ({ path: ['notes', 'log'], value: 'draft ' + i }));
  assert.equal(ProgressPatch.compact(notes).length, 1, 'a long offline edit stays one change');
  assert.throws(() => ProgressPatch.apply({}, [{ path: [], value: 1 }]), /Invalid/, 'progress must stay an object');
  assert.throws(() => ProgressPatch.apply({}, [{ path: ['log', 'q'], day: '2026-01-03', value: ['2026-01-02', 'ok'] }]), /Invalid/, 'a solve day holds its own date');
});

test('quiz selection: unseen items first, then latest wrong answers, then correct answers asked longest ago', async () => {
  const map = new Map(), now = Date.UTC(2026, 0, 20), DAY = 86400000;
  const service = createService({ get: async k => structuredClone(map.get(k)), set: async (k, v) => map.set(k, structuredClone(v)) }, { now: () => now });
  const sql = items.filter(i => i.domain === 'sql').map(i => i.id);
  const answered = (at, results) => ({ kind: 'quiz', domainId: null, completedAt: at, assisted: false, results });
  map.set('competence:me', { attempts: [
    answered(now - 9 * DAY, [{ itemId: sql[0], correct: true }, { itemId: sql[1], correct: false }]),
    answered(now - 5 * DAY, [{ itemId: sql[2], correct: true }, { itemId: sql[1], correct: false }]),
    answered(now - 2 * DAY, [{ itemId: sql[3], correct: true }, { itemId: sql[4], correct: false, unknown: true }]),
  ], projects: {} });
  const first = await service.start('me', { kind: 'check', domainId: 'sql' });
  assert.equal(first.questions[0].id, sql[5], 'the only unseen item comes first');
  assert.deepEqual(new Set(first.questions.slice(1).map(q => q.id)), new Set([sql[1], sql[4]]), 'then every latest-wrong item');
  map.get('competence:me').attempts.pop();
  map.get('competence:me').attempts.push(answered(now - DAY, [{ itemId: sql[5], correct: true }, { itemId: sql[1], correct: true }, { itemId: sql[4], correct: true }]));
  const second = await service.start('me', { kind: 'check', domainId: 'sql' });
  assert.deepEqual(second.questions.map(q => q.id), [sql[0], sql[2], sql[3]], 'oldest correct answers next');
});

test('practical checks: variants are deterministic per seed, statistically independent and keep the edge cases', () => {
  // The old generator repeated every 4th status and alternated amount parity in every
  // variant: equal-status pairs 4 rows apart were 100%, equal-parity neighbours 0%.
  let sameStatus = 0, statusPairs = 0, sameParity = 0, parityPairs = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const variant = randomLab('python-batch', seed);
    assert.deepEqual(randomLab('python-batch', seed), variant);
    const rows = variant[1].events.filter(e => /^e\d$/.test(e.event_id));
    assert.equal(rows.length, 12);
    for (let k = 0; k + 4 < rows.length; k++) { statusPairs++; if (rows[k].status === rows[k + 4].status) sameStatus++; }
    for (let k = 0; k + 1 < rows.length; k++) { parityPairs++; if (parseInt(rows[k].amount) % 2 === parseInt(rows[k + 1].amount) % 2) sameParity++; }
  }
  const status = sameStatus / statusPairs, parity = sameParity / parityPairs;
  assert.ok(status > 0.58 && status < 0.67, 'independent rows: 0.25² + 0.75² = 0.625, got ' + status);
  assert.ok(parity > 0.45 && parity < 0.55, 'independent parities: 0.5, got ' + parity);
  for (const id of ['python-batch', 'sql-cohort', 'spark-latest']) for (let seed = 1; seed <= 50; seed++) {
    const cases = randomLab(id, seed); assert.equal(cases.length, 8); assert.deepEqual(expected(id, cases[0]), []);
  }
});

test('pace: problems rated Needed help and finished skill checks count as done; each day counts the share of its checklist', () => {
  const p = { profile: { daysPerWeek: 5 }, skills: {}, lessons: {}, checked: {},
    log: { q: [['2026-01-10', 'help']] },
    routines: { '2026-01-01': { tasks: [] }, '2026-01-10': { tasks: [{ type: 'practice', problemId: 'q', minutes: 20 }, { type: 'checkpoint', action: { id: 'check:sql', kind: 'check', domainId: 'sql' }, minutes: 12 }] } } };
  const local = new Date(2026, 0, 10, 15).getTime();
  const state = { ...summary({}), activity: [{ id: 'a', kind: 'quiz', domainId: 'sql', completedAt: local }] };
  assert.equal(Career.estimates(catalog, p, state, '2026-01-15').recentPace, 1 / 14);
  p.routines['2026-01-10'].tasks.push({ type: 'learn', skillId: 'sql-basics', minutes: 40 });
  assert.equal(Career.estimates(catalog, p, state, '2026-01-15').recentPace, 32 / 72 / 14);
  p.checked['routine:2026-01-10:learn:sql-basics'] = true;
  assert.equal(Career.estimates(catalog, p, state, '2026-01-15').recentPace, 1 / 14);
});

test('scheduler: cleanLog keeps the last valid entry per day, in date order (fast path equals the definition)', () => {
  const reference = (entries, today) => {
    const days = new Map();
    for (const e of Array.isArray(entries) ? entries : []) if (Array.isArray(e) && Number.isFinite(day(e[0])) && RATINGS.includes(e[1]) && (!today || e[0] <= today)) days.set(e[0], e);
    return [...days.values()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  };
  const g = generator(41);
  for (let i = 0; i < 20000; i++) {
    const log = [];
    for (let j = 0, n = g.int(8); j < n; j++) {
      const kind = g.int(10), date = kind === 0 ? '2026-02-30' : engine.addDays('2026-03-01', g.int(12));
      log.push(kind === 1 ? 'x' : kind === 2 ? [date, 'meh'] : [date, g.pick(RATINGS)]);
    }
    if (g.chance(0.5)) log.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    const today = g.chance(0.7) ? engine.addDays('2026-03-01', g.int(14)) : undefined;
    assert.deepEqual(engine.cleanLog(log, today), reference(log, today), JSON.stringify({ log, today }));
  }
});

// Completes a day's plan the way the forecast does: every task rated "Solved".
function completeDay(progress, tasks, date) {
  for (const t of tasks) {
    if (!t.problem) continue;
    const log = (progress.log[t.problem.id] || []).filter(e => e[0] !== date);
    progress.log[t.problem.id] = [...log, [date, 'ok']];
  }
}

test('daily plan: no problem is skipped forever, whatever its length', () => {
  const g = generator(43);
  const learned = Object.fromEntries(catalog.skills.map(s => [s.id, { level: 3, date: '2026-01-01' }]));
  for (let c = 0; c < 24; c++) {
    const problems = catalog.problems.filter(() => g.chance(0.35)).map(p => ({ ...p, minutes: g.pick([8, 15, 20, 30, 35, 45, 60, 90, 180]) }));
    const progress = { profile: { target: 3, focus: 'all' }, skills: learned, lessons: {}, log: {} };
    let date = '2026-01-01';
    for (let d = 0; d < 400 && problems.some(p => !progress.log[p.id]); d++, date = engine.addDays(date, 1)) {
      const plan = engine.dailyPlan(catalog, problems, progress, date);
      assert.ok(plan.tasks.filter(t => t.problem).length <= engine.PROBLEMS_PER_DAY);
      completeDay(progress, plan.tasks, date);
    }
    const left = problems.filter(p => !progress.log[p.id]).map(p => `${p.id} (${p.minutes} min)`);
    assert.deepEqual(left, []);
  }
});

test('skill needs: a goal topic at Can explain leaves the plan unless stale, struggling or mid-lesson', () => {
  const today = '2026-03-01', skill = catalog.skills.find(s => !(s.requires || []).length && (s.lessonIds || []).length >= 2);
  const progress = extra => ({ profile: { prioritySkills: [skill.id], target: 3 }, lessons: {}, log: {}, ...extra });
  const needs = p => engine.skillNeeds(catalog.skills, p, catalog.problems, today, 3).map(x => x.skill.id);
  assert.ok(!needs(progress({ skills: { [skill.id]: { level: 3, date: '2026-02-20' } } })).includes(skill.id), 'mastered and recently checked');
  assert.ok(needs(progress({ skills: { [skill.id]: { level: 3, date: '2026-01-15' } } })).includes(skill.id), 'a month without a check');
  assert.ok(needs(progress({ skills: { [skill.id]: { level: 3, date: '2026-02-20' } }, lessons: { [skill.lessonIds[0]]: { status: 'in_progress', dirty: true } } })).includes(skill.id), 'a lesson in progress');
  const problem = catalog.problems.find(p => p.skills.length === 1 && !(catalog.skills.find(s => s.id === p.skills[0]).requires || []).length);
  assert.ok(needs({ profile: { target: 3 }, lessons: {}, skills: { [problem.skills[0]]: { level: 3, date: '2026-02-20' } }, log: { [problem.id]: [['2026-02-28', 'help']] } }).includes(problem.skills[0]), 'a recent struggle');
});

test('daily plan: a large review backlog never stops new problems while they remain', () => {
  const g = generator(47);
  for (let c = 0; c < 30; c++) {
    // Many problems due today, and new problems available.
    const log = Object.fromEntries(catalog.problems.slice(0, 30).map(p => [p.id, [['2026-02-27', 'help']]]));
    const skills = Object.fromEntries(catalog.skills.map(s => [s.id, { level: 1, date: '2026-01-01' }]));
    const progress = { profile: { target: 3, focus: 'all' }, skills, lessons: {}, log };
    let date = engine.addDays('2026-02-28', g.int(5));
    for (let d = 0; d < 6; d++, date = engine.addDays(date, 1)) {
      const plan = engine.dailyPlan(catalog, catalog.problems, progress, date);
      assert.equal(plan.tasks.filter(t => t.type === 'review').length, engine.MAX_REVIEWS, date);
      assert.equal(plan.tasks.filter(t => t.type === 'practice').length, engine.PROBLEMS_PER_DAY - engine.MAX_REVIEWS, date);
      completeDay(progress, plan.tasks, date);
    }
  }
});

test('routine: a checkpoint comes on top of the topics and four problems; a project gets an hour', () => {
  const skills = Object.fromEntries(catalog.skills.map(s => [s.id, { level: 3, date: '2026-03-01' }]));
  const progress = { profile: { target: 3, focus: 'all' }, skills, lessons: {}, log: {} };
  const base = engine.dailyPlan(catalog, catalog.problems, progress, '2026-03-02');
  const project = { id: 'project:warehouse', kind: 'project', projectId: 'warehouse', minutes: 30, skills: ['data-modeling'] };
  const day = Career.dayPlan(catalog, catalog.problems, progress, project, '2026-03-02');
  assert.equal(day.tasks[0].type, 'checkpoint'); assert.equal(day.tasks[0].minutes, Career.PROJECT_BLOCK_MINUTES);
  assert.deepEqual(day.tasks.slice(1), base.tasks, 'the rest of the day is unchanged');
  const check = Career.dayPlan(catalog, catalog.problems, progress, { ...project, id: 'check:sql', kind: 'check', domainId: 'sql', minutes: 12 }, '2026-03-02');
  assert.equal(check.tasks[0].minutes, 12);
  const unfamiliar = Career.dayPlan(catalog, catalog.problems, { ...progress, skills: {} }, project, '2026-03-02');
  assert.ok(!unfamiliar.tasks.some(t => t.type === 'checkpoint'), 'a checkpoint waits for its topics');
});

test('forecast: every level is reachable, levels come in order, and more study days never mean more days', () => {
  const state = summary({}, Date.parse('2026-03-01T09:00:00Z'));
  const learner = daysPerWeek => ({ profile: { daysPerWeek, focus: 'all' }, skills: {}, lessons: {}, log: {}, routines: {}, checked: {} });
  const days = {};
  for (const d of [3, 5, 7]) {
    const r = Career.forecast(catalog, catalog.problems, learner(d), state, '2026-03-01');
    const [junior, middle, strong] = r.levels.map(l => l.days);
    assert.ok(junior > 0 && junior <= middle && middle <= strong && strong <= r.horizon, `${d}: ${junior}/${middle}/${strong}`);
    assert.ok(r.levels.every(l => l.topics > 0 && l.problems > 0));
    days[d] = r.levels.map(l => l.days);
  }
  for (let i = 0; i < 3; i++) assert.ok(days[7][i] <= days[5][i] && days[5][i] <= days[3][i], 'more days per week');
});
