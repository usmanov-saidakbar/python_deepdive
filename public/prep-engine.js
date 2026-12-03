/* Explainable personal-practice heuristics. No fitted memory model or claim of certification.
 * Shared by the browser and Node tests; old [date, result, source] solve logs remain valid. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PrepEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DAY = 86400000;
  const outcomes = new Set(['help', 'ok', 'easy']);
  function dayNumber(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
    const ts = Date.parse(iso + 'T00:00:00Z');
    return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === iso ? ts / DAY : NaN;
  }
  const addDays = (iso, n) => new Date((dayNumber(iso) + n) * DAY).toISOString().slice(0, 10);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  function cleanLog(entries, today) {
    const days = new Map();
    for (const e of Array.isArray(entries) ? entries : []) {
      if (Array.isArray(e) && Number.isFinite(dayNumber(e[0])) && outcomes.has(e[1]) && (!today || e[0] <= today)) days.set(e[0], e);
    }
    return [...days.values()].sort((a, b) => a[0].localeCompare(b[0]));
  }
  function state(entries, difficulty = 'Medium', today) {
    const log = cleanLog(entries, today);
    const factor = { Easy: 1.2, Medium: 1, Hard: 0.8 }[difficulty] || 1;
    let stability = 0, ease = 2.3, lapses = 0, streak = 0, lastDate = null, due = null;
    for (const [date, result] of log) {
      const elapsed = lastDate ? dayNumber(date) - dayNumber(lastDate) : 0;
      if (result === 'help') {
        lapses++; streak = 0; ease = clamp(ease - 0.2, 1.3, 3);
        stability = stability ? clamp(stability * 0.35, 1, 3) : 1;
      } else {
        // Extra practice before the scheduled date cannot manufacture mastery.
        const spaced = !lastDate || elapsed >= Math.max(1, Math.round(stability * 0.75));
        if (spaced) {
          streak++;
          const recall = stability ? Math.pow(0.9, elapsed / stability) : 0.9;
          const recovery = 1 + Math.min(0.35, (1 - recall) * 0.5);
          stability = stability
            ? stability * ease * (result === 'easy' ? 1.3 : 1) * recovery
            : (result === 'easy' ? 6 : 3) * factor;
          ease = clamp(ease + (result === 'easy' ? 0.15 : 0), 1.3, 3);
        }
      }
      stability = clamp(stability, 1, 180);
      const interval = result === 'help' ? 1 : Math.round(stability);
      // Early successful practice doesn't move the existing due date further out.
      if (!due || result === 'help' || date >= due) due = addDays(date, interval);
      lastDate = date;
    }
    const last = log.at(-1) || null;
    const elapsed = last && today ? Math.max(0, dayNumber(today) - dayNumber(last[0])) : 0;
    const recall = stability ? Math.pow(0.9, elapsed / stability) : 0;
    const mastered = streak >= 3 && stability >= 30;
    return { log, last, due, started: !!last, stability, ease, lapses, streak, recall, mastered, stage: streak };
  }
  function reviewQueue(problems, progress, today) {
    const candidates = problems.map(p => ({ p, st: state(progress.log?.[p.id], p.difficulty, today) }))
      .filter(x => x.st.due && x.st.due <= today && x.st.last[0] !== today)
      .map(x => ({ ...x, score: (1 - x.st.recall) * 100 + Math.min(20, x.st.lapses * 4) + (x.p.difficulty === 'Hard' ? 4 : 0) }));
    const result = [];
    let previous = '';
    while (candidates.length) {
      candidates.sort((a, b) => (b.score - (b.p.topic === previous ? 10 : 0)) - (a.score - (a.p.topic === previous ? 10 : 0)) || a.p.id.localeCompare(b.p.id));
      const next = candidates.shift(); result.push(next); previous = next.p.topic;
    }
    return result;
  }
  const competency = (progress, id) => clamp(Number(progress.skills?.[id]?.level) || 0, 0, 3);
  function skillNeeds(skills, progress, problems, today, target = 2) {
    const weaknesses = new Map();
    for (const p of problems) {
      const st = state(progress.log?.[p.id], p.difficulty, today);
      if (st.last?.[1] === 'help') {
        const age = dayNumber(today) - dayNumber(st.last[0]);
        for (const id of p.skills || []) weaknesses.set(id, (weaknesses.get(id) || 0) + Math.max(0.2, 1 - age / 30));
      }
    }
    return skills.filter(s => s.level <= target).map(skill => {
      const level = competency(progress, skill.id);
      const missing = (skill.requires || []).filter(id => competency(progress, id) < 1);
      const weak = weaknesses.get(skill.id) || 0;
      const stale = progress.skills?.[skill.id]?.date && dayNumber(today) - dayNumber(progress.skills[skill.id].date) > 30;
      return { skill, level, missing, score: (3 - level) * 8 + weak * 18 + (stale ? 6 : 0) - skill.level * 2,
        reason: weak ? 'Recent attempts needed help in this area.' : stale ? 'You last assessed this skill over a month ago; check it again.' : level === 0 ? 'Build this prerequisite before related questions.' : level < 2 ? 'Move from understanding to an independent working example.' : 'Practise explaining tradeoffs and reviewing another approach.' };
    }).filter(x => x.missing.length === 0 && (x.level < 3 || x.score > 6)).sort((a, b) => b.score - a.score || skills.indexOf(a.skill) - skills.indexOf(b.skill));
  }
  function dailyPlan(catalog, problems, progress, today) {
    const budget = clamp(Number(progress.profile?.minutes) || 60, 15, 180);
    const target = clamp(Number(progress.profile?.target) || 2, 1, 3);
    const focus = progress.profile?.focus || 'all';
    const applicable = p => focus === 'all' || (p.skills || []).some(id => catalog.skills.find(s => s.id === id)?.area === focus);
    let remaining = budget;
    const tasks = [];
    const due = reviewQueue(problems, progress, today).filter(x => applicable(x.p));
    // Keep learning time available even when the review backlog is large.
    for (const item of due) {
      const minutes = Math.min(item.p.minutes || 20, 20, budget);
      if (minutes > remaining || budget - remaining + minutes > (budget < 30 ? budget : budget * 0.5)) continue;
      tasks.push({ type: 'review', problem: item.p, minutes, reason: `${Math.round(item.st.recall * 100)}% estimated recall; ${item.st.lapses} attempt(s) needed help.` });
      remaining -= minutes;
    }
    const needs = skillNeeds(catalog.skills, progress, problems, today, target).filter(x => focus === 'all' || x.skill.area === focus);
    const learn = needs[0];
    const usedPlatforms = new Map();
    for (const p of problems) if ((progress.log?.[p.id] || []).length) usedPlatforms.set(p.platform, (usedPlatforms.get(p.platform) || 0) + 1);
    const fresh = problems.filter(p => !state(progress.log?.[p.id], p.difficulty, today).started && applicable(p)
      && (p.skills || []).every(id => competency(progress, id) >= 1)
      && (p.skills || []).every(id => (catalog.skills.find(s => s.id === id)?.level || 1) <= target)
      && (!p.careerStage || p.careerStage <= target));
    // Rotate platforms as attempts accumulate; prioritise the skill being learned.
    fresh.sort((a, b) => {
      const score = p => (learn && p.skills?.includes(learn.skill.id) ? 10 : 0) - (usedPlatforms.get(p.platform) || 0) * 2 - ({Easy: 0, Medium: 2, Hard: 5}[p.difficulty] || 0);
      return score(b) - score(a) || a.id.localeCompare(b.id);
    });
    if (learn && remaining >= 10) {
      const nextPractice = fresh.find(p => (p.minutes || 20) <= remaining - 10);
      const reserve = nextPractice ? nextPractice.minutes || 20 : 0;
      const minutes = Math.min(learn.skill.minutes || 25, remaining - reserve, 30);
      tasks.push({ type: 'learn', skill: learn.skill, minutes, reason: learn.reason }); remaining -= minutes;
    }
    for (const p of fresh) {
      const minutes = p.minutes || 20;
      if (minutes > remaining || tasks.filter(t => t.type === 'practice').length >= 2) continue;
      tasks.push({ type: 'practice', problem: p, minutes, reason: 'Prerequisites learned. Apply them to a fresh problem.' }); remaining -= minutes;
    }
    if (!tasks.some(t => t.type === 'practice') && remaining >= 10) {
      const second = needs.find(x => x !== learn && x.skill.area !== learn?.skill.area);
      if (second) {
        const minutes = Math.min(second.skill.minutes || 25, remaining, 30);
        tasks.push({ type: 'learn', skill: second.skill, minutes, reason: second.reason });
        remaining -= minutes;
      }
    }
    return { tasks, budget, used: budget - remaining, dueCount: due.length, needs };
  }
  return { dayNumber, addDays, cleanLog, state, reviewQueue, competency, skillNeeds, dailyPlan };
});
