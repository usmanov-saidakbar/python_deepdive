const EMAIL_KEY = "course-tracker-email";
let LOCAL_KEY = "interview-progress";
const NOTES_KEY = "log";

// Same email-keyed storage as the other pages, under its own server key (interview:<email>).
// progress = { checked: { "northbank-stage1:T1": true, … }, notes: { log: "…" } }
let email = "";
let progress = emptyProgress();
let progressError = "";
let sets = [];
const openQuestions = new Set();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function emptyProgress() {
  return { checked: {}, notes: {} };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeProgress(data) {
  const result = { ...emptyProgress(), ...(isPlainObject(data) ? data : {}) };
  for (const key of ["checked", "notes"]) if (!isPlainObject(result[key])) result[key] = {};
  for (const [key, value] of Object.entries(result.checked)) if (value !== true) delete result.checked[key];
  return result;
}

function hasProgress(p) {
  return Object.keys(p.checked).length > 0 || Object.keys(p.notes).length > 0;
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ---------------------------------------------------------------- Markdown
// The question text is Markdown copied from the question folder. Only what it uses is supported:
// paragraphs, bullet and numbered lists (nested by indent), tables, ``` code blocks, **bold**,
// *italic* and `code`. Everything is escaped first, so the text can't inject HTML.

function inline(text) {
  const codes = [];
  const held = text.replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code);
    return `${codes.length - 1}`;
  });
  return escapeHtml(held)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;]|$)/g, "$1<em>$2</em>")
    .replace(/(\d+)/g, (_, i) => `<code>${escapeHtml(codes[Number(i)])}</code>`);
}

const LIST_RE = /^(\s*)([*-]|\d+\.)\s+(.*)$/;

