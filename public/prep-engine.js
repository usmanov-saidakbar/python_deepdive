/* Explainable personal-practice heuristics. No fitted memory model or claim of certification.
 * Shared by the browser and Node tests; old [date, result, source] solve logs remain valid. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PrepEngine = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const DAY = 86400000;
  const outcomes = new Set(['help', 'hard', 'ok', 'easy']);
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
      } else if(result==='hard') {
        streak=0;ease=clamp(ease-0.15,1.3,3);stability=stability?clamp(stability*0.5,1,3):2;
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
      if (!due || result === 'help' || result === 'hard' || date >= due) due = addDays(date, interval);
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
  function lessonStatus(progress, lesson) {
    if (!lesson) return 'not_watched';
    const own=progress.lessons?.[lesson.id];
    return own?.dirty ? own.status : progress.courseProgress?.[lesson.videoId] || own?.status || 'not_watched';
  }
  function knowledge(skills, problems, progress, today) {
    const result = new Map();
    for (const skill of skills) {
      const ids = skill.lessonIds || [];
      const watched = ids.filter(id => lessonStatus(progress,{id,videoId:skill.lessonVideos?.[id]}) === 'done');
      const resume = ids.find(id => lessonStatus(progress,{id,videoId:skill.lessonVideos?.[id]}) === 'in_progress');
      let help = 0, clean = 0;
      const cleanDays = new Set();
      for (const problem of problems.filter(p => p.skills?.includes(skill.id))) {
        for (const [date, rating] of cleanLog(progress.log?.[problem.id], today)) {
          const age = dayNumber(today) - dayNumber(date);
          if (age > 60) continue;
          if (rating === 'help'||rating==='hard') help += Math.max(0, 1 - age / 60);
          else { clean++; cleanDays.add(date); }
        }
      }
      const explicit = progress.skills?.[skill.id];
      const checkpointReady=(progress.checkpointFamiliarity||[]).includes(skill.id);
      const baselineReady=(progress.baselineFamiliarity||[]).includes(skill.id);
      const inferred = baselineReady || checkpointReady || ids.length && watched.length === ids.length || clean >= 2 && cleanDays.size >= 2 ? 1 : 0;
      const level = explicit ? competency(progress, skill.id) : inferred;
      result.set(skill.id, { level, watched, resume, help, clean, nextId:(checkpointReady||baselineReady)&&!help&&!explicit?null:resume || ids.find(id => !watched.includes(id)), checkpointReady, total:ids.length });
    }
    return result;
  }
  function skillNeeds(skills, progress, problems, today, target = 2) {
    const evidence = knowledge(skills, problems, progress, today);
    return skills.filter(s => s.level <= target || (progress.assessmentSignals||[]).some(signal=>signal.skill===s.id&&signal.incorrect)).map(skill => {
      const e = evidence.get(skill.id);
      const missing = (skill.requires || []).filter(id => (evidence.get(id)?.level || 0) < 1);
      const stale = progress.skills?.[skill.id]?.date && dayNumber(today) - dayNumber(progress.skills[skill.id].date) > 30;
      const assessmentFailures=(progress.assessmentSignals||[]).filter(signal=>signal.skill===skill.id&&signal.incorrect);
      if(assessmentFailures.length){e.help+=assessmentFailures.length*2;}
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
      return { skill, ...e, missing, reason, score:(3-e.level)*8 + e.help*18 + goalPriority + (e.resume?20:partial?10:0) + (stale?6:0) - Math.min(10,e.clean*2) - skill.level*2 };
    }).filter(x => !x.missing.length && (x.level < 3 || x.help > 0 || x.score > 6))
      .sort((a,b) => b.score-a.score || skills.indexOf(a.skill)-skills.indexOf(b.skill));
  }
  function applicationProblem(skill,lesson,exercise) {
    return {id:`daily:${skill.id}:${lesson?.id||'work'}`,title:'Try it: '+(lesson?.title||skill.title),platform:'Daily exercise',
      track:({'Python':'py','Advanced Python':'py','SQL':'sql','PySpark':'spark'})[skill.area]||'work',
      topic:skill.id,skills:[skill.id],difficulty:'Easy',minutes:15,body:exercise,url:'#skill-'+skill.id};
  }
  function dailyPlan(catalog, problems, progress, today) {
    const budget = clamp(Number(progress.profile?.minutes) || 60, 15, 180);
    const target = clamp(Number(progress.profile?.target) || 2, 1, 3);
    const focus = progress.profile?.focus || 'all';
    const focusAreas = progress.profile?.focusAreas;
    const inFocus = area => focusAreas?.length ? focusAreas.includes(area) : focus === 'all' || area === focus;
    const evidence = knowledge(catalog.skills, problems, progress, today);
    const allowedSkills = new Set(catalog.skills.filter(s => inFocus(s.area) && s.level <= target).map(s => s.id));
    const requiredSkills = new Set(progress.profile?.requiredSkills || []);
    function includeGoalPrerequisites(id) { for(const dep of catalog.skills.find(s=>s.id===id)?.requires || []) if(!requiredSkills.has(dep)){requiredSkills.add(dep);includeGoalPrerequisites(dep);} }
    for(const id of [...requiredSkills])includeGoalPrerequisites(id);
    for(const id of requiredSkills)allowedSkills.add(id);
    for(const signal of progress.assessmentSignals||[])if(signal.incorrect&&inFocus(catalog.skills.find(s=>s.id===signal.skill)?.area))allowedSkills.add(signal.skill);
    function includePrerequisites(id) { for(const dep of catalog.skills.find(s=>s.id===id)?.requires || []) if(!allowedSkills.has(dep)){allowedSkills.add(dep);includePrerequisites(dep);} }
    for(const id of [...allowedSkills]) includePrerequisites(id);
    const applicable = p => (p.skills || []).some(id => inFocus(catalog.skills.find(s => s.id === id)?.area) || requiredSkills.has(id));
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
    const needs = skillNeeds(catalog.skills, progress, problems, today, target).filter(x => allowedSkills.has(x.skill.id));
    const learn = needs[0];
    const usedPlatforms = new Map();
    for (const p of problems) if ((progress.log?.[p.id] || []).length) usedPlatforms.set(p.platform, (usedPlatforms.get(p.platform) || 0) + 1);
    const fresh = problems.filter(p => !state(progress.log?.[p.id], p.difficulty, today).started && applicable(p)
      && (p.skills || []).every(id => (evidence.get(id)?.level || 0) >= 1)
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
      const lessonId = learn.nextId || (learn.help > 0 ? learn.skill.lessonIds?.[0] : null);
      const lesson = (catalog.lessons || []).find(l => l.id === lessonId);
      tasks.push({ type: 'learn', skill: learn.skill, lesson, revisit:!!lesson && !learn.nextId, minutes, reason: learn.reason }); remaining -= minutes;
    }
    for (const p of fresh) {
      const minutes = p.minutes || 20;
      if (minutes > remaining || tasks.filter(t => t.type === 'practice').length >= 2) continue;
      tasks.push({ type: 'practice', problem: p, minutes, reason: 'Prerequisites learned. Apply them to a fresh problem.' }); remaining -= minutes;
    }
    if (!tasks.some(t => t.type === 'practice') && learn && remaining >= 10 && progress.profile?.onboarding?.version===1) {
      const minutes=Math.min(15,remaining);
      const lesson=tasks.find(t=>t.type==='learn')?.lesson;
      const exercise=lesson?`Use the concept from “${lesson.title}” in a 5–10-line example. Predict its output, run it, then change one input and explain the difference.`:learn.skill.exercise;
      const problem=applicationProblem(learn.skill,lesson,exercise),st=state(progress.log?.[problem.id],problem.difficulty,today);
      if(!tasks.some(t=>t.problem?.id===problem.id)&&(!st.started||st.due<=today&&st.last[0]!==today)){
        tasks.push({type:'apply',skill:learn.skill,problem,minutes,exercise,reason:'After the lesson, practise the concept in a small example before interview questions.'});remaining-=minutes;
      }
    }
    if (!tasks.some(t => t.type === 'practice') && remaining >= 10) {
      const second = needs.find(x => x !== learn && x.skill.area !== learn?.skill.area);
      if (second) {
        const minutes = Math.min(second.skill.minutes || 25, remaining, 30);
        const lesson = (catalog.lessons || []).find(l => l.id === second.nextId);
        tasks.push({ type: 'learn', skill: second.skill, lesson, minutes, reason: second.reason });
        remaining -= minutes;
      }
    }
    return { tasks, budget, used: budget - remaining, dueCount: due.length, needs };
  }
  return { dayNumber, addDays, cleanLog, state, reviewQueue, competency, lessonStatus, knowledge, skillNeeds, applicationProblem, dailyPlan };
});
