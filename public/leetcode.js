const EMAIL_KEY = "course-tracker-email";
let LOCAL_KEY = "leetcode-progress";
let DAY_KEY = "leetcode-day";
const NOTES_KEY = "log";
const REVIEW_LIMIT = 8;
const SQL_LANGS = new Set(["mysql", "mssql", "oraclesql", "postgresql"]);
const TRACKS = { sql: "SQL", pd: "Pandas", sh: "Shell", py: "Python", spark: "PySpark", bi: "BI / DAX", work: "Work exercise" };
const RESULTS = { help: "Needed help", hard: "Hard", ok: "Solved", easy: "Easy for me" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// The backend stores this progress under the authenticated account's id.
// progress = {
//   startDate: "YYYY-MM-DD", username: "<LeetCode username>",
//   log: { "sql:combine-two-tables": [["2026-12-01", "ok"], ["2026-12-04", "help"], …] },
//   checked: { "w1-mock": true }, notes: { log: "…" },
// }
// Each problem's log lists how it went: "help", "hard", "ok" or "easy" (a third field "lc"
// means it was taken from your LeetCode submissions). When to re-solve is worked out from the log.
let email = "";
let progress = emptyProgress();
let progressError = "";
let plan = { intervals: [1, 3, 7, 21], topics: [], problems: [], days: [], weeks: [] };
let byId = new Map();
let topicByKey = new Map();
let activeDay = 1;
let showAllReviews = false;
let syncNote = "";
// The heatmap: LeetCode's answer for the chosen year (null = the past year), or why there is none.
let heat = { year: null, data: null, loading: false, error: "" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_RE = /^[A-Za-z0-9_.-]{1,40}$/;

function emptyProgress() {
  return { startDate: "", username: "", log: {}, exercises: {}, activity: {}, checked: {}, notes: {}, skills: {}, lessons: {}, routines: {}, courseProgress: {}, profile: { current: 1, target: 2, minutes: 60, focus: "all" } };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeProgress(data) {
  const result = { ...emptyProgress(), ...(isPlainObject(data) ? data : {}) };
  for (const key of ["log", "exercises", "activity", "checked", "notes", "skills", "lessons", "routines", "courseProgress"]) if (!isPlainObject(result[key])) result[key] = {};
  result.profile = { ...emptyProgress().profile, ...(isPlainObject(result.profile) ? result.profile : {}) };
  // The roadmap has one destination, Strong Middle. Older profiles could choose
  // Junior, Middle, a single-language track or "senior".
  if(result.profile.levelGoal)result.profile.levelGoal='data-engineering:strong-middle';
  if(result.profile.careerGoal)result.profile.careerGoal='strong-middle';
  if(result.profile.onboarding?.goal)result.profile.onboarding={...result.profile.onboarding,goal:'strong-middle'};
  for (const [id, entries] of Object.entries(result.log)) {
    const clean = PrepEngine.cleanLog(entries);
    if (clean.length) result.log[id] = clean;
    else delete result.log[id];
  }
  if (typeof result.username !== "string" || !USER_RE.test(result.username)) result.username = "";
  return result;
}

function hasProgress(p) {
  return Object.keys(p.log).length > 0 || Object.keys(p.checked).length > 0 || Object.keys(p.skills).length > 0 || Object.keys(p.notes).length > 0 || Boolean(p.startDate || p.username || p.profile?.levelGoal || p.profile?.onboarding) || Object.keys(p.lessons).length > 0;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// Plan text may mark code with `backticks`. Escape first, then add the tags.
function formatText(str) {
  return escapeHtml(str).replace(/`([^`]+)`/g, "<code>$1</code>");
}

// ---------------------------------------------------------------- saving

function readLocal() {
  try {
    return normalizeProgress(JSON.parse(localStorage.getItem(LOCAL_KEY)));
  } catch {
    return emptyProgress();
  }
}

async function loadProgress() {
  progressError = "";
  if (!email) {
    progress = readLocal();
    await loadCourseProgress();
    await loadCompetence();
    return;
  }
  try {
    const res = await fetch(`/api/leetcode-progress/${encodeURIComponent(email)}`);
    if (!res.ok) throw new Error(`status ${res.status}`);
    progress = normalizeProgress(await res.json());
    // A new self-hosted database can start with the copy already in this browser.
    const local = readLocal();
    if (!hasProgress(progress) && hasProgress(local)) {
      progress = local;
      await persistProgress();
    }
  } catch {
    progress = readLocal();
    progressError = "Couldn't load Interview Preparation progress from the server — showing this browser's copy.";
  }
  await loadCourseProgress();
  await loadCompetence();
}

function saveLocal() {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(progress));
  } catch {
    // Storage may be unavailable (private mode) — the server copy still saves.
  }
}

// auth.js journals changes immediately and serializes their network requests.
let persistChain = Promise.resolve();

function persistProgress() {
  saveLocal();
  if (!email) return persistChain;
  const targetEmail = email;
  const body = JSON.stringify(progress);
  // Queue and journal immediately, so a reload cannot discard a waiting save.
  persistChain = fetch(`/api/leetcode-progress/${encodeURIComponent(targetEmail)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new TextEncoder().encode(body).length < 60000,
    }).then(res=>{
    if (!res.ok) throw new Error(`status ${res.status}`);
    progressError = "";
  }).catch(() => {
    progressError = "Could not save to the server. Your changes are saved in this browser; make another change to retry.";
  }).then(renderStatus);
  return persistChain;
}

let saveTimer = null;
function persistSoon(delay = 600) {
  saveLocal();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistProgress();
  }, delay);
}

