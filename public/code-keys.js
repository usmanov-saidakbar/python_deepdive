// Code editing for PostgreSQL and Python textareas, made for phones as much as for keyboards.
// - Every editor: Tab / Shift+Tab indent and outdent (whole lines when several are selected),
//   Enter keeps the indentation (Python adds a level after ":"), Ctrl/⌘+Enter runs.
// - On touch screens a bar of coding keys sits right above the on-screen keyboard: word
//   suggestions (keywords, functions, your own names, table and column names), cursor and
//   indent keys, undo/redo, comment, Run, and the symbols each language needs.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CodeKeys = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CARET = '‸'; // where the cursor goes inside an inserted snippet

  const words = text => text.trim().split(/\s+/);
  const LANGUAGES = {
    sql: {
      indent: '  ', comment: '--',
      keywords: words(`SELECT FROM WHERE AND OR NOT AS ON JOIN LEFT RIGHT FULL INNER OUTER CROSS LATERAL GROUP BY ORDER
        HAVING LIMIT OFFSET DISTINCT WITH RECURSIVE CASE WHEN THEN ELSE END IS NULL IN EXISTS BETWEEN LIKE ILIKE
        UNION ALL INTERSECT EXCEPT OVER PARTITION ROWS RANGE PRECEDING FOLLOWING UNBOUNDED CURRENT ROW ASC DESC
        NULLS FIRST LAST FILTER WINDOW USING INSERT INTO VALUES UPDATE SET DELETE RETURNING CONFLICT DO NOTHING
        CREATE TEMP TABLE VIEW INDEX DROP ALTER ADD COLUMN PRIMARY KEY FOREIGN REFERENCES UNIQUE CHECK DEFAULT
        TRUE FALSE INTERVAL DATE TIME TIMESTAMP TIMESTAMPTZ INTEGER INT BIGINT SMALLINT NUMERIC DECIMAL REAL TEXT
        VARCHAR BOOLEAN JSONB EXPLAIN ANALYZE BUFFERS BEGIN COMMIT ROLLBACK IF`),
      functions: words(`COUNT SUM AVG MIN MAX COALESCE NULLIF ROUND FLOOR CEIL ABS CAST ROW_NUMBER RANK DENSE_RANK
        PERCENT_RANK NTILE LAG LEAD FIRST_VALUE LAST_VALUE STRING_AGG ARRAY_AGG BOOL_AND BOOL_OR DATE_TRUNC
        DATE_PART EXTRACT AGE TO_CHAR TO_DATE NOW CURRENT_DATE LENGTH LOWER UPPER TRIM SUBSTRING SPLIT_PART
        REPLACE CONCAT POSITION LEFT RIGHT GREATEST LEAST GENERATE_SERIES PERCENTILE_CONT JSONB_BUILD_OBJECT
        JSONB_AGG JSONB_ARRAY_ELEMENTS`),
      snippets: ['SELECT ', 'FROM ', 'WHERE ', 'JOIN ‸ ON ', 'LEFT JOIN ‸ ON ', 'GROUP BY ', 'ORDER BY ', 'HAVING ',
        'AS ', 'AND ', 'OR ', 'COUNT(*)', 'SUM(‸)', 'CASE WHEN ‸ THEN  ELSE  END', 'OVER (PARTITION BY ‸ ORDER BY )',
        'ROW_NUMBER() OVER (‸)', 'WITH ‸ AS (\n  \n)', 'IS NULL', 'IS NOT NULL', 'IN (‸)', 'DISTINCT ', 'LIMIT ',
        'COALESCE(‸, )', "DATE_TRUNC('month', ‸)", 'DESC', 'UNION ALL\n', 'NOT EXISTS (‸)', 'BETWEEN ‸ AND '],
      symbols: ['(', ')', ',', '.', ';', '*', '=', "'", '<>', '<', '>', '<=', '>=', '::', '||', '+', '-', '/', '%', '_', '"'],
    },
    python: {
      indent: '    ', comment: '#',
      keywords: words(`def return if elif else for in while break continue pass import from as with try except finally
        raise class lambda yield global nonlocal assert del and or not is None True False async await match case self`),
      functions: words(`print len range enumerate zip sorted reversed sum min max abs round int float str bool list dict
        set tuple frozenset isinstance type input open map filter any all iter next divmod hash repr format getattr
        hasattr setattr super`),
      methods: words(`append extend insert pop remove index count sort copy clear items keys values get setdefault update
        add discard split rsplit join strip lstrip rstrip lower upper title replace startswith endswith find format
        isdigit isalpha encode decode most_common read readline readlines write close head tail groupby agg merge
        apply sort_values reset_index value_counts fillna dropna astype rename drop isin unique nunique to_dict
        DataFrame Series read_csv to_datetime`),
      callableMethods: true,
      snippets: ['print(‸)', 'def ', 'return ', 'if ', 'elif ', 'else:', 'for ‸ in ', 'while ', 'in ', 'range(‸)',
        'len(‸)', 'import ', 'from ', 'True', 'False', 'None', 'and ', 'or ', 'not ', 'self', 'lambda ‸: ', 'try:',
        'except ‸ as e:', 'with ', 'class ', 'f"‸"', 'enumerate(‸)', 'zip(‸)', 'sorted(‸)', 'dict(‸)', 'list(‸)',
        'set(‸)', 'isinstance(‸)', 'yield ', 'import pandas as pd\n'],
      symbols: [':', '(', ')', '[', ']', '{', '}', "'", '"', '=', '==', '!=', '<', '>', '+', '-', '*', '/', '//', '%', '#', '_', ',', '.', '->', '**', '@', '\\'],
    },
  };
  const lang = language => LANGUAGES[language === 'sql' ? 'sql' : 'python'];

  // ------------------------------------------------------------ text helpers (no DOM)

  function lineStart(text, pos) { return text.lastIndexOf('\n', pos - 1) + 1; }
  function lineEnd(text, pos) { const end = text.indexOf('\n', pos); return end < 0 ? text.length : end; }
  function indentOf(line) { return line.match(/^[ \t]*/)[0]; }

  // The lines touched by a selection, as [from, to) offsets of whole lines.
  function lineBlock(text, start, end) {
    const from = lineStart(text, start);
    const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
    return [from, lineEnd(text, last)];
  }

  // Indent (dir 1) or outdent (dir -1) every line of the selection. Returns the replacement for
  // the block plus the new selection, or null when nothing changes.
  function shiftLines(text, start, end, language, dir) {
    const unit = lang(language).indent;
    const [from, to] = lineBlock(text, start, end);
    const lines = text.slice(from, to).split('\n');
    let firstDelta = 0, total = 0;
    const changed = lines.map((line, i) => {
      let delta;
      if (dir > 0) { delta = unit.length; line = unit + line; }
      else { const n = Math.min(unit.length, indentOf(line).length); delta = -n; line = line.slice(n); }
      if (i === 0) firstDelta = delta;
      total += delta;
      return line;
    });
    if (!total) return null;
    const replacement = changed.join('\n');
    const newStart = Math.max(from, start + firstDelta);
    return { from, to, text: replacement, start: newStart, end: start === end ? newStart : Math.max(newStart, end + total) };
  }

  // Comment or uncomment every line of the selection (-- for SQL, # for Python).
  function toggleComment(text, start, end, language) {
    const token = lang(language).comment;
    const [from, to] = lineBlock(text, start, end);
    const lines = text.slice(from, to).split('\n');
    const filled = lines.filter(l => l.trim());
    const commented = filled.length && filled.every(l => l.trimStart().startsWith(token));
    const column = Math.min(...filled.map(l => indentOf(l).length), Infinity);
    let firstDelta = 0, total = 0;
    const changed = lines.map((line, i) => {
      let delta = 0;
      if (!line.trim()) return line;
      if (commented) {
        const at = line.indexOf(token);
        const len = token.length + (line[at + token.length] === ' ' ? 1 : 0);
        line = line.slice(0, at) + line.slice(at + len); delta = -len;
      } else {
        const at = column === Infinity ? 0 : column;
        line = line.slice(0, at) + token + ' ' + line.slice(at); delta = token.length + 1;
      }
      if (i === 0) firstDelta = delta;
      total += delta;
      return line;
    });
    const replacement = changed.join('\n');
    const newStart = Math.max(from, start + firstDelta);
    return { from, to, text: replacement, start: newStart, end: start === end ? newStart : Math.max(newStart, end + total) };
  }

  // What Enter inserts: a newline with the current indentation, one level more after a Python
  // block opener or an open bracket, one less after return/pass/break/continue/raise.
  // Between a bracket pair the closing bracket moves to its own line. ‸ marks the cursor.
  function lineBreak(text, pos, language) {
    const unit = lang(language).indent;
    const start = lineStart(text, pos);
    const before = text.slice(start, pos);
    const indent = indentOf(before);
    const code = before.replace(language === 'sql' ? /--.*$/ : /#.*$/, '').trimEnd();
    const open = /[([{]$/.test(code);
    const close = { '(': ')', '[': ']', '{': '}' }[code.slice(-1)];
    if (open && text[pos] === close) return '\n' + indent + unit + CARET + '\n' + indent;
    if (open || (language !== 'sql' && code.endsWith(':'))) return '\n' + indent + unit;
    if (language !== 'sql' && /^\s*(return|pass|break|continue|raise)\b/.test(code)) return '\n' + indent.slice(0, Math.max(0, indent.length - unit.length));
    return '\n' + indent;
  }

  // Cursor one line up or down, keeping the column when the line is long enough.
  function verticalMove(text, pos, dir) {
    const start = lineStart(text, pos), column = pos - start;
    if (dir < 0) {
      if (!start) return 0;
      const prev = lineStart(text, start - 1);
      return Math.min(prev + column, start - 1);
    }
    const end = lineEnd(text, pos);
    if (end >= text.length) return text.length;
    return Math.min(end + 1 + column, lineEnd(text, end + 1));
  }

  // SQL keywords follow the case the text already uses (select … vs SELECT …).
  function keywordCase(text) {
    const lower = (text.match(/\b(select|from|where|join|group|order)\b/g) || []).length;
    const upper = (text.match(/\b(SELECT|FROM|WHERE|JOIN|GROUP|ORDER)\b/g) || []).length;
    return lower > upper ? 'lower' : 'upper';
  }
  function cased(word, prefix, text) {
    if (prefix) return /[a-z]/.test(prefix) ? word.toLowerCase() : word.toUpperCase();
    return keywordCase(text) === 'lower' ? word.toLowerCase() : word;
  }

  function prefixAt(text, pos) { const m = text.slice(0, pos).match(/[A-Za-z_][A-Za-z0-9_]*$/); return m ? m[0] : ''; }
  function identifiers(text) {
    const counts = new Map();
    for (const m of text.matchAll(/[A-Za-z_][A-Za-z0-9_]{2,}/g)) counts.set(m[0], (counts.get(m[0]) || 0) + 1);
    return counts;
  }

  // Suggestions at the cursor: [{label, insert, replace}], where replace is how many characters
  // before the cursor the insert replaces. No prefix: the language's snippets (or methods after ".").
  function suggestions(text, pos, language, extra = [], limit = 14) {
    const L = lang(language), sql = language === 'sql';
    const prefix = prefixAt(text, pos);
    const afterDot = text[pos - prefix.length - 1] === '.';
    const call = name => name + '(' + CARET + ')';
    if (!prefix) {
      if (afterDot) return sql ? extra.slice(0, limit).map(w => ({ label: w, insert: w, replace: 0 }))
        : L.methods.slice(0, limit).map(m => ({ label: m + '()', insert: call(m), replace: 0 }));
      return L.snippets.map(s => {
        const insert = sql ? cased(s, '', text) : s;
        return { label: insert.replace(CARET, '…').replace(/\s*\n\s*/g, ' ').trim(), insert, replace: 0 };
      });
    }
    const p = prefix.toLowerCase();
    const seen = new Set([prefix]);
    const found = [];
    const add = (word, insert, label, rank) => {
      if (seen.has(word) || !word.toLowerCase().startsWith(p)) return;
      seen.add(word);
      found.push({ label: label || word, insert: insert || word, replace: prefix.length, rank, word, order: found.length });
    };
    const doc = identifiers(text.slice(0, pos - prefix.length) + ' ' + text.slice(pos));
    const own = [...doc].sort((a, b) => b[1] - a[1]).map(([w]) => w);
    if (afterDot && !sql) for (const m of L.methods) add(m, call(m), m + '()', 0);
    for (const w of own) add(w, null, null, 1);
    for (const w of extra) add(w, null, null, 1);
    for (const f of L.functions) { const w = sql ? cased(f, prefix, text) : f; add(w, call(w), w + '()', 2); }
    for (const k of L.keywords) { const w = sql ? cased(k, prefix, text) : k; add(w, null, null, 2); }
    // Exact-case prefix matches first, then the source (methods, your names, language), then shorter
    // words; methods keep their list order, which puts the common ones first.
    found.sort((a, b) => (b.word.startsWith(prefix) - a.word.startsWith(prefix)) || a.rank - b.rank
      || (a.rank ? a.word.length - b.word.length : 0) || a.order - b.order);
    return found.slice(0, limit).map(({ label, insert, replace }) => ({ label, insert, replace }));
  }

  // ------------------------------------------------------------ DOM

  const hasDom = typeof document !== 'undefined';
  const editors = new WeakMap();
  let bar = null, active = null, frame = 0;

  // Typing through execCommand keeps the browser's own undo history; setRangeText is the fallback.
  function insert(area, text, replace = 0) {
    const caret = text.indexOf(CARET), clean = text.replace(CARET, '');
    if (document.activeElement !== area) area.focus({ preventScroll: true });
    if (replace) area.setSelectionRange(area.selectionStart - replace, area.selectionStart);
    const start = area.selectionStart;
    let done = false;
    try { done = document.execCommand('insertText', false, clean); } catch { done = false; }
    if (!done) {
      area.setRangeText(clean, area.selectionStart, area.selectionEnd, 'end');
      area.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (caret >= 0) area.setSelectionRange(start + caret, start + caret);
  }
  function replaceBlock(area, change) {
    if (!change) return;
    area.setSelectionRange(change.from, change.to);
    insert(area, change.text);
    area.setSelectionRange(change.start, change.end);
  }
  function command(area, name) {
    if (name === 'indent' || name === 'outdent') {
      const { selectionStart: s, selectionEnd: e } = area;
      if (name === 'indent' && s === e) return insert(area, lang(editors.get(area).language).indent);
      return replaceBlock(area, shiftLines(area.value, s, e, editors.get(area).language, name === 'indent' ? 1 : -1));
    }
    if (name === 'comment') return replaceBlock(area, toggleComment(area.value, area.selectionStart, area.selectionEnd, editors.get(area).language));
    if (name === 'left' || name === 'right') {
      const { selectionStart: s, selectionEnd: e } = area;
      const to = s !== e ? (name === 'left' ? s : e) : Math.max(0, Math.min(area.value.length, s + (name === 'left' ? -1 : 1)));
      return area.setSelectionRange(to, to);
    }
    if (name === 'up' || name === 'down') { const to = verticalMove(area.value, area.selectionStart, name === 'up' ? -1 : 1); return area.setSelectionRange(to, to); }
    if (name === 'undo' || name === 'redo') { area.focus({ preventScroll: true }); try { document.execCommand(name); } catch { /* not supported: ignore */ } return; }
    if (name === 'hide') return area.blur();
    if (name === 'run') { const run = editors.get(area).onRun; area.blur(); return run && run(); }
  }

  function enabled() {
    try { const choice = localStorage.getItem('code-keys'); if (choice) return choice === 'on'; } catch { /* storage blocked */ }
    return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  }

  const CONTROLS = [['indent', '⇥', 'Indent'], ['outdent', '⇤', 'Outdent'], ['left', '←', 'Cursor left'], ['up', '↑', 'Cursor up'],
    ['down', '↓', 'Cursor down'], ['right', '→', 'Cursor right'], ['undo', '↶', 'Undo'], ['redo', '↷', 'Redo'],
    ['comment', '//', 'Comment or uncomment lines'], ['hide', '⌄', 'Hide the keyboard'], ['run', '▶', 'Run']];

  function key(label, title, data) {
    const b = document.createElement('button');
    b.type = 'button'; b.tabIndex = -1; b.className = 'ck-key'; b.textContent = label;
    if (title) { b.title = title; b.setAttribute('aria-label', title); }
    Object.assign(b.dataset, data);
    return b;
  }

  function buildBar() {
    bar = document.createElement('div');
    bar.className = 'ck-bar'; bar.hidden = true;
    bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Coding keys');
    bar.innerHTML = '<div class="ck-row ck-suggest" aria-label="Suggestions and snippets"></div><div class="ck-row ck-controls"></div><div class="ck-row ck-symbols" aria-label="Symbols"></div>';
    const controls = bar.querySelector('.ck-controls');
    for (const [cmd, label, title] of CONTROLS) controls.appendChild(key(label, title, { cmd }));
    // Keep the editor focused (and the phone keyboard open) while a key is pressed.
    const keepFocus = event => event.preventDefault();
    bar.addEventListener('pointerdown', keepFocus);
    bar.addEventListener('mousedown', keepFocus);
    bar.addEventListener('click', event => {
      const button = event.target.closest('.ck-key');
      if (!button || !active) return;
      const area = active;
      if (button.dataset.cmd) command(area, button.dataset.cmd);
      else insert(area, button.dataset.insert, Number(button.dataset.replace || 0));
      if (button.dataset.cmd !== 'hide' && button.dataset.cmd !== 'run') { update(); keepCaretVisible(area); }
    });
    return bar;
  }

  function fillSymbols(language) {
    const row = bar.querySelector('.ck-symbols');
    if (row.dataset.language === language) return;
    row.dataset.language = language; row.innerHTML = '';
    for (const s of lang(language).symbols) row.appendChild(key(s, null, { insert: s }));
    bar.querySelector('[data-cmd="comment"]').textContent = lang(language).comment;
  }

  function update() {
    if (!active || !bar || bar.hidden) return;
    const info = editors.get(active);
    const row = bar.querySelector('.ck-suggest');
    const list = suggestions(active.value, active.selectionStart, info.language, info.words || []);
    const signature = list.map(s => s.label + '\u0002' + s.replace).join('\u0001'); // same words, longer prefix: rebuild
    if (row.dataset.signature === signature) return;
    row.dataset.signature = signature; row.innerHTML = ''; row.scrollLeft = 0;
    for (const s of list) row.appendChild(key(s.label, null, { insert: s.insert, replace: String(s.replace) }));
    bar.querySelector('[data-cmd="run"]').hidden = !info.onRun;
  }

  // Place the bar on top of the phone keyboard: the visual viewport is the part not covered by it.
  function place() {
    if (!bar || bar.hidden) return;
    const vv = window.visualViewport;
    const height = bar.offsetHeight;
    const top = vv ? vv.offsetTop + vv.height - height : window.innerHeight - height;
    bar.style.width = (vv ? vv.width : window.innerWidth) + 'px';
    bar.style.transform = `translate(${vv ? vv.offsetLeft : 0}px, ${Math.max(0, top)}px)`;
    document.body.style.paddingBottom = height + 'px';
  }

  function caretOffset(area) {
    const style = getComputedStyle(area);
    const mirror = document.createElement('div');
    for (const p of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
      'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'tabSize', 'whiteSpace', 'wordBreak', 'overflowWrap']) mirror.style[p] = style[p];
    Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', top: '0', left: '-10000px', height: 'auto', borderStyle: 'solid' });
    if (style.whiteSpace === 'normal' || style.whiteSpace === 'pre-wrap') mirror.style.whiteSpace = 'pre-wrap';
    mirror.textContent = area.value.slice(0, area.selectionEnd);
    const marker = document.createElement('span'); marker.textContent = '​';
    mirror.appendChild(marker);
    document.body.appendChild(mirror);
    const top = marker.offsetTop - area.scrollTop;
    mirror.remove();
    return { top, height: parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 };
  }
  function scroller(node) {
    for (let n = node.parentElement; n && n !== document.body; n = n.parentElement) {
      const overflow = getComputedStyle(n).overflowY;
      if ((overflow === 'auto' || overflow === 'scroll') && n.scrollHeight > n.clientHeight) return n;
    }
    return null;
  }
  // Browsers scroll the cursor into the visible area, but not out from under the bar.
  function keepCaretVisible(area) {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!bar || bar.hidden || document.activeElement !== area) return;
      const vv = window.visualViewport;
      const viewTop = (vv ? vv.offsetTop : 0) + 8;
      const viewBottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - bar.offsetHeight - 8;
      const caret = caretOffset(area);
      const y = area.getBoundingClientRect().top + caret.top;
      const delta = y + caret.height > viewBottom ? y + caret.height - viewBottom : y < viewTop ? y - viewTop : 0;
      if (!delta) return;
      const box = scroller(area);
      if (box) box.scrollTop += delta; else window.scrollBy(0, delta);
    });
  }

  function show(area) {
    if (!enabled()) return;
    if (!bar) buildBar();
    const host = area.closest('dialog') || document.body; // a modal dialog covers anything outside it
    if (bar.parentElement !== host) host.appendChild(bar);
    active = area;
    fillSymbols(editors.get(area).language);
    bar.hidden = false;
    document.documentElement.classList.add('ck-open');
    update(); place(); keepCaretVisible(area);
    // Fresh names on every focus: tables you just created, names from other notebook cells.
    const info = editors.get(area);
    if (typeof info.wordSource === 'function') {
      Promise.resolve().then(info.wordSource).then(list => { info.words = [...new Set(list || [])]; if (active === area) update(); }).catch(() => { /* keep the last list */ });
    }
  }
  function hide() {
    active = null;
    if (!bar) return;
    bar.hidden = true;
    document.body.style.paddingBottom = '';
    document.documentElement.classList.remove('ck-open');
  }

  if (hasDom) {
    document.addEventListener('selectionchange', () => { if (active && document.activeElement === active) { update(); keepCaretVisible(active); } });
    if (typeof window !== 'undefined' && window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => { place(); if (active) keepCaretVisible(active); });
      window.visualViewport.addEventListener('scroll', place);
    }
  }

  // Turn a textarea into a code editor. options: {language: 'sql'|'python', onRun, words}
  // where words is a list or a function returning (a promise of) extra names to suggest.
  function enhance(area, options = {}) {
    const list = Array.isArray(options.words);
    const info = { language: options.language === 'sql' ? 'sql' : 'python', onRun: options.onRun, wordSource: list ? null : options.words, words: list ? options.words : [] };
    editors.set(area, info);
    for (const [name, value] of [['spellcheck', 'false'], ['autocapitalize', 'off'], ['autocomplete', 'off'], ['autocorrect', 'off'], ['data-gramm', 'false'], ['enterkeyhint', 'enter']]) area.setAttribute(name, value);
    area.classList.add('ck-editor');
    let escaped = false;
    area.addEventListener('keydown', event => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); info.onRun && info.onRun(); return; }
      if (event.key === 'Escape') { escaped = true; return; } // Esc then Tab leaves the editor
      if (event.key === 'Tab' && !escaped && !event.altKey && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        command(area, event.shiftKey ? 'outdent' : 'indent');
      }
      escaped = false;
    });
    area.addEventListener('beforeinput', event => {
      if ((event.inputType !== 'insertLineBreak' && event.inputType !== 'insertParagraph') || event.isComposing) return;
      const text = lineBreak(area.value, area.selectionStart, info.language);
      if (text === '\n' && area.selectionStart === area.selectionEnd) return;
      event.preventDefault();
      insert(area, text);
    });
    area.addEventListener('focus', () => show(area));
    area.addEventListener('blur', () => setTimeout(() => { if (active === area && document.activeElement !== area) hide(); }, 120));
    area.addEventListener('input', () => { if (active === area) { update(); keepCaretVisible(area); } });
    return area;
  }

  return { enhance, suggestions, lineBreak, shiftLines, toggleComment, verticalMove, keywordCase, prefixAt, CARET, LANGUAGES };
});
