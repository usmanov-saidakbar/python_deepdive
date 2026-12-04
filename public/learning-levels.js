let levelDetailsOpen = false;

function selectedLearningGoal() {
  const tracks = competenceState?.levels?.tracks || [];
  const saved = String(progress.profile.levelGoal || 'data-engineering:junior').split(':');
  const track = tracks.find(t => t.id === saved[0]) || tracks[0];
  if (!track) return null;
  const level = track.levels.find(l => l.id === saved[1]) || track.levels[0];
  return { track, level };
}

function learningGoalPlan() {
  const goal = selectedLearningGoal();
  if (!goal) return { progress, action: competenceState?.nextAction };
  const level = goal.track.id==='data-engineering' ? goal.track.levels.find(l=>!l.earned&&l.stage<=goal.level.stage)||goal.level : goal.level;
  const prepared=CareerPlan.effectiveProgress(progress);
  const skills = [...new Set(level.requirements.filter(r => !r.passed).flatMap(r => r.skills || []))];
  // A role target never prevents teaching an advanced concept required by its checks.
  const target = Math.max(Number(progress.profile.target) || 2, level.stage, ...skills.map(id => skillById(id)?.level || 1));
  return {
    progress: { ...prepared, profile: { ...prepared.profile, target, focusAreas: goal.track.areas, prioritySkills: skills, requiredSkills: skills } },
    action: level.nextAction,
    milestone: level.title,
  };
}

function renderLearningLevels() {
  const el = document.getElementById('learning-levels');
  if (!el) return;
  const goal = selectedLearningGoal();
  if (!goal) {
    el.innerHTML = '<p class="activity-note">Level checks are unavailable. Your learning checklist still works.</p>';
    return;
  }
  const { track, level } = goal;
  el.innerHTML = `<div class="level-heading"><div><span class="mini-label">YOUR NEXT LEVEL</span><h2>${escapeHtml(track.current?.title || 'Building foundations')}</h2></div><span class="level-count">${level.met} / ${level.total} requirements</span></div>`;
  const label = document.createElement('label');
  label.className = 'level-target'; label.htmlFor = 'level-goal'; label.append('Working toward');
  const select = document.createElement('select'); select.id = 'level-goal';
  for (const t of competenceState.levels.tracks) {
    const group = document.createElement('optgroup'); group.label = t.title;
    for (const l of t.levels) {
      const option = document.createElement('option'); option.value = `${t.id}:${l.id}`;
      option.textContent = l.title + (l.earned ? ' · earned' : ''); group.appendChild(option);
    }
    select.appendChild(group);
  }
  select.value = `${track.id}:${level.id}`;
  select.addEventListener('change', () => {
    progress.profile.levelGoal = select.value;
    invalidateRoutine(); persistProgress(); refresh();
  });
  label.appendChild(select); el.appendChild(label);
  const bar = document.createElement('progress'); bar.max = level.total; bar.value = level.met;
  bar.setAttribute('aria-label', `${level.title} requirements met`); el.appendChild(bar);
  const note = document.createElement('p'); note.className = 'level-next';
  const next=learningGoalPlan();const action=next.action;
  if (level.earned) note.textContent = `${level.title} earned. Choose your next target when you’re ready.`;
  else if (action?.kind === 'wait') note.textContent = `Next check: ${new Date(action.availableAt).toLocaleDateString('en-GB')}. Today keeps you learning and practising in the meantime.`;
  else note.textContent = `Now building: ${next.milestone}. Learn and practise today; take checks once the topics are familiar.`;
  el.appendChild(note);
  const details = document.createElement('details'); details.className = 'level-details'; details.open = levelDetailsOpen;
  details.innerHTML = '<summary>My levels & requirements</summary>';
  details.addEventListener('toggle', () => { levelDetailsOpen = details.open; });
  const list = document.createElement('dl'); list.className = 'level-tracks';
  for (const t of competenceState.levels.tracks) {
    const row = document.createElement('div');
    row.innerHTML = `<dt>${escapeHtml(t.title)}</dt><dd>${escapeHtml(t.current?.title || 'Not assessed')}</dd>`;
    list.appendChild(row);
  }
  details.appendChild(list);
  const outcome = document.createElement('p'); outcome.textContent = level.outcome; details.appendChild(outcome);
  const requirements = document.createElement('ul'); requirements.className = 'level-requirements';
  for (const r of level.requirements) {
    const item = document.createElement('li'); item.className = r.passed ? 'met' : '';
    item.innerHTML = `<span aria-label="${r.passed ? 'Met' : 'Pending'}">${r.passed ? '✓' : '○'}</span><div><strong>${escapeHtml(r.title)}</strong><p>${escapeHtml(r.status || r.detail)}</p><small>${escapeHtml(r.detail)}</small></div>`;
    requirements.appendChild(item);
  }
  details.appendChild(requirements);
  const assurance = document.createElement('p'); assurance.className = 'evidence-note';
  assurance.textContent = 'These are app learning benchmarks. Lessons and practice prepare you; independent checks and reviewed projects earn levels. They do not certify a job title. Knowledge checks need refreshing after 90 days.';
  details.appendChild(assurance);
  const link = document.createElement('a'); link.href = '#competence'; link.textContent = 'Open skill checks & projects →'; details.appendChild(link);
  el.appendChild(details);
}
