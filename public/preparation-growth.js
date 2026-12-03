let catalog = { skills: [], problems: [], topicSkills: {}, levels: {} };
let interviewSets = [];
let libraryFilter = { platform: 'all', area: 'all', status: 'all', difficulty: 'all', stage: 'all', search: '', limit: 12 };
let skillArea = 'all';
const openSkills = new Set();
const openSources = new Set();
const LEVEL_NAMES = ['Not learned', 'Understood', 'Applied at work / in a lab', 'Can explain and defend'];
const LEVEL_LABELS = ['Not learned', 'Understood', 'Applied', 'Can explain'];

function skillById(id) { return catalog.skills.find(s => s.id === id); }
function practiceStage(p) { return p.careerStage || Math.max(1, ...(p.skills || []).map(id => skillById(id)?.level || 1)); }
function focusSkill(id) {
  const s = skillById(id);
  if (!s) return;
  skillArea = 'all'; openSkills.add(id); renderSkillPath();
  document.getElementById('skill-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
document.addEventListener('click', event => {
  const a = event.target.closest('a[href^="#skill-"]');
  if (a) { event.preventDefault(); focusSkill(a.getAttribute('href').slice(7)); }
  const source = event.target.closest('a[href^="#source-"]');
  if (source) {
    const id = source.getAttribute('href').slice(8);
    const el = document.getElementById('source-' + id);
    if (el) { el.open = true; openSources.add(id); }
  }
});
function skillLinks(ids) {
  return (ids || []).map(id => {
    const skill = skillById(id);
    return skill ? `<a href="#skill-${id}">${escapeHtml(skill.title)}</a>` : '';
  }).filter(Boolean).join(' → ');
}
function downloads(links) {
  return (links || []).map(link => `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener">${escapeHtml(link.title)}</a>`).join(' · ');
}
function appendPreparationContext(main, p) {
  const context = document.createElement('div');
  context.className = 'prep-context';
  const missing = (p.skills || []).filter(id => PrepEngine.competency(progress, id) < 1);
  context.innerHTML = `<div class="prep-prereq">${missing.length ? '<strong>Learn first:</strong> ' : 'Prerequisites learned: '}${skillLinks(missing.length ? missing : p.skills)}</div>`;
  if (p.classification) {
    context.insertAdjacentHTML('beforeend', `<details class="prep-classification"><summary>Why ${escapeHtml(p.difficulty)} · ${practiceStage(p) === 1 ? 'foundation' : practiceStage(p) === 2 ? 'independent delivery' : 'advanced reasoning'}?</summary><p>${escapeHtml(p.classification.reason)}</p><p class="muted">Assessed from the task content, independently of its original hiring label. Exercise difficulty and career stage are separate.</p></details>`);
  }
  if (p.body) {
    const details = document.createElement('details');
    details.className = 'prep-question';
    details.innerHTML = `<summary>${p.sourceId ? 'Read the question' : 'Read the work exercise'}</summary>
      <div class="md">${InterviewMarkdown.render(p.body)}</div>
      ${p.sourceId ? `<p><a href="#source-${p.sourceId}">Dataset, source and shared rules</a></p>` : ''}
      ${p.image ? `<details><summary>Expected output</summary><img class="prep-output" src="${escapeHtml(p.image)}" alt="Expected output for ${escapeHtml(p.title)}" loading="lazy"></details>` : ''}
      ${p.solution ? `<details><summary>Reveal supplied solution</summary><pre class="md-code"><code>${escapeHtml(p.solution)}</code></pre></details>` : ''}
      ${p.downloads ? `<p class="prep-downloads">${downloads(p.downloads)}</p>` : ''}`;
    context.appendChild(details);
  }
  main.appendChild(context);
}
function makeSelect(id, label, options, value, onChange) {
  const wrap = document.createElement('label');
  wrap.className = 'prep-field'; wrap.htmlFor = id;
  const caption = document.createElement('span'); caption.textContent = label;
  const select = document.createElement('select'); select.id = id;
  for (const [v, text] of options) {
    const option = document.createElement('option'); option.value = v; option.textContent = text; select.appendChild(option);
  }
  select.value = String(value);
  select.addEventListener('change', () => onChange(select.value));
  wrap.append(caption, select); return wrap;
}
function renderGrowth() {
  const el = document.getElementById('growth');
  el.innerHTML = `<h2>Your data engineering growth path</h2><p class="activity-note">Start by assessing what you already know. “Understood” unlocks related practice. For “Applied” and “Can explain”, save an example, code link or explanation as evidence. These are personal learning milestones, not a job-level certification.</p>`;
  const controls = document.createElement('div'); controls.className = 'prep-controls';
  const update = (key, value) => { progress.profile[key] = value; persistProgress(); refresh(); };
  controls.append(
    makeSelect('prep-current', 'Current role', [[1,'Junior'],[2,'Middle'],[3,'Senior']], progress.profile.current, v => {
      progress.profile.current = Number(v);
      progress.profile.target = Math.max(Number(v), Number(progress.profile.target));
      persistProgress(); refresh();
    }),
    makeSelect('prep-target', 'Learning target', [[1,'Junior foundations'],[2,'Middle: independent delivery'],[3,'Senior: design and ownership']], progress.profile.target, v => update('target', Number(v))),
    makeSelect('prep-minutes', 'Daily study budget', [[15,'15 minutes'],[30,'30 minutes'],[45,'45 minutes'],[60,'60 minutes'],[90,'90 minutes'],[120,'120 minutes']], progress.profile.minutes, v => update('minutes', Number(v))),
    makeSelect('prep-focus', 'Focus', [['all','All tools'], ...[...new Set(catalog.skills.map(s => s.area))].map(a => [a,a])], progress.profile.focus, v => update('focus', v))
  );
  el.appendChild(controls);
  const stages = document.createElement('div'); stages.className = 'prep-stages';
  for (let level=1; level<=3; level++) {
    const skills = catalog.skills.filter(s => s.level <= level);
    const done = skills.filter(s => PrepEngine.competency(progress,s.id) >= (level === 3 ? 3 : 2) && progress.skills[s.id]?.evidence?.trim()).length;
    const pct = Math.round(done / skills.length * 100);
    const card = document.createElement('div'); card.className = 'prep-stage' + (Number(progress.profile.target) === level ? ' selected' : '');
    card.innerHTML = `<span class="prep-eyebrow">${escapeHtml(catalog.levels[level])}</span><strong>${done} / ${skills.length} skills with evidence</strong><progress value="${pct}" max="100" aria-label="${escapeHtml(catalog.levels[level])} evidence coverage">${pct}%</progress><span class="muted">${level===3 ? 'Explain decisions, tradeoffs and recovery.' : 'Build and test independent working examples.'}</span>`;
    stages.appendChild(card);
  }
  el.appendChild(stages);
}
function followupProblems(skill) {
  const candidates = plan.problems.filter(p => p.skills?.includes(skill.id));
  const result = [], platforms = new Set();
  candidates.sort((a,b) => ({Easy:1,Medium:2,Hard:3}[a.difficulty] || 2) - ({Easy:1,Medium:2,Hard:3}[b.difficulty] || 2));
  for (const p of candidates) {
    if (platforms.has(p.platform)) continue;
    result.push(p); platforms.add(p.platform); if (result.length===3) break;
  }
  return result;
}
function renderDailyPlan() {
  const el = document.getElementById('daily-plan');
  const daily = PrepEngine.dailyPlan(catalog, plan.problems, progress, todayIso());
  el.innerHTML = `<h2>Today’s next steps <span class="muted">${daily.used} / ${daily.budget} min planned</span></h2><p class="activity-note">A study budget, not a timer. Based on your target, prerequisites, skill assessments and practice history. ${daily.dueCount} reviews are due in your focus; the full queue is below. The 80-day LeetCode plan remains available as an optional reference.</p>`;
  if (!daily.tasks.length) {
    el.insertAdjacentHTML('beforeend','<p>Assess your skills below or choose a broader focus to get your next learning step.</p>'); return;
  }
  for (const task of daily.tasks) {
    const card = document.createElement('article'); card.className = 'prep-step';
    card.innerHTML = `<div class="prep-step-heading"><span class="badge">${task.type === 'learn' ? '1 · Learn / deepen' : task.type === 'review' ? 'Review' : '2 · Practise'}</span><span class="muted">${task.minutes} min</span></div><p class="activity-note">${escapeHtml(task.reason)}</p>`;
    if (task.type === 'learn') {
      const s = task.skill;
      card.insertAdjacentHTML('beforeend', `<h3><a href="#skill-${s.id}">${escapeHtml(s.title)}</a></h3><p><strong>Useful at work:</strong> ${escapeHtml(s.work)}</p><p><strong>Interview check:</strong> ${escapeHtml(s.interview)}</p><p>${downloads(s.resources)}</p><p><strong>Then practise:</strong> ${followupProblems(s).map(p => `<a href="#practice-library" data-practice-id="${p.id}">${escapeHtml(p.platform)}: ${escapeHtml(p.title)}</a>`).join(' · ') || escapeHtml(s.exercise)}</p><button type="button" class="secondary-btn">Open learning card and assessment</button>`);
      card.querySelector('button').addEventListener('click', () => focusSkill(s.id));
      card.querySelectorAll('[data-practice-id]').forEach(a => a.addEventListener('click', () => {
        const problem = byId.get(a.dataset.practiceId);
        libraryFilter = { platform:problem.platform, area:'all', status:'all', difficulty:'all', stage:'all', search:problem.title, limit:12 };
        renderPracticeLibrary();
      }));
    } else {
      const ul = document.createElement('ul'); ul.className = 'list'; ul.appendChild(renderProblem(task.problem, { showTrack:true })); card.appendChild(ul);
    }
    el.appendChild(card);
  }
}
function renderSkillPath() {
  const el = document.getElementById('skill-path');
  el.innerHTML = '<h2>Learn first, then build</h2><p class="activity-note">Each card connects a skill to real work, an interview prompt and a practical exercise. The numbers show your own assessment; solving questions does not silently award career-level skills.</p>';
  el.appendChild(makeSelect('skill-area', 'Browse tool / area', [['all','All tools'], ...[...new Set(catalog.skills.map(s => s.area))].map(a => [a,a])], skillArea, v => { skillArea=v; renderSkillPath(); }));
  for (const s of catalog.skills.filter(s => skillArea === 'all' || s.area === skillArea)) {
    const assessed = progress.skills[s.id] || {level:0, evidence:''};
    const level = PrepEngine.competency(progress,s.id);
    const details = document.createElement('details'); details.className = 'prep-skill'; details.id='skill-'+s.id; details.open=openSkills.has(s.id);
    details.addEventListener('toggle', () => { if(details.open) openSkills.add(s.id); else openSkills.delete(s.id); });
    details.innerHTML = `<summary><span class="badge">${escapeHtml(s.area)}</span> ${escapeHtml(s.title)} <span class="muted">${escapeHtml(LEVEL_LABELS[level])} · ${s.level === 1 ? 'Junior' : s.level===2 ? 'Middle' : 'Senior'}</span></summary>
      <div class="prep-skill-body"><p><strong>Prerequisites:</strong> ${s.requires.length ? skillLinks(s.requires) : 'Start here; no prerequisite.'}</p><p><strong>At work:</strong> ${escapeHtml(s.work)}</p><p><strong>In interviews:</strong> ${escapeHtml(s.interview)}</p><p class="prep-resources">${downloads(s.resources)}</p><p><strong>Build it:</strong> ${escapeHtml(s.exercise)}</p><label class="prep-evidence-label" for="evidence-${s.id}">Evidence: code link, result, test or explanation</label><textarea id="evidence-${s.id}" class="notes prep-evidence" rows="3" placeholder="What did you build, test or explain?">${escapeHtml(typeof assessed.evidence==='string' ? assessed.evidence : '')}</textarea><div class="prep-assessment" role="group" aria-label="Assess ${escapeHtml(s.title)}"></div><p class="muted">${assessed.date ? `Last assessed ${escapeHtml(assessed.date)}.` : 'Self assessment. Start with what you already know.'}</p></div>`;
    const evidence = details.querySelector('textarea');
    evidence.addEventListener('input', () => {
      evidence.setCustomValidity('');
      progress.skills[s.id] = { ...(progress.skills[s.id] || {level:0}), evidence:evidence.value, date:todayIso() };
      if (!evidence.value.trim() && progress.skills[s.id].level >=2) {
        progress.skills[s.id].level = 1;
        details.querySelectorAll('.prep-assessment button').forEach((button, n) => {
          button.classList.toggle('chosen', n === 1);
          button.setAttribute('aria-pressed', String(n === 1));
        });
        details.querySelector('summary .muted').textContent = `${LEVEL_LABELS[1]} · ${s.level === 1 ? 'Junior' : s.level===2 ? 'Middle' : 'Senior'}`;
      }
      persistSoon(); renderGrowth(); renderDailyPlan();
    });
    for (let n=0;n<=3;n++) {
      const button = document.createElement('button'); button.type='button'; button.className='secondary-btn' + (level===n ? ' chosen':''); button.textContent=LEVEL_NAMES[n]; button.setAttribute('aria-pressed',String(level===n));
      button.addEventListener('click', () => {
        if(n>=2 && !evidence.value.trim()) { evidence.setCustomValidity('Add a concrete example or explanation before selecting this level.'); evidence.reportValidity(); return; }
        progress.skills[s.id] = {level:n, evidence:evidence.value, date:todayIso()};
        persistProgress(); refresh();
      });
      details.querySelector('.prep-assessment').appendChild(button);
    }
    el.appendChild(details);
  }
}
function renderPracticeLibrary() {
  const el = document.getElementById('practice-library');
  el.innerHTML = '<h2>Practice across platforms</h2><p class="activity-note">LeetCode, DataLemur, HackerRank, original work labs and imported assessments. Read each problem’s prerequisites first. Rate attempts here for every platform; automatic submission import is available only for LeetCode. External platforms may require an account.</p>';
  const controls = document.createElement('div'); controls.className='prep-controls';
  const update = (key,value) => { libraryFilter[key]=value; libraryFilter.limit=12; renderPracticeLibrary(); };
  controls.append(
    makeSelect('library-platform','Platform',[['all','All platforms'], ...[...new Set(plan.problems.map(p=>p.platform))].map(a=>[a,a])],libraryFilter.platform,v=>update('platform',v)),
    makeSelect('library-area','Tool / area',[['all','All tools'], ...[...new Set(catalog.skills.map(s=>s.area))].map(a=>[a,a])],libraryFilter.area,v=>update('area',v)),
    makeSelect('library-status','Practice status',[['all','All questions'],['new','Not attempted'],['due','Due for review'],['started','Attempted']],libraryFilter.status,v=>update('status',v)),
    makeSelect('library-difficulty','Exercise difficulty',[['all','All difficulties'],['Easy','Easy'],['Medium','Medium'],['Hard','Hard']],libraryFilter.difficulty,v=>update('difficulty',v)),
    makeSelect('library-stage','Learning stage',[['all','All stages'],['1','Foundations'],['2','Independent delivery'],['3','Advanced reasoning']],libraryFilter.stage,v=>update('stage',v))
  );
  const search = document.createElement('input'); search.type='search'; search.id='library-search'; search.placeholder='Search title, source or skill'; search.setAttribute('aria-label','Search practice questions'); search.value=libraryFilter.search;
  // Preserve the search field and cursor while replacing only results.
  search.addEventListener('input', () => { libraryFilter.search=search.value; libraryFilter.limit=12; renderLibraryResults(); });
  controls.appendChild(search); el.appendChild(controls);
  const results = document.createElement('div'); results.id='library-results'; el.appendChild(results); renderLibraryResults();
}
function renderLibraryResults() {
  const el=document.getElementById('library-results'); if(!el) return;
  const query=libraryFilter.search.toLowerCase();
  const found=plan.problems.filter(p => {
    const st=stateOf(p.id);
    return (libraryFilter.platform==='all'||p.platform===libraryFilter.platform)
      && (libraryFilter.area==='all'||p.skills?.some(id=>skillById(id)?.area===libraryFilter.area))
      && (libraryFilter.difficulty==='all'||p.difficulty===libraryFilter.difficulty)
      && (libraryFilter.stage==='all'||practiceStage(p)===Number(libraryFilter.stage))
      && (libraryFilter.status==='all'||libraryFilter.status==='new'&&!st.started||libraryFilter.status==='due'&&isDue(st)||libraryFilter.status==='started'&&st.started)
      && (!query||[p.title,p.platform, p.sourceId, ...(p.skills||[]).map(id=>skillById(id)?.title)].join(' ').toLowerCase().includes(query));
  });
  el.innerHTML=`<p class="muted">${found.length} matching questions / exercises · showing ${Math.min(found.length,libraryFilter.limit)}</p>`;
  const ul=document.createElement('ul'); ul.className='list';
  found.slice(0,libraryFilter.limit).forEach(p=>ul.appendChild(renderProblem(p,{showTrack:true}))); el.appendChild(ul);
  if(found.length>libraryFilter.limit) {
    const more=document.createElement('button'); more.type='button'; more.className='secondary-btn'; more.textContent='Show 12 more'; more.addEventListener('click',()=>{libraryFilter.limit+=12;renderLibraryResults();}); el.appendChild(more);
  }
}
function renderSources() {
  const el=document.getElementById('sources'); el.innerHTML='<h2>Real assessments and supplied exercises</h2><p class="activity-note">Shared datasets, rules and original files. Find and rate their questions in the practice library. SQL datasets load automatically with Compose; use database courses at localhost:5433, user courses. Power BI and notebook execution use your own tools.</p>';
  for(const set of interviewSets) {
    const details=document.createElement('details'); details.className='prep-source'; details.id='source-'+set.id; details.open=openSources.has(set.id);
    details.addEventListener('toggle',()=>{if(details.open) openSources.add(set.id);else openSources.delete(set.id);});
    details.innerHTML=`<summary>${escapeHtml(set.title)} <span class="muted">${set.questions.length} questions</span></summary><p>${escapeHtml(set.intro)}</p><p>${escapeHtml(set.data)}</p><p class="prep-downloads">${downloads(set.downloads)}${set.dataUrl ? downloads([{title:'Original repository folder',url:set.dataUrl}]) : ''}</p>${(set.reference||[]).map(r=>`<details class="prep-reference"><summary>${escapeHtml(r.title)}</summary><div class="md">${InterviewMarkdown.render(r.body)}</div></details>`).join('')}<button type="button" class="secondary-btn">Practise these questions</button>`;
    details.querySelector('button').addEventListener('click',()=>{libraryFilter={platform:'all',area:'all',status:'all',difficulty:'all',stage:'all',search:set.id,limit:12};renderPracticeLibrary();document.getElementById('practice-library').scrollIntoView({behavior:'smooth'});}); el.appendChild(details);
  }
}
