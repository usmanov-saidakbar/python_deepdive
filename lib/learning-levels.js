// App learning benchmarks, calculated only from server-managed assessment evidence.
const domain = (id, tier = 'knowledge') => ({ kind: 'domain', id, tier });
const lab = (id, count = 1) => ({ kind: 'lab', id, count });
const project = id => ({ kind: 'project', id });
const baseline = { kind: 'diagnostic', id: 'baseline' };

function cumulative(levels) {
  const requirements = new Map();
  return levels.map(level => {
    for (const r of level.requirements) requirements.set(`${r.kind}:${r.id}`, r);
    return { ...level, requirements: [...requirements.values()] };
  });
}

const tracks = [
  {
    id: 'data-engineering', title: 'Data engineering', areas: [],
    levels: cumulative([
      { id: 'junior', title: 'Junior data engineer', stage: 1, outcome: 'Build and test a restartable Python-to-SQL warehouse.', requirements: [baseline, domain('python'), domain('sql'), ...['modeling', 'quality', 'security'].map(id => domain(id, 'foundations')), lab('python-batch'), lab('sql-cohort'), project('warehouse')] },
      { id: 'middle', title: 'Middle data engineer', stage: 2, outcome: 'Deliver, measure and operate an orchestrated distributed pipeline.', requirements: [...['python', 'sql', 'modeling', 'quality', 'orchestration', 'spark', 'operations', 'security'].map(id => domain(id)), domain('streaming', 'foundations'), domain('design', 'foundations'), lab('python-batch', 2), lab('sql-cohort', 2), lab('spark-latest', 2), project('batch')] },
      { id: 'strong-middle', title: 'Strong Middle data engineer', stage: 3, outcome: 'Defend production decisions, replay events safely and reconcile the NorthBank capstone.', requirements: [...['python', 'sql', 'modeling', 'quality', 'orchestration', 'spark', 'streaming', 'operations', 'security', 'design'].map(id => domain(id, 'retained')), project('events'), project('northbank-defense')] },
    ]),
  },
  ...[
    { id: 'python', title: 'Python', areas: ['Python', 'Advanced Python'], lab: 'python-batch', related: 'quality', project: 'warehouse', outcome: 'Write bounded-memory, testable Python ingestion with safe retries and precise values.' },
    { id: 'sql', title: 'SQL', areas: ['SQL'], lab: 'sql-cohort', related: 'modeling', project: 'warehouse', outcome: 'Use joins and windows correctly, preserve grain and investigate query plans.' },
    { id: 'spark', title: 'PySpark', areas: ['PySpark'], lab: 'spark-latest', related: 'operations', project: 'batch', outcome: 'Build deterministic distributed transformations and explain their execution and recovery.' },
  ].map(t => ({
    id: t.id, title: t.title, areas: t.areas,
    levels: cumulative([
      { id: 'foundations', title: `${t.title} foundations`, stage: 1, outcome: `Demonstrate the core concepts behind ${t.title} work.`, requirements: [baseline, domain(t.id, 'foundations')] },
      { id: 'intermediate', title: `Intermediate ${t.title}`, stage: 2, outcome: t.outcome, requirements: [domain(t.id), lab(t.lab)] },
      { id: 'advanced', title: `Advanced ${t.title}`, stage: 3, outcome: 'Retain the knowledge and demonstrate it in reviewed working software.', requirements: [domain(t.id, 'retained'), domain(t.related, 'retained'), lab(t.lab, 2), ...(t.project === 'batch' ? [project('warehouse')] : []), project(t.project)] },
    ]),
  })),
];

