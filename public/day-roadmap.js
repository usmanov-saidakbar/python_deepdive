// A day-by-day roadmap page: an overview, the days (Day 0 is the setup), each with a tickable task list,
// a notes box and a "Learn with ChatGPT" button, and the trackers. The same script runs five pages, set up
// by data attributes on #roadmap-view:
//  - databricks.html: data-source /api/databricks-roadmap (data/databricks-roadmap.json), saved under
//    /api/databricks-roadmap-progress; a second view on that page is the video lessons (app.js);
//  - apis.html: the Web APIs roadmap, /api/apis-roadmap (data/apis-roadmap.json) and /api/apis-roadmap-progress;
//  - aws.html: the AWS roadmap, /api/aws-roadmap (data/aws-roadmap.json) and /api/aws-roadmap-progress;
//  - production.html: the Production roadmap, /api/production-roadmap (data/production-roadmap.json) and
//    /api/production-roadmap-progress;
//  - data-warehouse.html: the Data Warehouse roadmap, /api/block-m-roadmap (data/block-m-roadmap.json) and
//    /api/block-m-roadmap-progress.
// All five JSON files are built from Markdown by scripts/build_databricks_roadmap.py. A day may hold quotes (a text
// copied word for word, shown as written) and LMS checklists (shown in red); see renderBlocks.
(function () {
  "use strict";

  const roadmapView = document.getElementById("roadmap-view");
  const config = {
    source: roadmapView.dataset.source || "/api/databricks-roadmap",
    progress: roadmapView.dataset.progress || "/api/databricks-roadmap-progress",
    store: roadmapView.dataset.store || "databricks-roadmap",
    tutor: roadmapView.dataset.tutor || "databricks",
  };

  // ---- Roadmap or video lessons (Databricks page only): decided now, before anything loads, so the page never flashes ----
  const lessonsView = document.getElementById("lessons-view");
  const switchEl = document.getElementById("view-switch");

  function currentView() {
    return location.hash === "#lessons" ? "lessons" : "roadmap";
  }

  function showView() {
    if (!switchEl || !lessonsView) return;
    const view = currentView();
    roadmapView.hidden = view !== "roadmap";
    lessonsView.hidden = view !== "lessons";
    switchEl.querySelectorAll("button").forEach((button) => {
      const on = button.dataset.view === view;
      button.classList.toggle("active", on);
      button.setAttribute("aria-pressed", String(on));
    });
  }

  switchEl?.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-view]");
    if (!button) return;
    history.replaceState(null, "", `#${button.dataset.view}`);
    showView();
  });
  window.addEventListener("hashchange", showView);
  showView();

  // ---- State ----
  // progress = { checked: { "<task id>": true }, notes: { "day-<n>": "..." } }, saved per account.
  let data = { days: [], trackers: [], overview: [], trackersIntro: [] };
  let progress = emptyProgress();
  let email = "";
  let activeTab = "overview";
  let persistChain = Promise.resolve();
  let noteTimer = null;
  let questions = null; // this roadmap's questions (RecallPlan.bank), built once when a day is first shown

  const el = (id) => document.getElementById(id);
  const progressUrl = () => `${config.progress}/${encodeURIComponent(email)}`;
  const localKey = () => LMSAuth.key(`${config.store}-progress`);
  const tabKey = () => LMSAuth.key(`${config.store}-tab`);

  function emptyProgress() {
    return { checked: {}, notes: {} };
  }

  function normalizeProgress(value) {
    return { ...emptyProgress(), ...(value && typeof value === "object" && !Array.isArray(value) ? value : {}) };
  }

  function readLocal() {
    try {
      return normalizeProgress(JSON.parse(localStorage.getItem(localKey())));
    } catch {
      return emptyProgress();
    }
  }

  async function loadProgress() {
    try {
      const response = await fetch(progressUrl());
      if (!response.ok) throw new Error(`status ${response.status}`);
      progress = normalizeProgress(await response.json());
      return "";
    } catch {
      progress = readLocal();
      return "Couldn't load your saved roadmap progress from the server, so this browser's copy is shown.";
    }
  }

  function persistProgress() {
    try {
      localStorage.setItem(localKey(), JSON.stringify(progress));
    } catch {
      // Storage can be unavailable (private mode); the server copy still saves.
    }
    persistChain = fetch(progressUrl(), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(progress),
    }).catch(() => {});
    return persistChain;
  }

  // Typing in a notes box must not send a request per keystroke.
  function persistSoon() {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      noteTimer = null;
      persistProgress();
    }, 600);
  }

  window.addEventListener("pagehide", () => {
    if (!noteTimer) return;
    clearTimeout(noteTimer);
    noteTimer = null;
    persistProgress();
  });

  // ---- Text ----
  function escapeHtml(text) {
    const holder = document.createElement("div");
    holder.textContent = text;
    return holder.innerHTML;
  }

  // The roadmap text marks `code`, **bold**, *italic*, [links](https://...), [view links](#lessons) and
  // [files of this site](/downloads/...). Escape first, then add
  // the tags, so nothing in the data can inject HTML. Code spans are held aside so their text stays literal.
  function inline(text) {
    const codes = [];
    const held = String(text).replace(/`([^`]+)`/g, (_, code) => {
      codes.push(code);
      return `\uE000${codes.length - 1}\uE001`;
    });
    return escapeHtml(held)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s"'<>]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\[([^\]]+)\]\((#[\w-]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\[([^\]]+)\]\((\/downloads\/[\w./-]+)\)/g, '<a href="$2" download>$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;]|$)/g, "$1<em>$2</em>")
      .replace(/\uE000(\d+)\uE001/g, (_, index) => `<code>${escapeHtml(codes[Number(index)])}</code>`);
  }

  // ---- Counting ----
  function taskIds(day) {
    return day.blocks.flatMap((block) =>
      block.t === "list" ? block.items.filter((item) => item.id).map((item) => item.id) : block.id ? [block.id] : []
    );
  }

  const isChecked = (id) => !!progress.checked[id];
  const countDone = (ids) => ids.filter(isChecked).length;
  const dayDone = (day) => taskIds(day).every(isChecked);
  // A day ("Day 3") has the tab id "day-3".
  const tabId = (entry) => `day-${entry.number}`;
  const entryByTab = (id) => data.days.find((entry) => tabId(entry) === id);

  function progressBar(done, total, unit) {
    const percent = total === 0 ? 0 : Math.round((done / total) * 100);
    const wrap = document.createElement("div");
    wrap.className = "progress";
    wrap.innerHTML = `
      <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
      <div class="progress-text">${percent}% complete — ${done} of ${total} ${unit} done</div>
    `;
    return wrap;
  }

  // ---- Rendering ----
  function taskItem(id, html) {
    const li = document.createElement("li");
    li.className = "item check-item" + (isChecked(id) ? " done" : "");
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = isChecked(id);
    box.addEventListener("change", () => {
      if (box.checked) progress.checked[id] = true;
      else delete progress.checked[id];
      persistProgress();
      refresh();
    });
    const body = document.createElement("span");
    body.className = "check-text";
    body.innerHTML = html;
    label.append(box, body);
    li.appendChild(label);
    return li;
  }

  // A label that starts a checklist copied from the LMS ("Checklist — ...", "Quick Summary Checklist ...",
  // "Study Note ...") turns its lists red, through the LMS's own section labels below it, until a label of the
  // plan itself (Learn, Build, Check yourself, Task) comes.
  const CHECKLIST_START = /^Checklist\b|\bChecklist \(from the LMS|^Study Note\b/;
  const CHECKLIST_END = /^(Learn|Build|Check yourself|Task)\b/;

  // Lists and paragraphs of one section. Items with an id are tasks with a checkbox.
  function renderBlocks(blocks, parent) {
    let checklist = false;
    blocks.forEach((block) => {
      if (block.t === "image") {
        const fig = figure(block);
        if (fig) parent.appendChild(fig);
      } else if (block.t === "label") {
        if (CHECKLIST_START.test(block.text)) checklist = true;
        else if (CHECKLIST_END.test(block.text)) checklist = false;
        const heading = document.createElement("h4");
        heading.className = "block-heading";
        heading.textContent = block.text;
        parent.appendChild(heading);
      } else if (block.t === "quote") {
        // A text copied word for word (a graded task): each line as written, never a task.
        const quote = document.createElement("blockquote");
        quote.className = "rm-quote";
        quote.innerHTML = block.lines.map((line) => `<p>${inline(line)}</p>`).join("");
        parent.appendChild(quote);
      } else if (block.t === "p" && block.id) {
        const ul = document.createElement("ul");
        ul.className = "list";
        ul.appendChild(taskItem(block.id, inline(block.text)));
        parent.appendChild(ul);
      } else if (block.t === "p") {
        const p = document.createElement("p");
        p.className = "rm-text";
        p.innerHTML = inline(block.text);
        parent.appendChild(p);
      } else if (block.t === "list" && block.items.some((item) => item.id)) {
        const ul = document.createElement("ul");
        ul.className = checklist ? "list rm-checklist" : "list";
        block.items.forEach((item) => {
          const li = taskItem(item.id, inline(item.text));
          if (item.must) li.appendChild(mustCover(item));
          ul.appendChild(li);
        });
        parent.appendChild(ul);
      } else if (block.t === "list") {
        const list = document.createElement(block.ordered ? "ol" : "ul");
        list.className = "rm-list";
        list.innerHTML = block.items.map((item) => `<li>${inline(item.text)}</li>`).join("");
        parent.appendChild(list);
      }
    });
  }

  // The points a Learn topic must cover, closed until asked for: the learner compares them with what ChatGPT taught.
  // The same list is in the day's prompt (AiTutor). "Docs: ..." is a question to look up on the official page.
  const mustOpen = {};
  function mustCover(item) {
    const list = document.createElement("details");
    list.className = "rm-must";
    list.open = !!mustOpen[item.id];
    const point = (text) => (text.startsWith("Docs: ") ? `<strong>Find in the docs:</strong> ${inline(text.slice(6))}` : inline(text));
    list.innerHTML = `<summary>Must cover: ${item.must.length} points</summary><ul>${item.must.map((text) => `<li>${point(text)}</li>`).join("")}</ul>`;
    list.addEventListener("toggle", () => {
      mustOpen[item.id] = list.open;
    });
    return list;
  }

  // Notes are saved under the day's stable key ("d3" -> "day-3"), not its number on the page, so they stay
  // with their day if days are added in front (see the key comments in scripts/build_databricks_roadmap.py).
  const notesKey = (day) => `day-${day.key.slice(1)}`;

  // A screenshot with numbered pins. A pin's tip sits at its x and y (percent of the picture), so the pins
  // stay on the right spot at any width. The numbered legend below says what each pin marks.
  function figure(block) {
    if (!/^\/roadmap-images\/[\w.-]+$/.test(block.src || "")) return null;
    const fig = document.createElement("figure");
    fig.className = "rm-figure";
    const shot = document.createElement("div");
    shot.className = "rm-shot";
    const img = document.createElement("img");
    img.src = block.src;
    img.alt = block.alt || "";
    img.loading = "lazy";
    shot.appendChild(img);
    (block.pins || []).forEach((pin) => {
      const mark = document.createElement("span");
      mark.className = "rm-pin";
      mark.setAttribute("aria-hidden", "true");
      mark.style.left = `${Number(pin.x)}%`;
      mark.style.top = `${Number(pin.y)}%`;
      mark.textContent = String(pin.n);
      shot.appendChild(mark);
    });
    fig.appendChild(shot);
    if ((block.pins || []).length) {
      const legend = document.createElement("ol");
      legend.className = "rm-pins";
      legend.innerHTML = block.pins
        .map((pin) => `<li><span class="rm-pin-num">${Number(pin.n)}</span><span>${inline(pin.text)}</span></li>`)
        .join("");
      fig.appendChild(legend);
    }
    return fig;
  }

  // "Learn with ChatGPT": opens ChatGPT with the day's plan already in the message box and the chat set up as the
  // day's instructor (prompt: AiTutor.roadmapPrompt): the theory in depth with the LMS questions answered, then the
  // Build steps. The prompt is copied too, in case ChatGPT ignores the pre-fill.
  const SPARK_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/><circle cx="12" cy="12" r="3"/></svg>';

  function chatGptButton(entry) {
    if (typeof AiTutor === "undefined") return null;
    // It opens with questions from earlier days whose lines are ticked (RecallPlan): none are ticked, none are asked.
    questions = questions || RecallPlan.bank({ [config.tutor]: data });
    const warmup = RecallPlan.warmup(questions, { [config.tutor]: progress.checked }, config.tutor, entry.number);
    const link = AiTutor.roadmapLink(entry, config.tutor, warmup);
    const box = document.createElement("div");
    box.className = "ai-actions";
    const a = document.createElement("a");
    a.className = "ai-btn ai-chatgpt";
    a.href = link.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.setAttribute("aria-label", `Learn with ChatGPT: ${entry.label}`);
    a.title = `Opens ChatGPT to teach ${entry.label} in depth: the theory, then the hands-on part`;
    a.innerHTML = `${SPARK_ICON}<span>Learn with ChatGPT</span>`;
    const note = document.createElement("span");
    note.className = "ai-note";
    note.setAttribute("role", "status");
    a.addEventListener("click", () => {
      navigator.clipboard?.writeText(link.prompt).then(
        () => { note.textContent = "Prompt copied too: paste it if the box is empty."; },
        () => {}
      );
    });
    box.append(a, note);
    return box;
  }

  function notesBox(key, heading, placeholder) {
    const box = document.createElement("div");
    box.className = "section notes-box";
    box.innerHTML = `<h3 class="section-heading">${escapeHtml(heading)}</h3>`;
    const textarea = document.createElement("textarea");
    textarea.className = "notes";
    textarea.rows = 6;
    textarea.placeholder = placeholder;
    textarea.value = progress.notes[key] || "";
    textarea.addEventListener("input", () => {
      if (textarea.value) progress.notes[key] = textarea.value;
      else delete progress.notes[key];
      persistSoon();
    });
    box.appendChild(textarea);
    return box;
  }

  function nextButton(label, tab) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "next-btn";
    button.textContent = label;
    button.addEventListener("click", () => {
      selectTab(tab);
      el("roadmap-tabs").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return button;
  }

  function renderOverview(container) {
    const section = document.createElement("section");
    section.className = "part";
    section.innerHTML = `<h2 class="part-heading">${escapeHtml(data.title || "Roadmap")}</h2>`;
    data.overview.forEach((part) => {
      const group = document.createElement("div");
      group.className = "section";
      if (part.heading) group.innerHTML = `<h3 class="section-heading">${escapeHtml(part.heading)}</h3>`;
      renderBlocks(part.blocks, group);
      section.appendChild(group);
    });
    const open = data.days.find((day) => !dayDone(day));
    if (open) section.appendChild(nextButton(`${countDone(allTaskIds()) ? "Continue" : "Start"}: ${open.label} →`, tabId(open)));
    container.appendChild(section);
  }

  // How much AI may help on this day (AiMode), with how to start and what to do when stuck. A list stays open or
  // closed as it was left, also when a tick draws the day again.
  function help(id, title, steps) {
    return `<details data-help="${id}"${helpOpen[id] ? " open" : ""}><summary>${escapeHtml(title)}</summary><ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol></details>`;
  }
  const helpOpen = {};
  function aiMode(day) {
    const mode = AiMode.of(day);
    if (!mode) return null;
    const box = document.createElement("div");
    box.className = `ai-mode ai-mode-${mode.id}`;
    box.innerHTML = `<p><strong>${escapeHtml(mode.name)}.</strong> ${escapeHtml(mode.text)}</p>
      ${help("start", "Don't know where to start?", AiMode.START)}${help("stuck", "Stuck? Do this before you open AI", AiMode.STUCK)}`;
    box.querySelectorAll("details").forEach((list) =>
      list.addEventListener("toggle", () => {
        helpOpen[list.dataset.help] = list.open;
      })
    );
    return box;
  }

  function renderDay(container, day) {
    const ids = taskIds(day);
    const section = document.createElement("section");
    section.className = "part";
    section.innerHTML = `
      <h2 class="part-heading">${escapeHtml(day.label)}: ${escapeHtml(day.title)}</h2>
      ${day.week ? `<div class="day-meta">${escapeHtml(day.week)}</div>` : ""}
    `;
    section.appendChild(progressBar(countDone(ids), ids.length, "tasks"));
    const mode = aiMode(day);
    if (mode) section.appendChild(mode);
    const body = document.createElement("div");
    body.className = "section";
    renderBlocks(day.blocks, body);
    section.appendChild(body);
    section.appendChild(
      notesBox(
        notesKey(day),
        "Write — 10 minutes",
        "What you understood, what confused you, and one question you still have."
      )
    );
    const chat = chatGptButton(day);
    if (chat) section.appendChild(chat);
    const next = data.days[data.days.indexOf(day) + 1];
    section.appendChild(next ? nextButton(`Next: ${next.label} →`, tabId(next)) : nextButton("Trackers →", "trackers"));
    container.appendChild(section);
  }

  function renderTrackers(container) {
    const section = document.createElement("section");
    section.className = "part";
    section.innerHTML = `<h2 class="part-heading">Progress trackers</h2>`;
    data.trackersIntro.forEach((text) => {
      const p = document.createElement("p");
      p.className = "rm-text";
      p.innerHTML = inline(text);
      section.appendChild(p);
    });
    data.trackers.forEach((tracker) => {
      const ids = tracker.items.map((item) => item.id);
      const group = document.createElement("div");
      group.className = "section";
      group.innerHTML = `<h3 class="section-heading">${escapeHtml(tracker.title)} <span class="muted">${countDone(ids)}/${ids.length}</span></h3>`;
      const ul = document.createElement("ul");
      ul.className = "list";
      tracker.items.forEach((item) => {
        const li = taskItem(item.id, inline(item.text));
        const dayNumber = item.when && Number((item.when.match(/\d+/) || [])[0]);
        if (item.when && entryByTab(`day-${dayNumber}`)) {
          const go = document.createElement("button");
          go.type = "button";
          go.className = "link-btn";
          go.textContent = item.when;
          go.addEventListener("click", () => selectTab(`day-${dayNumber}`));
          li.appendChild(go);
        } else if (item.when) {
          li.append(" ", Object.assign(document.createElement("span"), { className: "muted", textContent: item.when }));
        }
        ul.appendChild(li);
      });
      group.appendChild(ul);
      section.appendChild(group);
    });
    container.appendChild(section);
  }

  function allTaskIds() {
    return data.days.flatMap(taskIds);
  }

  function renderOverall() {
    const holder = el("roadmap-overall");
    holder.innerHTML = "";
    const ids = allTaskIds();
    if (ids.length === 0) return;
    holder.appendChild(progressBar(countDone(ids), ids.length, "tasks"));
    const study = data.days.filter((entry) => entry.number >= 1);
    const text = document.createElement("div");
    text.className = "progress-text";
    text.textContent = `${study.filter(dayDone).length} of ${study.length} days complete`;
    holder.appendChild(text);
  }

  function renderTabs() {
    const tabs = el("roadmap-tabs");
    tabs.innerHTML = "";
    const add = (id, label, className, title) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `tab${id === activeTab ? " active" : ""}${className ? ` ${className}` : ""}`;
      button.textContent = label;
      if (title) button.title = title;
      button.addEventListener("click", () => selectTab(id));
      tabs.appendChild(button);
    };
    add("overview", "Overview");
    data.days.forEach((day) => {
      const ids = taskIds(day);
      const done = dayDone(day);
      add(tabId(day), `${done ? "✓ " : ""}${day.label}`, done ? "complete" : "", `${day.title} — ${countDone(ids)}/${ids.length}`);
    });
    const trackerIds = data.trackers.flatMap((tracker) => tracker.items.map((item) => item.id));
    add("trackers", "Trackers", countDone(trackerIds) === trackerIds.length ? "complete" : "", `${countDone(trackerIds)}/${trackerIds.length}`);
  }

  function renderBody() {
    const container = el("roadmap-day");
    container.innerHTML = "";
    const day = entryByTab(activeTab);
    if (activeTab === "trackers") renderTrackers(container);
    else if (day) renderDay(container, day);
    else renderOverview(container);
  }

  function refresh() {
    const scrollY = window.scrollY;
    renderTabs();
    renderBody();
    renderOverall();
    window.scrollTo(0, scrollY);
  }

  function validTab(id) {
    return id === "overview" || id === "trackers" || !!entryByTab(id);
  }

  function selectTab(id) {
    activeTab = validTab(id) ? id : "overview";
    try {
      localStorage.setItem(tabKey(), activeTab);
    } catch {}
    refresh();
  }

  async function main() {
    const status = el("roadmap-status");
    const account = await LMSAuth.init();
    if (!account) return;
    email = account.email;
    try {
      const [roadmap, problem] = await Promise.all([
        fetch(config.source).then((response) => response.json()),
        loadProgress(),
      ]);
      data = { ...data, ...roadmap };
      if (!data.days.length) throw new Error("empty");
      if (problem) status.textContent = problem;
      let saved = "overview";
      try {
        saved = localStorage.getItem(tabKey()) || "overview";
      } catch {}
      // Today links to a day as databricks.html#day-3 or apis.html#day-3.
      const linked = (/^#(day-\d+)$/.exec(location.hash) || [])[1];
      activeTab = validTab(linked) ? linked : validTab(saved) ? saved : "overview";
      refresh();
    } catch {
      status.textContent = "Could not load the roadmap.";
    }
  }

  // A link such as apis.html#day-3 opens that day, also when only the hash changes on an open page.
  window.addEventListener("hashchange", () => {
    const linked = (/^#(day-\d+)$/.exec(location.hash) || [])[1];
    if (linked && linked !== activeTab && validTab(linked)) selectTab(linked);
  });

  main();
})();