function tableCells(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function renderList(items) {
  let html = "";
  const stack = [];
  for (const item of items) {
    while (stack.length && item.indent < stack[stack.length - 1].indent) {
      html += `</li></${stack.pop().tag}>`;
    }
    const top = stack[stack.length - 1];
    if (!top || item.indent > top.indent) {
      const tag = item.ordered ? "ol" : "ul";
      html += `<${tag}><li>${inline(item.text)}`;
      stack.push({ indent: item.indent, tag });
    } else {
      html += `</li><li>${inline(item.text)}`;
    }
  }
  while (stack.length) html += `</li></${stack.pop().tag}>`;
  return html;
}

function renderMarkdown(md) {
  const lines = md.split("\n");
  let html = "";
  let i = 0;
  const startsBlock = (k) =>
    LIST_RE.test(lines[k]) || lines[k].startsWith("|") || lines[k].trimStart().startsWith("```");
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (line.trimStart().startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith("```")) code.push(lines[i++]);
      i++;
      html += `<pre class="md-code"><code>${escapeHtml(code.join("\n"))}</code></pre>`;
    } else if (line.startsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|?$/.test(lines[i + 1])) {
      const head = tableCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(tableCells(lines[i++]));
      html +=
        '<div class="md-table"><table><thead><tr>' +
        head.map((c) => `<th>${inline(c)}</th>`).join("") +
        "</tr></thead><tbody>" +
        rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") +
        "</tbody></table></div>";
    } else if (LIST_RE.test(line)) {
      const items = [];
      while (i < lines.length && lines[i].trim()) {
        const m = lines[i].match(LIST_RE);
        if (m) items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
        else if (/^\s/.test(lines[i]) && items.length) items[items.length - 1].text += " " + lines[i].trim();
        else break;
        i++;
      }
      html += renderList(items);
    } else {
      const text = [];
      while (i < lines.length && lines[i].trim() && (!startsBlock(i) || !text.length)) text.push(lines[i++].trim());
      html += `<p>${inline(text.join(" "))}</p>`;
    }
  }
  return html;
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
    return;
  }
  try {
    const res = await fetch(`/api/interview-progress/${encodeURIComponent(email)}`);
    if (!res.ok) throw new Error(`status ${res.status}`);
    progress = normalizeProgress(await res.json());
  } catch {
    progress = readLocal();
    progressError = "Couldn't load your saved interview progress from the server — showing this browser's copy.";
  }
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
  persistChain = fetch(`/api/interview-progress/${encodeURIComponent(targetEmail)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new TextEncoder().encode(body).length < 60000,
    }).catch(() => {});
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

// ---------------------------------------------------------------- the page

const keyOf = (set, q) => `${set.id}:${q.id}`;

function solvedCount(set) {
  return set.questions.filter((q) => progress.checked[keyOf(set, q)]).length;
}

function renderOverallProgress() {
  const holder = document.getElementById("overall-progress");
  const total = sets.reduce((n, s) => n + s.questions.length, 0);
  if (!total) {
    holder.innerHTML = "";
    return;
  }
  const solved = sets.reduce((n, s) => n + solvedCount(s), 0);
  const pct = Math.round((solved / total) * 100);
  holder.innerHTML = `
    <div class="progress">
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="progress-text">${pct}% — ${solved} of ${total} questions solved</div>
    </div>`;
  for (const set of sets) {
    const count = document.querySelector(`[data-set-count="${set.id}"]`);
    if (count) count.textContent = `${solvedCount(set)}/${set.questions.length} solved`;
  }
}

function renderQuestion(set, q) {
  const key = keyOf(set, q);
  const card = document.createElement("div");
  card.className = "iq-card" + (progress.checked[key] ? " done" : "");

  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = Boolean(progress.checked[key]);
  box.setAttribute("aria-label", `Mark ${q.id} solved`);
  box.addEventListener("change", () => {
    if (box.checked) progress.checked[key] = true;
    else delete progress.checked[key];
    card.classList.toggle("done", box.checked);
    persistSoon();
    renderOverallProgress();
  });
  card.appendChild(box);

  const details = document.createElement("details");
  details.className = "iq-q";
  if (openQuestions.has(key)) details.open = true;
  details.addEventListener("toggle", () => {
    if (details.open) openQuestions.add(key);
    else openQuestions.delete(key);
  });
  details.innerHTML = `<summary><span class="badge iq-id">${escapeHtml(q.id)}</span>${escapeHtml(q.title)}</summary>
    <div class="md">${renderMarkdown(q.body)}</div>
    <p><a href="/workspace.html?set=${encodeURIComponent(set.id)}&amp;task=${encodeURIComponent(q.id.toLowerCase())}" target="_blank" rel="noopener">Solve online ↗</a></p>`;
  card.appendChild(details);
  return card;
}

function renderSets() {
  const holder = document.getElementById("sets");
  holder.innerHTML = "";
  for (const set of sets) {
    const section = document.createElement("section");
    section.className = "section iq-set";
    section.innerHTML = `
      <h3 class="section-heading">${escapeHtml(set.title)}
        <span class="muted" data-set-count="${escapeHtml(set.id)}"></span></h3>
      <p class="iq-intro">${inline(set.intro)}</p>
      <p class="iq-intro">${inline(set.data)} ${set.dataUrl ? `<a href="${escapeHtml(set.dataUrl)}" target="_blank" rel="noopener">Original folder</a>` : ""}</p>
      ${OnlineRuntime.setUrl(set) ? `<p class="iq-intro"><a class="button-primary" href="${escapeHtml(OnlineRuntime.setUrl(set))}" target="_blank" rel="noopener">Open the problem set ↗</a></p>` : ""}
      <p class="iq-intro">${(set.downloads || []).map(link => {
        const online = OnlineRuntime.resourceUrl(link.url);
        return `<a href="${escapeHtml(online || link.url)}" target="_blank" rel="noopener">${escapeHtml(online ? link.title.replace(/\.ipynb$/, "") + " (online)" : link.title)}</a>`;
      }).join(" · ")}</p>
      <p class="iq-intro"><a href="/preparation.html#source-${encodeURIComponent(set.id)}">Rate these questions and get re-solve dates under Local exercises</a></p>`;

    const reference = document.createElement("details");
    reference.className = "lc-group iq-ref";
    reference.innerHTML =
      `<summary>Dataset and shared rules <span class="muted">read these before the questions</span></summary>` +
      set.reference
        .map((r) => `<h4 class="iq-ref-title">${escapeHtml(r.title)}</h4><div class="md">${renderMarkdown(r.body)}</div>`)
        .join("");
    section.appendChild(reference);

    for (const q of set.questions) section.appendChild(renderQuestion(set, q));
    holder.appendChild(section);
  }
}

function renderNotes() {
  const el = document.getElementById("notes");
  el.innerHTML = '<h3 class="section-heading">Notes: approaches and mistakes</h3>';
  const textarea = document.createElement("textarea");
  textarea.className = "notes";
  textarea.rows = 6;
  textarea.placeholder =
    "T3: running balance = SUM(signed_amount) OVER (PARTITION BY account_id ORDER BY posted_at, txn_id)\nMistake: forgot the canonical row (R4) before summing";
  textarea.value = progress.notes[NOTES_KEY] || "";
  textarea.addEventListener("input", () => {
    if (textarea.value) progress.notes[NOTES_KEY] = textarea.value;
    else delete progress.notes[NOTES_KEY];
    persistSoon();
  });
  el.appendChild(textarea);
}

function renderStatus() {
  document.getElementById("status").textContent = progressError;
}

function renderAccount(){LMSAuth.render(document.getElementById('account'));}

function refresh() {
  const scrollY = window.scrollY;
  renderSets();
  renderOverallProgress();
  renderStatus();
  renderNotes();
  window.scrollTo(0, scrollY);
}

async function main() {
  const account=await LMSAuth.init();if(!account)return;
  email=account.email;
  LOCAL_KEY=LMSAuth.key("interview-progress");
  renderAccount();
  try {
    const [data] = await Promise.all([fetch("/api/interview-questions").then((r) => r.json()), loadProgress()]);
    sets = data.sets || [];
    refresh();
  } catch {
    document.getElementById("status").textContent = "Could not load the interview questions.";
  }
}

main();