function flushSave() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  persistProgress();
}

window.addEventListener("pagehide", flushSave);

// ---------------------------------------------------------------- dates (local calendar)

function isoOf(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function todayIso() {
  return isoOf(new Date());
}

function dayNumber(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

function addDays(iso, n) {
  return new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);
}

function shortDate(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

function longDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

// Day 1 of the plan is the start date.
function todayNumber() {
  if (!progress.startDate) return null;
  return dayNumber(todayIso()) - dayNumber(progress.startDate) + 1;
}

function todayInPlan() {
  const n = todayNumber();
  return n && n >= 1 && n <= plan.days.length ? n : null;
}

// ---------------------------------------------------------------- spaced repetition
// Replay existing solve logs using the adaptive scheduler, retaining their stable ids.

function stateOf(id) {
  return PrepEngine.state(progress.log[id], byId.get(id)?.difficulty, todayIso());
}

function isDue(st, today = todayIso()) {
  return st.started && st.due !== null && st.due <= today;
}

function logWithRating(id, result) {
  const today = todayIso();
  // A second click on the same day changes that day's answer instead of adding a solve.
  const log = (progress.log[id] || []).filter(e => e[0] !== today);
  // Keep the review date this attempt answered (index 3), so a later change of the
  // scheduling rules still counts an on-time re-solve as on time.
  const shown = PrepEngine.state(log, byId.get(id)?.difficulty, today).due;
  log.push(shown ? [today, result, null, shown] : [today, result]);
  return log;
}

function rate(id, result) {
  progress.log[id] = logWithRating(id, result);
  clearDailyProblemChecks(id);
  persistProgress();
  refresh();
}

function clearDailyProblemChecks(id) {
  for (const type of ['practice','review']) delete progress.checked[`routine:${todayIso()}:${type}:${id}`];
  for (const task of progress.routines[todayIso()]?.tasks||[]) if(task.problemId===id){
    delete progress.checked[routineTaskKey(task)];
    if(task.type==='apply')delete progress.activity[todayIso()]?.['block:'+task.skillId];
  }
}

function undo(id) {
  const log = [...(progress.log[id] || [])];
  if (log.at(-1)?.[0] === todayIso()) log.pop();
  // Older daily checkboxes could mark a problem complete without a rating.
  // Undo clears both forms of completion while keeping previous-day attempts.
  clearDailyProblemChecks(id);
  if (log.length) progress.log[id] = log;
  else delete progress.log[id];
  persistProgress();
  refresh();
}

// Accepted LeetCode submissions (the latest 20) count as "Solved": a new problem, or a re-solve that
// was due. Only submissions from the start date on, so older practice doesn't start re-solve timers.
function applyRecent(recent) {
  if (!progress.startDate || !Array.isArray(recent)) return [];
  const added = [];
  for (const sub of [...recent].sort((a, b) => a.ts - b.ts)) {
    const tracks = SQL_LANGS.has(sub.lang) ? ["sql"] : sub.lang === "pythondata" ? ["pd"] : sub.lang === "bash" ? ["sh"] : ["py"];
    const problem = tracks.map((t) => byId.get(`${t}:${sub.slug}`)).find(Boolean);
    if (!problem) continue;
    const date = isoOf(new Date(sub.ts * 1000));
    if (date < progress.startDate || date > todayIso()) continue;
    const st = stateOf(problem.id);
    if (st.started && (date <= st.last[0] || st.due === null || date < st.due)) continue;
    progress.log[problem.id] = [...st.log, st.due ? [date, "ok", "lc", st.due] : [date, "ok", "lc"]];
    added.push(problem);
  }
  return added;
}

// ---------------------------------------------------------------- problem rows

function problemUrl(p) {
  return p.url || `https://leetcode.com/problems/${p.slug}/`;
}

function reviewText(st) {
  return st.retired ? 'No more automatic reviews' : st.due ? 'Review on '+shortDate(st.due) : 'Not scheduled';
}

function statusText(st) {
  const today = todayIso();
  if (!st.started) return "";
  const [date, result, src] = st.last;
  const from = src === "lc" ? " (from LeetCode)" : "";
  if(st.retired)return `${date===today?RESULTS[result]+' today · ':''}No more automatic reviews · Easy on two spaced attempts. Practise anytime; Hard or Needed help restarts reviews.`;
  const next = `${st.mastered ? " · ★ strong" : ""} · re-solve on ${shortDate(st.due)}`;
  if (date === today) return `${RESULTS[result]} today${from}${next}`;
  if (isDue(st, today)) {
    const since = st.due < today ? `since ${shortDate(st.due)}` : "today";
    return `Re-solve due ${since} · last time: ${RESULTS[result].toLowerCase()} on ${shortDate(date)}`;
  }
  const times = st.log.length === 1 ? "" : ` · ${st.log.length} solves`;
  if (st.mastered) return `★ Strong · last solved ${shortDate(date)}${times} · review ${shortDate(st.due)}`;
  return `${RESULTS[result]} on ${shortDate(date)}${from}${times} · re-solve on ${shortDate(st.due)}`;
}

function renderProblem(p, { showTrack = false, showRatings = true } = {}) {
  const st = stateOf(p.id);
  const today = todayIso();
  const ratedToday = st.started && st.last[0] === today;
  const actionable = !st.started || isDue(st, today) || ratedToday || st.retired;
  const li = document.createElement("li");
  li.className = "item lc-row" + (st.mastered ? " mastered" : st.started && !isDue(st, today) ? " solved" : "") + (isDue(st, today) && !ratedToday ? " due" : "");

  const main = document.createElement("div");
  main.className = "lc-main";
  const track = showTrack ? `<span class="badge lc-track lc-track-${p.track}">${TRACKS[p.track]}</span>` : "";
  main.innerHTML = `
    <div class="lc-title">${track}<a href="${escapeHtml(problemUrl(p))}" ${p.url?.startsWith("#") ? "" : 'target="_blank" rel="noopener"'}>${p.n ? `${p.n}. ` : ""}${escapeHtml(p.title)}</a>
      <span class="lc-diff lc-${p.difficulty.toLowerCase()}">${p.difficulty}</span></div>
    <div class="lc-status">${escapeHtml(p.platform || "LeetCode")}</div>
    ${st.started ? `<div class="lc-status">${escapeHtml(statusText(st))}</div>` : ""}
  `;
  li.appendChild(main);
  appendPreparationContext(main, p);

  if (actionable && showRatings) {
    const buttons = document.createElement("div");
    buttons.className = "lc-rate";
    for (const result of ["help", "hard", "ok", "easy"]) {
      const btn = document.createElement("button");
      btn.type = "button";
      const chosen = ratedToday && st.last[1] === result;
      btn.className = `lc-rate-btn lc-rate-${result}` + (chosen ? " chosen" : "");
      btn.textContent = RESULTS[result];
      btn.setAttribute("aria-pressed", chosen ? "true" : "false");
      btn.addEventListener("click", () => rate(p.id, result));
      buttons.appendChild(btn);
    }
    if (ratedToday) {
      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "link-btn lc-undo";
      undoBtn.textContent = "undo";
      undoBtn.addEventListener("click", () => undo(p.id));
      buttons.appendChild(undoBtn);
    }
    li.appendChild(buttons);
  }
  return li;
}

// ---------------------------------------------------------------- heatmap

function heatRange() {
  if (heat.year) return { start: `${heat.year}-01-01`, end: `${heat.year}-12-31` };
  const end = todayIso();
  return { start: addDays(end, -365), end };
}

// Solves and re-solves logged on this page, per day: shown until a LeetCode username is set.
function trackerCounts() {
  const counts = new Map();
  for (const entries of Object.values(progress.log)) {
    for (const [date] of entries) counts.set(date, (counts.get(date) || 0) + 1);
  }
  return counts;
}

function maxStreak(counts, start, end) {
  let best = 0;
  let run = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    run = counts.get(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

async function loadHeat() {
  const username = progress.username;
  if (!username) {
    heat = { year: heat.year, data: null, loading: false, error: "" };
    renderHeat();
    return;
  }
  const year = heat.year;
  heat = { year, data: heat.data && heat.data.username.toLowerCase() === username.toLowerCase() ? heat.data : null, loading: true, error: "" };
  renderHeat();
  try {
    const res = await fetch(`/api/leetcode/${encodeURIComponent(username)}${year ? `?year=${year}` : ""}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `status ${res.status}`);
    if (progress.username !== username || heat.year !== year) return; // changed while loading
    heat = { year, data: body, loading: false, error: "" };
    if (!year) {
      const added = applyRecent(body.recent);
      if (added.length) {
        persistProgress();
        syncNote = `Marked as solved from your LeetCode submissions: ${added.map((p) => `${p.n}. ${p.title}`).join(", ")}. Change the answer if you needed help.`;
      }
    }
  } catch (err) {
    if (progress.username !== username || heat.year !== year) return;
    heat = { year, data: null, loading: false, error: err.message };
  }
  refresh();
}

function renderHeat() {
  const el = document.getElementById("heatmap");
  el.innerHTML = "";
  const { start, end } = heatRange();
  const fromLeetCode = Boolean(heat.data);
  let counts;
  if (fromLeetCode) {
    counts = new Map();
    for (const [ts, n] of Object.entries(heat.data.calendar)) {
      const day = LeetCodeHeatmap.toIso(Number(ts) * 1000);
      counts.set(day, (counts.get(day) || 0) + n);
    }
  } else {
    counts = trackerCounts();
  }
  let total = 0;
  let active = 0;
  for (const [day, n] of counts) {
    if (day >= start && day <= end) {
      total += n;
      if (n) active++;
    }
  }
  const when = heat.year ? `in ${heat.year}` : "in the past one year";

  const head = document.createElement("div");
  head.className = "hm-head";
  const title = document.createElement("div");
  title.className = "hm-title";
  title.innerHTML = fromLeetCode
    ? `<strong>${total.toLocaleString("en-US")}</strong> submissions ${when}`
    : `<strong>${total.toLocaleString("en-US")}</strong> solves on this page ${when}`;
  head.appendChild(title);

  if (fromLeetCode || (progress.username && heat.year)) {
    const select = document.createElement("select");
    select.className = "hm-year";
    select.setAttribute("aria-label", "Year");
    const years = [...new Set([...(heat.data ? heat.data.activeYears : []), ...(heat.year ? [heat.year] : [])])].sort((a, b) => b - a);
    select.innerHTML = `<option value="">Current</option>` + years.map((y) => `<option value="${y}">${y}</option>`).join("");
    select.value = heat.year ? String(heat.year) : "";
    select.addEventListener("change", () => {
      heat.year = select.value ? Number(select.value) : null;
      loadHeat();
    });
    head.appendChild(select);
  }
  el.appendChild(head);

  const stats = document.createElement("div");
  stats.className = "hm-stats";
  const days = fromLeetCode ? heat.data.totalActiveDays : active;
  const streak = fromLeetCode ? heat.data.streak : maxStreak(counts, start, end);
  stats.innerHTML = `Total active days: <strong>${days}</strong><span>Max streak: <strong>${streak}</strong></span>`;
  el.appendChild(stats);

  const grid = document.createElement("div");
  grid.className = "hm-grid";
  LeetCodeHeatmap.render(grid, { counts, start, end, unit: fromLeetCode ? "submission" : "solve" });
  el.appendChild(grid);
  grid.scrollLeft = grid.scrollWidth; // on narrow screens, open on the latest months

  const foot = document.createElement("div");
  foot.className = "hm-foot";
  if (progress.username) {
    const note = heat.loading
      ? "Loading your LeetCode calendar…"
      : heat.error
        ? `${escapeHtml(heat.error)}. Showing the solves you rated on this page instead.`
        : "";
    foot.innerHTML = `${note ? `<span class="hm-note">${note}</span>` : ""}
      <span>LeetCode: <a href="https://leetcode.com/u/${encodeURIComponent(progress.username)}/" target="_blank" rel="noopener">${escapeHtml(progress.username)}</a>
      <button type="button" class="link-btn" id="lc-user-change">change</button></span>`;
    el.appendChild(foot);
    document.getElementById("lc-user-change").addEventListener("click", () => {
      progress.username = "";
      heat = { year: null, data: null, loading: false, error: "" };
      persistProgress();
      refresh();
      document.getElementById("lc-user").focus();
    });
    return;
  }
  foot.innerHTML = `
    <label for="lc-user">Your LeetCode username</label>
    <input id="lc-user" type="text" autocomplete="off" spellcheck="false" placeholder="e.g. the name in leetcode.com/u/…" />
    <button type="button" id="lc-user-save" class="secondary-btn">Show my submissions</button>
    <span class="hm-note">Until then this counts the solves you rate on this page. With it, problems you get accepted on LeetCode are marked here too.</span>
  `;
  el.appendChild(foot);
  const input = document.getElementById("lc-user");
  const save = () => {
    const value = input.value.trim().replace(/^https?:\/\/leetcode\.com\/(u\/)?/i, "").replace(/\/.*$/, "");
    if (!USER_RE.test(value)) {
      alert("Enter your LeetCode username (letters, digits, - _ .).");
      return;
    }
    progress.username = value;
    heat = { year: null, data: null, loading: false, error: "" };
    persistProgress();
    loadHeat();
  };
  document.getElementById("lc-user-save").addEventListener("click", save);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") save();
  });
}

// ---------------------------------------------------------------- re-solve list

function reviewLists() {
  const today = todayIso();
  const doneToday = [];
  for (const p of plan.problems) {
    const st = stateOf(p.id);
    if (!st.started) continue;
    if (st.last[0] === today && st.log.length > 1) doneToday.push(p);
  }
  return { due: PrepEngine.reviewQueue(plan.problems, progress, today).map(x => x.p), doneToday };
}

function nextReview() {
  let next = null;
  let count = 0;
  for (const p of plan.problems) {
    const st = stateOf(p.id);
    if (!st.started || st.due === null || st.due <= todayIso()) continue;
    if (next === null || st.due < next) {
      next = st.due;
      count = 1;
    } else if (st.due === next) count++;
  }
  return next ? { date: next, count } : null;
}

function renderReviews() {
  const el = document.getElementById("reviews");
  el.innerHTML = "";
  const { due, doneToday } = reviewLists();
  const card = document.createElement("section");
  card.className = "part day-card lc-reviews";
  card.innerHTML = `
    <h3 class="part-heading">Re-solve today <span class="muted">${due.length ? `${due.length} due` : ""}${doneToday.length ? `${due.length ? " · " : ""}${doneToday.length} done` : ""}</span></h3>
    <p class="activity-note">Try again without your old answer. Easy questions get longer gaps and leave automatic reviews after two “Easy for me” attempts on scheduled review days. Medium and Hard questions keep recurring. Needed help returns tomorrow; a Hard rating brings an earlier review. Retired questions stay in the library for optional practice. Recall percentages are estimates from a heuristic.</p>
  `;
  const ul = document.createElement("ul");
  ul.className = "list";
  const shown = showAllReviews ? due : due.slice(0, REVIEW_LIMIT);
  shown.forEach((p) => ul.appendChild(renderProblem(p, { showTrack: true })));
  doneToday.forEach((p) => ul.appendChild(renderProblem(p, { showTrack: true })));
  if (ul.children.length) card.appendChild(ul);
  if (due.length > REVIEW_LIMIT) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "secondary-btn lc-more";
    more.textContent = showAllReviews ? "Show fewer" : `Show all ${due.length} by review priority`;
    more.addEventListener("click", () => {
      showAllReviews = !showAllReviews;
      refresh();
    });
    card.appendChild(more);
  }
  if (!due.length && !doneToday.length) {
    const next = nextReview();
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = next
      ? `Nothing to re-solve today. Next: ${next.count} problem${next.count === 1 ? "" : "s"} on ${shortDate(next.date)}.`
      : "Nothing to re-solve yet: problems show up here a few days after you first solve them.";
    card.appendChild(p);
  }
  el.appendChild(card);
}

// ---------------------------------------------------------------- the day plan

function dayDone(day) {
  if (day.review) return { done: ["catchup", "mock"].filter((k) => progress.checked[`w${day.week}-${k}`]).length, total: 2 };
  const done = day.problems.filter((id) => stateOf(id).started).length;
  return { done, total: day.problems.length };
}

function selectDay(n) {
  activeDay = Math.min(Math.max(n, 1), plan.days.length);
  try {
    localStorage.setItem(DAY_KEY, String(activeDay));
  } catch {}
}

function goToDay(n) {
  selectDay(n);
  refresh();
  document.getElementById("week-grid").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderWeekGrid() {
  const el = document.getElementById("week-grid");
  el.innerHTML = "";
  const today = todayInPlan();
  for (const week of plan.weeks) {
    const row = document.createElement("div");
    row.className = "lc-week";
    const label = document.createElement("span");
    label.className = "lc-week-label";
    label.textContent = `W${week.n}`;
    label.title = week.theme;
    row.appendChild(label);
    plan.days
      .filter((d) => d.week === week.n)
      .forEach((day) => {
        const { done, total } = dayDone(day);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          "day-cell" +
          (day.n === activeDay ? " active" : "") +
          (total && done === total ? " done" : done > 0 ? " partial" : "") +
          (day.n === today ? " today" : "") +
          (day.review ? " review" : "");
        btn.textContent = day.n;
        btn.title = day.review ? `Day ${day.n}: catch-up and timed mock — ${done}/${total} done` : `Day ${day.n} — ${done}/${total} solved`;
        btn.setAttribute("aria-label", btn.title);
        btn.addEventListener("click", () => {
          selectDay(day.n);
          refresh();
        });
        row.appendChild(btn);
      });
    el.appendChild(row);
  }
}

function renderCheckTask(id, kind, text, links) {
  const on = Boolean(progress.checked[id]);
  const li = document.createElement("li");
  li.className = "item check-item day-task" + (on ? " done" : "");
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = on;
  box.addEventListener("change", () => {
    if (box.checked) progress.checked[id] = true;
    else delete progress.checked[id];
    persistProgress();
    refresh();
  });
  const body = document.createElement("span");
  body.className = "check-text";
  body.innerHTML = `<span class="badge kind kind-${kind}">${kind === "test" ? "Mock" : "Catch-up"}</span>${formatText(text)}`;
  label.append(box, body);
  li.appendChild(label);
  if (links.length) {
    const list = document.createElement("ul");
    list.className = "task-links";
    for (const p of links) {
      const row = document.createElement("li");
      row.innerHTML = `<span class="tl-type">${TRACKS[p.track]}</span><a href="${problemUrl(p)}" target="_blank" rel="noopener">${p.n}. ${escapeHtml(p.title)}</a>`;
      list.appendChild(row);
    }
    li.appendChild(list);
  }
  return li;
}

function renderDayPanel() {
  const el = document.getElementById("day-panel");
  el.innerHTML = "";
  const day = plan.days[activeDay - 1];
  if (!day) return;
  const today = todayInPlan();
  const week = plan.weeks[day.week - 1];
  const dow = (day.n - 1) % 7 + 1;
  const date = progress.startDate ? ` · ${longDate(addDays(progress.startDate, day.n - 1))}` : "";
  const load = day.review ? "no new problems" : `about ${day.minutes} minutes of new problems, plus your re-solves`;

  const card = document.createElement("section");
  card.className = "part day-card";
  card.innerHTML = `
    <h3 class="part-heading">Day ${day.n}${day.n === today ? ' <span class="day-today">today</span>' : ""}</h3>
    <div class="day-meta">Week ${day.week}, day ${dow}${escapeHtml(date)} · ${load}</div>
    ${week && week.theme && !day.review ? `<p class="day-goal"><strong>This week:</strong> ${escapeHtml(week.theme)}</p>` : ""}
  `;

  if (day.review) {
    const ul = document.createElement("ul");
    ul.className = "list";
    ul.appendChild(renderCheckTask(`w${day.week}-catchup`, "review", "Solve any problem from this week you skipped, then clear the re-solve list at the top of the page.", []));
    ul.appendChild(
      renderCheckTask(
        `w${day.week}-mock`,
        "test",
        "Timed mock, like a real screen: solve these two again with a 20-minute timer each, no notes, explaining your approach out loud before you type.",
        day.mock.map((id) => byId.get(id)).filter(Boolean)
      )
    );
    card.appendChild(ul);
  } else {
    // Problems come grouped by topic, each topic with the one idea it trains.
    let current = null;
    let ul = null;
    for (const id of day.problems) {
      const p = byId.get(id);
      if (!p) continue;
      if (p.topic !== current) {
        current = p.topic;
        const topic = topicByKey.get(p.topic);
        const head = document.createElement("div");
        head.className = "lc-topic";
        head.innerHTML = `<div><span class="badge lc-track lc-track-${p.track}">${TRACKS[p.track]}</span><strong>${escapeHtml(topic.title)}</strong></div>
          <div class="lc-learn">${formatText(topic.learn)}</div>`;
        card.appendChild(head);
        ul = document.createElement("ul");
        ul.className = "list";
        card.appendChild(ul);
      }
      ul.appendChild(renderProblem(p));
    }
  }

  const nav = document.createElement("div");
  nav.className = "day-nav";
  const addButton = (text, n, primary) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = primary ? "next-btn" : "secondary-btn";
    btn.textContent = text;
    btn.addEventListener("click", () => goToDay(n));
    nav.appendChild(btn);
  };
  if (day.n > 1) addButton(`← Day ${day.n - 1}`, day.n - 1, false);
  if (today && today !== day.n) addButton("Today", today, false);
  if (day.n < plan.days.length) addButton(`Day ${day.n + 1} →`, day.n + 1, true);
  card.appendChild(nav);
  el.appendChild(card);
}

// ---------------------------------------------------------------- all problems by topic

function renderTopics() {
  const el = document.getElementById("topics");
  el.innerHTML = '<h3 class="section-heading">All problems by topic</h3>';
  for (const topic of plan.topics) {
    const problems = plan.problems.filter((p) => p.topic === topic.key);
    const solved = problems.filter((p) => stateOf(p.id).started).length;
    const mastered = problems.filter((p) => stateOf(p.id).mastered).length;
    const details = document.createElement("details");
    details.className = "lc-group";
    details.dataset.topic = topic.key;
    if (openTopics.has(topic.key)) details.open = true;
    details.addEventListener("toggle", () => {
      if (details.open) openTopics.add(topic.key);
      else openTopics.delete(topic.key);
    });
    const summary = document.createElement("summary");
    summary.innerHTML = `<span class="badge lc-track lc-track-${topic.track}">${TRACKS[topic.track]}</span>${escapeHtml(topic.title)}
      <span class="muted">${solved}/${problems.length} solved${mastered ? ` · ${mastered} strong` : ""}</span>`;
    details.appendChild(summary);
    const learn = document.createElement("div");
    learn.className = "lc-learn";
    learn.innerHTML = formatText(topic.learn);
    details.appendChild(learn);
    const ul = document.createElement("ul");
    ul.className = "list";
    problems.forEach((p) => ul.appendChild(renderProblem(p)));
    details.appendChild(ul);
    el.appendChild(details);
  }
}

const openTopics = new Set();

// ---------------------------------------------------------------- the rest of the page

function renderOverallProgress() {
  const holder = document.getElementById("overall-progress");
  const total = plan.problems.length;
  if (!total) {
    holder.innerHTML = "";
    return;
  }
  const solved = plan.problems.filter((p) => stateOf(p.id).started).length;
  const mastered = plan.problems.filter((p) => stateOf(p.id).mastered).length;
  const pct = Math.round((solved / total) * 100);
  holder.innerHTML = `
    <div class="progress">
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="progress-text">${pct}% — ${solved} of ${total} problems attempted · ${mastered} strong</div>
    </div>`;
}

function renderStartDate() {
  document.getElementById("start-date").value = progress.startDate || "";
  const hint = document.getElementById("today-hint");
  const n = todayNumber();
  if (n === null) hint.textContent = "Set it to see which day of the plan today is.";
  else if (n < 1) hint.textContent = `Starts in ${1 - n} day${1 - n === 1 ? "" : "s"}.`;
  else if (n > plan.days.length) hint.textContent = `All ${plan.days.length} days are behind you: keep clearing your re-solves.`;
  else hint.textContent = `Today is day ${n} of ${plan.days.length}.`;
}

function renderNotes() {
  const el = document.getElementById("notes");
  el.innerHTML = '<h3 class="section-heading">Notes: patterns and mistakes</h3>';
  const textarea = document.createElement("textarea");
  textarea.className = "notes";
  textarea.rows = 6;
  textarea.placeholder =
    "Mistakes I keep making: NOT IN with a NULL in the list returns nothing (607 Sales Person)\nPatterns to remember: latest row per key = ROW_NUMBER() … ORDER BY ts DESC = 1";
  textarea.value = progress.notes[NOTES_KEY] || "";
  textarea.addEventListener("input", () => {
    if (textarea.value) progress.notes[NOTES_KEY] = textarea.value;
    else delete progress.notes[NOTES_KEY];
    persistSoon();
  });
  el.appendChild(textarea);
}

function renderStatus() {
  const el = document.getElementById("status");
  el.textContent = [progressError, syncNote].filter(Boolean).join(" ");
}

function renderAccount(){LMSAuth.render(document.getElementById('account'));}

function refresh() {
  const scrollY = window.scrollY;
  renderHeat();
  renderLearningActivity();
  renderOverallProgress();
  renderStartDate();
  renderStatus();
  renderReviews();
  renderWeekGrid();
  renderDayPanel();
  renderGrowth();
  renderCareerPath();
  renderDailyPlan();
  renderSkillPath();
  renderPracticeLibrary();
  renderSources();
  renderNotes();
  renderCompetence();
  restoreViewTarget();
  window.scrollTo(0, scrollY);
  if(needsOnboarding()&&!onboardingDialog.open)openOnboarding();
}

async function main() {
  const account=await LMSAuth.init();if(!account)return;
  email=account.email;
  DAY_KEY=LMSAuth.key("leetcode-day");
  LOCAL_KEY=LMSAuth.key("leetcode-progress");
  renderAccount();
  try {
    const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); };
    const [data, learning, interviews] = await Promise.all([get("/api/leetcode-plan"), get("/api/preparation-catalog"), get("/api/interview-questions"), loadProgress()]);
    catalog = learning;
    interviewSets = interviews.sets || [];
    plan = { ...plan, ...data };
    plan.problems = [
      ...plan.problems.map(p => ({ ...p, platform: "LeetCode", skills: catalog.topicSkills[p.topic] || [] })),
      ...catalog.problems,
      ...Object.values(progress.exercises),
      ...interviewSets.flatMap(set => set.questions.map(q => ({ ...q, id: `real:${set.id}:${q.id}`, sourceId: set.id, track: set.track || "sql", topic: q.skills?.[0] || "sql-basics", platform: set.id === "northbank-stage1" ? "Real assessment" : "Telegram exercises", difficulty: q.difficulty || "Medium", skills: q.skills || ["sql-basics"], url: `#source-${set.id}`, minutes: q.difficulty === "Hard" ? 45 : 20 }))),
    ];
    byId = new Map(plan.problems.map((p) => [p.id, p]));
    topicByKey = new Map(plan.topics.map((t) => [t.key, t]));
    let saved = null;
    try {
      saved = Number(localStorage.getItem(DAY_KEY));
    } catch {}
    activeDay = todayInPlan() || (saved >= 1 && saved <= plan.days.length ? saved : 1);
    refresh();
  } catch {
    document.getElementById("status").textContent = "Could not load Interview Preparation. Reload to retry.";
    return;
  }
  loadHeat();

  document.getElementById("start-date").addEventListener("change", (e) => {
    progress.startDate = e.target.value;
    persistProgress();
    if (todayInPlan()) selectDay(todayInPlan());
    refresh();
    loadHeat(); // submissions from the new start date on can now be marked
  });
}

main();
