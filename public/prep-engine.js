/* Explainable personal-practice heuristics. No fitted memory model or claim of certification.
 * Shared by the browser and Node tests; old [date, result, source] solve logs remain valid. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PrepEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DAY = 86400000;
  const outcomes = new Set(['help', 'hard', 'ok', 'easy']);
  // Product scheduling rules: question difficulty and the learner's rating are
  // separate inputs. These intervals are planning heuristics, not fitted data.
  const reviewPolicies = {
    Easy: { hard: 3, ok: 14, easy: 30, growth: 1.15, cap: 180 },
    Medium: { hard: 3, ok: 7, easy: 14, growth: 1, cap: 90 },
    Hard: { hard: 2, ok: 7, easy: 14, growth: 0.8, cap: 60 },
  };
  const START_EASE = 2.3;
  const isFailure = rating => rating === 'help' || rating === 'hard';

  // Date validation runs for every log entry on every render, so validated
  // results are memoized. The cache is bounded and keyed by the exact string.
  const dayCache = new Map();
  function dayNumber(iso) {
    if (typeof iso !== 'string') return NaN;
    let n = dayCache.get(iso);
    if (n === undefined) {
      const ts = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? Date.parse(iso + 'T00:00:00Z') : NaN;
      n = Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === iso ? ts / DAY : NaN;
      if (dayCache.size >= 50000) dayCache.clear();
      dayCache.set(iso, n);
    }
    return n;
  }
  // Day number -> ISO date, memoized: building a Date for every due date dominated
  // forward plans. An invalid input still throws, exactly as before.
  const isoCache = new Map();
  function isoOfDay(n) {
    let iso = isoCache.get(n);
    if (iso === undefined) {
      iso = new Date(n * DAY).toISOString().slice(0, 10);
      if (isoCache.size >= 50000) isoCache.clear();
      isoCache.set(n, iso);
    }
    return iso;
  }
  const addDays = (iso, n) => isoOfDay(dayNumber(iso) + n);
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  // Valid ISO dates have one fixed ASCII shape, so code-point order is date order.
  const byDate = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  // Valid entries up to today, one per day (the last one written wins), in date
  // order. Stored logs are almost always already sorted with one entry per day,
  // so that case is a single pass; anything else takes the general path.
  function cleanLog(entries, today) {
    const list = Array.isArray(entries) ? entries : [];
    const valid = e => Array.isArray(e) && Number.isFinite(dayNumber(e[0])) && outcomes.has(e[1]) && (!today || e[0] <= today);
    const fast = [];
    for (const e of list) {
      if (!valid(e)) continue;
      if (fast.length && e[0] <= fast[fast.length - 1][0]) { fast.length = 0; break; }
      fast.push(e);
    }
    if (fast.length || !list.some(valid)) return fast;
    const days = new Map();
    for (const e of list) if (valid(e)) days.set(e[0], e);
    return [...days.values()].sort(byDate);
  }

  // Replays a solve log. Guarantees (tested in test/algorithm-invariants.test.js):
  // - "Needed help" returns the next day; "Hard" returns within policy.hard days
  //   and never postpones a review that was already sooner.
  // - Only a success on or after the review date ("spaced") can lengthen the
  //   interval, count towards a streak or retire a question; early practice never
  //   moves the due date.
  // - For the same history, a better rating never produces an earlier review.
  // - Intervals stay within [1, policy.cap] days.
  // An entry may carry, at index 3, the review date shown when it was rated. A
  // re-solve on or after that date stays on time even if these rules change.
  function state(entries, difficulty = 'Medium', today) {
    const log = cleanLog(entries, today);
    const policy = reviewPolicies[difficulty] || reviewPolicies.Medium;
    let stability = 0, ease = START_EASE, lapses = 0, streak = 0, lastDay = null, due = null, dueDay = null;
    let easyConfirmations = 0, retired = false;
    for (const entry of log) {
      const date = entry[0], result = entry[1];
      const day = dayNumber(date);
      const elapsed = lastDay === null ? 0 : day - lastDay;
      const shown = dueDay === null ? NaN : dayNumber(entry[3]);
      const reviewDay = dueDay === null ? null : Number.isFinite(shown) ? Math.min(shown, dueDay) : dueDay;
      // Early practice can record work but cannot extend the interval or retire
      // a question. The next confirmation must be on or after its review date.
      const spaced = lastDay === null || reviewDay !== null && day >= reviewDay;
      if (result === 'help') {
        lapses++; streak = 0; easyConfirmations = 0; retired = false;
        ease = clamp(ease - 0.2, 1.3, 3); stability = 1;
      } else if (result === 'hard') {
        streak = 0; easyConfirmations = 0; retired = false; ease = clamp(ease - 0.15, 1.3, 3);
        stability = stability ? clamp(stability * 0.5, 1, policy.hard) : policy.hard;
      } else if (!retired) {
        if (result !== 'easy') easyConfirmations = 0;
        if (spaced) {
          streak++;
          if (stability) {
            const recall = Math.pow(0.9, elapsed / stability);
            const recovery = 1 + Math.min(0.35, (1 - recall) * 0.5);
            // A late success proves recall beyond the old estimate. As in SM-2/Anki,
            // credit half of the extra delay for "Solved" and all of it for "Easy".
            const base = stability + Math.max(0, elapsed - stability) * (result === 'easy' ? 1 : 0.5);
            stability = Math.max(policy[result], base * ease * policy.growth * (result === 'easy' ? 1.3 : 1) * recovery);
          } else stability = policy[result];
          // "Solved" pulls the ease factor back towards its start value, so early
          // struggles do not slow a now-solid question forever ("ease hell").
          ease = result === 'easy' ? clamp(ease + 0.15, 1.3, 3) : ease + (START_EASE - ease) * 0.1;
          if (difficulty === 'Easy' && result === 'easy') easyConfirmations++;
          retired = difficulty === 'Easy' && easyConfirmations >= 2;
        }
      }
      stability = clamp(stability, 1, policy.cap);
      if (retired) { due = null; dueDay = null; }
      else if (result === 'help' || result === 'hard' || spaced) {
        let next = day + (result === 'help' ? 1 : Math.round(stability));
        // A struggle brings a review forward; it never pushes back one already sooner.
        if (result === 'hard' && dueDay !== null && dueDay > day) next = Math.min(next, dueDay);
        dueDay = next; due = addDays(date, next - day);
      }
      lastDay = day;
    }
    const last = log.at(-1) || null;
    const elapsed = last && today ? Math.max(0, dayNumber(today) - dayNumber(last[0])) : 0;
    const recall = stability ? Math.pow(0.9, elapsed / stability) : 0;
    const mastered = retired || streak >= 3 && stability >= 30;
    return { log, last, due, started: !!last, stability, ease, lapses, streak, recall, mastered, retired, easyConfirmations, stage: streak };
  }

  // LeetCode is for Python only (plain Python and pandas); SQL comes from the other sites. LeetCode SQL and
  // Bash problems leave the pool, except the ones the learner already solved: those are "past", so they
  // still count as evidence for their topic but are never planned, brought back or part of a level's work.
  const LEETCODE_TRACKS = new Set(['py', 'pd']);
  function leetcodePool(problems, topicSkills, log) {
    return problems.filter(p => LEETCODE_TRACKS.has(p.track) || log?.[p.id]?.length)
      .map(p => ({ ...p, platform: 'LeetCode', skills: topicSkills?.[p.topic] || [], ...(LEETCODE_TRACKS.has(p.track) ? {} : { past: true }) }));
  }

  const byPriority = (a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id);
  // Greedy order: repeatedly take the highest score, minus 10 when the topic
  // repeats the previous pick. Candidates are grouped by topic and sorted once, so
  // the best candidate is always one topic's head: O(n log n + n·topics) instead
  // of re-sorting every remaining candidate for each pick (O(n² log n)).
  function interleave(candidates) {
    const groups = new Map();
    for (const c of candidates.sort(byPriority)) {
      let group = groups.get(c.p.topic);
      if (!group) groups.set(c.p.topic, group = { items: [], next: 0 });
      group.items.push(c);
    }
    const queues = [...groups.values()];
    const result = [];
    let previous = '';
    while (result.length < candidates.length) {
      let best = null, bestQueue = null, bestKey = 0;
      for (const queue of queues) {
        if (queue.next >= queue.items.length) continue;
        const c = queue.items[queue.next];
        const key = c.score - (c.p.topic === previous ? 10 : 0);
        if (!best || key > bestKey || key === bestKey && c.p.id.localeCompare(best.p.id) < 0) { best = c; bestQueue = queue; bestKey = key; }
      }
      bestQueue.next++;
      result.push(best);
      previous = best.p.topic;
    }
    return result;
  }
  function reviewQueue(problems, progress, today, stateOf) {
    const get = stateOf || (p => state(progress.log?.[p.id], p.difficulty, today));
    const candidates = [];
    for (const p of problems) {
      if (p.past) continue;
      const st = get(p);
      if (st.due && st.due <= today && st.last[0] !== today) {
        candidates.push({ p, st, score: (1 - st.recall) * 100 + Math.min(20, st.lapses * 4) + (p.difficulty === 'Hard' ? 4 : 0) });
      }
    }
    return interleave(candidates);
  }
  const competency = (progress, id) => clamp(Number(progress.skills?.[id]?.level) || 0, 0, 3);
  function lessonStatus(progress, lesson) {
    if (!lesson) return 'not_watched';
    const own=progress.lessons?.[lesson.id];
    return own?.dirty ? own.status : progress.courseProgress?.[lesson.videoId] || own?.status || 'not_watched';
  }
  // Practice evidence per skill, built in one pass over the problems. A "Needed
  // help" or "Hard" attempt counts as a recent difficulty (fading over 60 days)
  // until the same problem is later solved; a resolved struggle no longer asks
  // the learner to revisit the concept.
  function practiceEvidence(problems, progress, today) {
    const now = dayNumber(today);
    const bySkill = new Map();
    for (const problem of problems) {
      if (!problem.skills?.length) continue;
      const log = cleanLog(progress.log?.[problem.id], today);
      if (!log.length) continue;
      let lastSuccess = -1;
      for (let i = 0; i < log.length; i++) if (!isFailure(log[i][1])) lastSuccess = i;
      const helps = [], cleanDates = [];
      for (let i = 0; i < log.length; i++) {
        const [date, rating] = log[i];
        const age = now - dayNumber(date);
        if (age > 60) continue;
        if (isFailure(rating)) { if (i > lastSuccess) helps.push(Math.max(0, 1 - age / 60)); }
        else cleanDates.push(date);
      }
      if (!helps.length && !cleanDates.length) continue;
      for (const id of new Set(problem.skills)) {
        let e = bySkill.get(id);
        if (!e) bySkill.set(id, e = { helps: [], clean: 0, cleanDays: new Set() });
        e.helps.push(...helps);
        e.clean += cleanDates.length;
        for (const date of cleanDates) e.cleanDays.add(date);
      }
    }
    return bySkill;
  }
  function knowledge(skills, problems, progress, today) {
    const result = new Map();
    const practice = practiceEvidence(problems, progress, today);
    const checkpoint = new Set(progress.checkpointFamiliarity || []);
    for (const skill of skills) {
      const ids = skill.lessonIds || [];
      const watched = ids.filter(id => lessonStatus(progress,{id,videoId:skill.lessonVideos?.[id]}) === 'done');
      const resume = ids.find(id => lessonStatus(progress,{id,videoId:skill.lessonVideos?.[id]}) === 'in_progress');
      const e = practice.get(skill.id);
      let help = 0;
      for (const h of e?.helps || []) help += h;
      const clean = e?.clean || 0, cleanDays = e?.cleanDays.size || 0;
      const explicit = progress.skills?.[skill.id];
      const checkpointReady=checkpoint.has(skill.id);
      const inferred = checkpointReady || ids.length && watched.length === ids.length || clean >= 2 && cleanDays >= 2 ? 1 : 0;
      const level = explicit ? competency(progress, skill.id) : inferred;
      result.set(skill.id, { level, watched, resume, help, clean, nextId:checkpointReady&&!help&&!explicit?null:resume || ids.find(id => !watched.includes(id)), checkpointReady, total:ids.length });
    }
    return result;
  }
  function skillNeeds(skills, progress, problems, today, target = 2, evidence) {
    evidence = evidence || knowledge(skills, problems, progress, today);
    const failures = new Map();
    for (const signal of progress.assessmentSignals || []) if (signal.incorrect) failures.set(signal.skill, (failures.get(signal.skill) || 0) + 1);
    const order = new Map();
    skills.forEach((s, i) => { if (!order.has(s)) order.set(s, i); });
    return skills.filter(s => s.level <= target || failures.has(s.id)).map(skill => {
      const e = { ...evidence.get(skill.id) };
      const missing = (skill.requires || []).filter(id => (evidence.get(id)?.level || 0) < 1);
      const stale = progress.skills?.[skill.id]?.date && dayNumber(today) - dayNumber(progress.skills[skill.id].date) > 30;
      if(failures.has(skill.id)){e.help+=failures.get(skill.id)*2;}
      const partial = e.watched.length > 0 && e.watched.length < e.total;
      let reason = e.help > 0 ? `Recent attempts needed help in ${skill.title.toLowerCase()}; revisit the underlying concept.`
        : e.checkpointReady ? 'Independent knowledge checks cover this topic. Apply it in a working example.'
        : e.resume ? 'Continue the lesson you already started in your Python course.'
        : partial ? `${e.watched.length} of ${e.total} relevant course lessons completed. Continue with the next unfinished lesson.`
        : e.total && e.watched.length === e.total ? `You completed all ${e.total} mapped course lessons. Apply this knowledge in a working example.`
        : e.clean >= 2 ? `${e.clean} independent solves recorded. Build on that progress with the next step.`
        : stale ? 'It has been over a month since your last skill assessment. Check your understanding.'
        : e.level === 0 ? 'Build this prerequisite before related questions.'
        : e.level < 2 ? 'Move from understanding to an independent working example.' : 'Practise explaining the tradeoffs in your implementation.';
      const goalPriority=(progress.profile?.prioritySkills||[]).includes(skill.id)?12:0;
      return { skill, ...e, missing, reason, stale: !!stale, priority: goalPriority, score:(3-e.level)*8 + e.help*18 + goalPriority + (e.resume?20:partial?10:0) + (stale?6:0) - Math.min(10,e.clean*2) - skill.level*2 };
    // A topic at "Can explain" stays only with a reason to act: recent struggles,
    // an unfinished lesson, or (for a goal topic) a month without a check. Being a
    // goal topic alone used to keep mastered topics in the plan every day, taking
    // the learning block from unlearned topics.
    }).filter(x => !x.missing.length && (x.level < 3 || x.help > 0 || x.score - (x.stale ? 0 : x.priority) > 6))
      .sort((a,b) => b.score-a.score || order.get(a.skill)-order.get(b.skill));
  }
  function applicationProblem(skill,lesson,exercise) {
    return {id:`daily:${skill.id}:${lesson?.id||'work'}`,title:'Try it: '+(lesson?.title||skill.title),platform:'Daily exercise',
      track:({'Python':'py','Advanced Python':'py','SQL':'sql','PySpark':'spark'})[skill.area]||'work',
      topic:skill.id,skills:[skill.id],difficulty:'Easy',minutes:15,body:exercise,url:'#skill-'+skill.id};
  }
  // The daily shape: one big topic or two small ones, and exactly four problems.
  const PROBLEMS_PER_DAY = 4, MAX_REVIEWS = 2, BIG_TOPIC_MINUTES = 60;
  const STAGE_NAMES = ['', 'Learn', 'Apply', 'Explain'];
  // One study session of a topic. Stage 1 (Learn) covers the topic's unfinished
  // course lessons plus its reading; stage 2 (Apply) builds its exercise; stage 3
  // (Explain) answers its interview question. A topic the learner struggled with
  // is studied again at its current stage ("revisit"). A session of 60 minutes or
  // more is a big topic and fills the day's learning on its own.
  function topicSession(need, catalog) {
    const skill = need.skill;
    const revisit = need.help > 0 && need.level >= 1;
    const stage = revisit ? need.level : Math.min(3, need.level + 1);
    const ids = skill.lessonIds || [];
    let lessonIds = [];
    if (revisit) lessonIds = need.nextId ? [need.nextId] : ids.slice(0, 1);
    else if (stage === 1) lessonIds = [...(need.resume ? [need.resume] : []), ...ids.filter(id => id !== need.resume && !need.watched.includes(id))];
    const lessons = lessonIds.map(id => (catalog.lessons || []).find(l => l.id === id)).filter(Boolean);
    const lessonMinutes = lessons.reduce((n, l) => n + (Number(l.minutes) || 20), 0);
    const reading = skill.level >= 3 ? 60 : Number(skill.minutes) || 25;
    const minutes = stage === 1 && !revisit ? lessonMinutes + reading : revisit ? lessonMinutes + 15 : Number(skill.minutes) || 25;
    return { type: 'learn', skill, stage, stageName: STAGE_NAMES[stage], revisit, lessons, minutes, size: minutes >= BIG_TOPIC_MINUTES ? 'big' : 'small', reason: need.reason };
  }
  // One day's checklist: topics first (one big or two small), then four problems.
  // Due re-solves take at most two of the four slots while new problems remain;
  // new problems need every prerequisite learned, or learned today. When there are
  // not enough problems, the topics' own short exercises fill the remaining slots.
  function dailyPlan(catalog, problems, progress, today) {
    const target = clamp(Number(progress.profile?.target) || 2, 1, 3);
    const focus = progress.profile?.focus || 'all';
    const focusAreas = progress.profile?.focusAreas;
    const inFocus = area => focusAreas?.length ? focusAreas.includes(area) : focus === 'all' || area === focus;
    const skillById = new Map();
    for (const s of catalog.skills) if (!skillById.has(s.id)) skillById.set(s.id, s);
    const states = new Map();
    const stateOf = p => { let st = states.get(p); if (!st) states.set(p, st = state(progress.log?.[p.id], p.difficulty, today)); return st; };
    const evidence = knowledge(catalog.skills, problems, progress, today);
    const allowedSkills = new Set(catalog.skills.filter(s => inFocus(s.area) && s.level <= target).map(s => s.id));
    const requiredSkills = new Set(progress.profile?.requiredSkills || []);
    function includeGoalPrerequisites(id) { for(const dep of skillById.get(id)?.requires || []) if(!requiredSkills.has(dep)){requiredSkills.add(dep);includeGoalPrerequisites(dep);} }
    for(const id of [...requiredSkills])includeGoalPrerequisites(id);
    for(const id of requiredSkills)allowedSkills.add(id);
    for(const signal of progress.assessmentSignals||[])if(signal.incorrect&&inFocus(skillById.get(signal.skill)?.area))allowedSkills.add(signal.skill);
    function includePrerequisites(id) { for(const dep of skillById.get(id)?.requires || []) if(!allowedSkills.has(dep)){allowedSkills.add(dep);includePrerequisites(dep);} }
    for(const id of [...allowedSkills]) includePrerequisites(id);
    // A problem belongs to the plan when it uses a focus area, a goal topic or a
    // topic studied today (a prerequisite from another area is practised too).
    let todayTopics = new Set();
    const applicable = p => (p.skills || []).some(id => inFocus(skillById.get(id)?.area) || requiredSkills.has(id) || todayTopics.has(id));

    // Topics. A topic already studied today waits for another day.
    const needs = skillNeeds(catalog.skills, progress, problems, today, target, evidence).filter(x => allowedSkills.has(x.skill.id));
    const topics = [];
    for (const need of needs) {
      if (progress.skills?.[need.skill.id]?.date === today) continue;
      const session = topicSession(need, catalog);
      if (!topics.length) { topics.push(session); if (session.size === 'big') break; }
      else if (session.size === 'small') { topics.push(session); break; }
    }
    todayTopics = new Set(topics.map(t => t.skill.id));
    const learningToday = new Set(topics.filter(t => t.stage === 1 && !t.revisit).map(t => t.skill.id));
    const ready = id => (evidence.get(id)?.level || 0) >= 1 || learningToday.has(id);

    // Problems.
    const due = reviewQueue(problems, progress, today, stateOf).filter(x => applicable(x.p));
    const usedPlatforms = new Map();
    for (const p of problems) if (!p.past && (progress.log?.[p.id] || []).length) usedPlatforms.set(p.platform, (usedPlatforms.get(p.platform) || 0) + 1);
    const fresh = problems.filter(p => !p.past && !stateOf(p).started && applicable(p)
      && (p.skills || []).every(ready)
      && (p.skills || []).every(id => (skillById.get(id)?.level || 1) <= target)
      && (!p.careerStage || p.careerStage <= target));
    // Today's topics first, then rotate platforms as attempts accumulate, easier first;
    // a site's own order (sortKey) breaks ties, so a course-like site is taken in order.
    const freshScore = new Map(fresh.map(p => [p, ((p.skills || []).some(id => todayTopics.has(id)) ? 10 : 0) - (usedPlatforms.get(p.platform) || 0) * 2 - ({Easy: 0, Medium: 2, Hard: 5}[p.difficulty] || 0)]));
    fresh.sort((a, b) => freshScore.get(b) - freshScore.get(a) || (a.sortKey || a.id).localeCompare(b.sortKey || b.id));
    const chosen = new Set(), practice = [], apply = [], reviews = [];
    const reviewTask = item => ({ type: 'review', problem: item.p, minutes: item.p.minutes || 20, reason: `${Math.round(item.st.recall * 100)}% estimated recall; ${item.st.lapses} attempt(s) needed help.` });
    const newSlots = PROBLEMS_PER_DAY - Math.min(MAX_REVIEWS, due.length);
    for (const p of fresh) {
      if (practice.length >= newSlots) break;
      practice.push({ type: 'practice', problem: p, minutes: p.minutes || 20, reason: todayTopics.has(p.topic) || (p.skills || []).some(id => todayTopics.has(id)) ? 'Uses a topic you study today.' : 'Prerequisites learned. Apply them to a fresh problem.' });
      chosen.add(p.id);
    }
    for (const item of due) {
      if (practice.length + reviews.length >= PROBLEMS_PER_DAY) break;
      if (chosen.has(item.p.id)) continue;
      reviews.push(reviewTask(item)); chosen.add(item.p.id);
    }
    // Not enough problems yet (a beginner, or a topic without external problems):
    // the topics' own short exercises fill the slots, today's topics first.
    const exerciseTopics = [...topics.map(t => t.skill), ...needs.map(x => x.skill).filter(s => (evidence.get(s.id)?.level || 0) >= 1)];
    for (const skill of exerciseTopics) {
      if (practice.length + reviews.length + apply.length >= PROBLEMS_PER_DAY) break;
      const problem = applicationProblem(skill, null, skill.exercise), st = state(progress.log?.[problem.id], problem.difficulty, today);
      if (chosen.has(problem.id) || st.started && !(st.due !== null && st.due <= today && st.last[0] !== today)) continue;
      apply.push({ type: 'apply', skill, problem, minutes: problem.minutes, exercise: skill.exercise, reason: 'Practise the concept in a small working example.' });
      chosen.add(problem.id);
    }
    const tasks = [...topics, ...practice, ...apply, ...reviews];
    return { tasks, minutes: tasks.reduce((n, t) => n + t.minutes, 0), dueCount: due.length, needs };
  }
  return { dayNumber, addDays, cleanLog, state, leetcodePool, reviewQueue, competency, lessonStatus, knowledge, skillNeeds, applicationProblem, topicSession, dailyPlan, PROBLEMS_PER_DAY, MAX_REVIEWS, BIG_TOPIC_MINUTES };
});