function requirementStatus(r, state) {
  const policy = state.policy;
  if (r.kind === 'diagnostic') return { ...r, key: 'diagnostic:baseline', title: 'Complete the baseline diagnostic', detail: 'Establish a scored starting point.', passed: state.diagnosticCompleted };
  if (r.kind === 'domain') {
    const d = state.domains.find(d => d.id === r.id);
    const foundations = d.correct >= 2 && d.accuracy >= 0.7;
    const passed = r.tier === 'foundations' ? foundations : r.tier === 'retained' ? d.passed : d.knowledgePass;
    const rule = r.tier === 'foundations' ? '2 correct concepts and at least 70% accuracy'
      : `${policy.distinctItems} concepts, ${Math.round(policy.accuracy * 100)}% accuracy and ${Math.round(policy.confidence * 100)}% model estimate${r.tier === 'retained' ? `; passing checks ${policy.retentionDays} days apart` : ''}`;
    return { ...r, key: `domain:${r.id}`, title: d.title, detail: `${rule}. Independent answers from the last ${policy.freshDays} days.`, passed,
      status: `${d.correct} / ${d.distinct} concepts correct · ${Math.round(d.accuracy * 100)}% accuracy${r.tier === 'retained' ? ` · ${d.retention ? 'retention checked' : 'delayed recheck needed'}` : ''}`, skills: d.skills };
  }
  if (r.kind === 'lab') {
    const l = state.labs.find(l => l.id === r.id);
    return { ...r, key: `lab:${r.id}`, title: l.title, detail: `Pass all randomized cases independently on ${r.count} distinct input variant${r.count === 1 ? '' : 's'}.`, status: `${Math.min(l.passes, r.count)} / ${r.count} variants passed`, passed: l.passes >= r.count, skills: l.skills };
  }
  const p = state.projects.find(p => p.id === r.id);
  return { ...r, key: `project:${r.id}`, title: p.title, detail: 'Working repository, tests, recovery and performance reports, and a passing external review.', passed: p.passed, status: p.passed ? 'Review passed' : p.unlocked ? 'Review required' : 'Complete the preceding project first', skills: p.skills };
}

function nextAction(requirements, state) {
  const missing = requirements.filter(r => !r.passed);
  if (!missing.length) return null;
  if (missing.some(r => r.kind === 'diagnostic')) return { id: 'diagnostic', kind: 'diagnostic', title: 'Establish your baseline', minutes: 20, reason: 'Find your starting point for the level you are working toward.' };
  const waiting = [];
  const ready = d => d.correct >= 2 && d.accuracy >= 0.7;
  function check(id) {
    const d = state.domains.find(d => d.id === id);
    for (const dep of d.requires) {
      if (!ready(state.domains.find(d => d.id === dep))) return check(dep);
    }
    if (d.nextCheckAt && d.nextCheckAt > state.serverTime) { waiting.push(d); return null; }
    return { id: `check:${d.id}`, kind: 'check', domainId: d.id, title: `Demonstrate ${d.title}`, minutes: 12, reason: 'This knowledge check closes a requirement for your selected level.', skills: d.wrongSkills.length ? d.wrongSkills : d.skills, retention: d.passes > 0 };
  }
  for (const r of missing.filter(r => r.kind === 'domain')) {
    const action = check(r.id);
    if (action) return action;
  }
  for (const r of missing.filter(r => r.kind === 'lab')) {
    const l = state.labs.find(l => l.id === r.id);
    const dep = l.domains.map(id => state.domains.find(d => d.id === id)).find(d => !ready(d));
    if (dep) { const action = check(dep.id); if (action) return action; continue; }
    return { id: `lab:${l.id}`, kind: 'lab', labId: l.id, title: l.title, minutes: 30, requiredPasses: l.passes + 1, skills: l.skills, reason: 'Apply your knowledge to the next independent input variant for your level.' };
  }
  for (const r of missing.filter(r => r.kind === 'project')) {
    const p = state.projects.find(p => p.id === r.id);
    if (!p.unlocked) continue;
    return { id: `project:${p.id}`, kind: 'project', projectId: p.id, title: p.title, minutes: 30, skills: p.skills, reason: 'Build, test and record an external review of the working project required for your level.' };
  }
  if (waiting.length) {
    const d = waiting.sort((a, b) => a.nextCheckAt - b.nextCheckAt)[0];
    return { id: `wait:${d.id}`, kind: 'wait', title: 'Practise while your next check opens', availableAt: d.nextCheckAt, skills: d.skills, minutes: 15, reason: 'Keep learning and practising. A delayed knowledge check is needed to close the next requirement.' };
  }
  return null;
}

function learningLevels(state) {
  return {
    version: 1,
    tracks: tracks.map(track => {
      const levels = track.levels.map(level => {
        const requirements = level.requirements.map(r => requirementStatus(r, state));
        const met = requirements.filter(r => r.passed).length;
        return { ...level, requirements, earned: met === requirements.length, met, total: requirements.length, percent: Math.round(met / requirements.length * 100), nextAction: nextAction(requirements, state) };
      });
      const current = levels.filter(l => l.earned).at(-1);
      const next = levels.find(l => !l.earned);
      return { id: track.id, title: track.title, areas: track.areas, levels, current: current ? { id: current.id, title: current.title } : null, nextLevelId: next?.id || null };
    }),
  };
}

module.exports = { learningLevels };
