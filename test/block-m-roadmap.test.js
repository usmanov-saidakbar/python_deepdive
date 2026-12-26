'use strict';
// data/block-m-roadmap.json feeds data-warehouse.html, the one-month plan for the data warehouse module (Block M in
// the LMS) of the Innowise Big Data DE Trainee course. It is built from ../block-m-roadmap.md by scripts/build_databricks_roadmap.py. The LMS
// checklists must stay word for word: test/fixtures/block-m-lms-lines.txt holds every line of them as the
// LMS writes it (copied from the LMS screenshots), and each must be in the JSON unchanged and shown in red.
// The other checks catch a lost day, a repeated task id, a changed day key, a non-https link, and a
// graded-task day that lost its task text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/block-m-roadmap.json'), 'utf8'));
const lmsLines = fs.readFileSync(path.join(__dirname, 'fixtures/block-m-lms-lines.txt'), 'utf8').trim().split('\n');
const tasksOf = entry => entry.blocks.flatMap(b => b.t === 'list' ? b.items : b.id ? [b] : []).filter(t => t.id);
const labelsOf = entry => entry.blocks.filter(b => b.t === 'label').map(b => b.text);
const days = data.days;
const study = days.filter(d => d.number >= 1);
const day = n => days.find(d => d.number === n);
// Bold and code marks only change how a line looks, not its words.
const words = text => String(text).replace(/\*\*/g, '').replace(/`/g, '').replace(/^\s*-\s+/, '').trim();

// The same rule as renderBlocks in public/day-roadmap.js: which task lists the page shows in red.
const CHECKLIST_START = /^Checklist\b|\bChecklist \(from the LMS|^Study Note\b/;
const CHECKLIST_END = /^(Learn|Build|Check yourself|Task)\b/;
function redItems(entry) {
  let on = false;
  const red = [];
  for (const b of entry.blocks) {
    if (b.t === 'label') { if (CHECKLIST_START.test(b.text)) on = true; else if (CHECKLIST_END.test(b.text)) on = false; }
    else if (b.t === 'list' && on) red.push(...b.items.map(i => i.text));
  }
  return red;
}

// The red questions of a day by their LMS numbers: "1.1.1", "7" (Days 4–5), "4.2" for question 2 of section 4
// (Snowflake theory, whose questions restart at 1 in each section), "Quick Summary 1" (dbt) and "Study Note".
function questionIds(entry) {
  let on = false, section = '', summary = false;
  const out = [];
  for (const b of entry.blocks) {
    if (b.t === 'label') {
      if (CHECKLIST_START.test(b.text)) { on = true; section = ''; summary = /^Quick Summary Checklist/.test(b.text); }
      else if (CHECKLIST_END.test(b.text)) on = false;
      else if (on && /^\d+\. /.test(b.text)) section = b.text.split('.')[0];
    } else if (b.t === 'list' && on) {
      for (const { text } of b.items) {
        if (/^Study Note\b/.test(text)) { out.push('Study Note'); continue; }
        const n = /^(\d+(?:\.\d+)*)\.?\s/.exec(text)[1];
        out.push(summary ? `Quick Summary ${n}` : !n.includes('.') && section ? `${section}.${n}` : n);
      }
    }
  }
  return out;
}
const learnItems = entry => {
  let on = false;
  return entry.blocks.flatMap(b => {
    if (b.t === 'label') on = /^Learn\b/.test(b.text);
    return b.t === 'list' && on ? b.items.map(i => i.text) : [];
  });
};

test('the plan is Day 0 and 30 study days of 7 hours, in order, each with tasks', () => {
  assert.equal(data.title, 'Data Warehouse Roadmap: Databases, Snowflake, Data Modeling and dbt');
  assert.deepEqual(days.map(d => d.number), Array.from({ length: 31 }, (_, i) => i));
  days.forEach(d => {
    assert.equal(d.label, `Day ${d.number}`);
    assert.equal(d.key, `d${d.number}`, 'ticks and notes are saved under dN');
    assert.ok(d.title, `${d.label} has a title`);
    assert.ok(tasksOf(d).length > 0, `${d.label} has tasks`);
  });
  assert.equal(day(0).minutes, 90, 'setup');
  study.forEach(d => assert.equal(d.minutes, 420, `${d.label} is a 7-hour day`));
  assert.deepEqual([...new Set(study.map(d => d.week))], [
    'Week 1: Databases and data modeling',
    'Week 2: Data Vault, MPP, Snowflake theory and task 1 design',
    'Week 3: Snowflake tasks and dbt',
    'Week 4: SADA — Snowflake, Airflow, dbt, Airbyte',
  ]);
});

test('every LMS checklist line is in the plan word for word', () => {
  assert.ok(lmsLines.length > 400, 'the fixture holds the whole LMS checklist of the module');
  const have = new Set();
  for (const d of days) for (const b of d.blocks) {
    if (b.t === 'list') b.items.forEach(i => have.add(words(i.text)));
    else if (b.t === 'quote') b.lines.forEach(line => have.add(words(line)));
    else have.add(words(b.text));
  }
  const missing = lmsLines.filter(line => !have.has(words(line)));
  assert.deepEqual(missing, [], 'these LMS lines were changed or lost');
});

test('the LMS questions are shown in red, and the plan\'s own steps are not', () => {
  const red = new Set(days.flatMap(redItems).map(words));
  const questions = lmsLines.filter(line => /^(\d+\.)+\s|^Study Note:/.test(line) && /\?/.test(line));
  assert.ok(questions.length > 230, `${questions.length} questions`);
  for (const q of questions) assert.ok(red.has(words(q)), `red: ${q.slice(0, 70)}`);
  for (const d of study) {
    let on = false;
    for (const b of d.blocks) {
      if (b.t === 'label') { if (CHECKLIST_START.test(b.text)) on = true; else if (CHECKLIST_END.test(b.text)) on = false; }
      if (b.t === 'label' && /^(Learn|Build|Check yourself)\b/.test(b.text)) assert.equal(on, false, `${d.label}: ${b.text} is not red`);
    }
  }
});

test('every study day has Learn, then Build, and ends with Check yourself', () => {
  for (const d of study) {
    const labels = labelsOf(d);
    const learn = labels.findIndex(l => /^Learn — about \d/.test(l));
    const build = labels.findIndex(l => /^Build — .*about \d/.test(l));
    assert.ok(learn >= 0 && build > learn, `${d.label}: Learn, then Build`);
    assert.equal(labels.at(-1), 'Check yourself', `${d.label} ends with Check yourself`);
    const steps = d.blocks.slice(d.blocks.findIndex(b => b.t === 'label' && b.text === labels[build]) + 1).find(b => b.t === 'list');
    assert.ok(steps.items.length >= 5, `${d.label} has at least 5 build steps`);
  }
});

test('graded task days carry the task text word for word and are marked as task work', () => {
  const graded = study.filter(d => labelsOf(d).some(l => l.startsWith('Build — task work'))).map(d => d.number);
  assert.deepEqual(graded, [14, 15, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
  const quoteOf = n => day(n).blocks.filter(b => b.t === 'quote').flatMap(b => b.lines).join('\n');
  assert.match(quoteOf(14), /Creation of small DWH \(5-10 tables\) 5 with several layer, which will be based on input data and creatine ETL pipeline of processing data into target layer using Alrflow/);
  assert.match(quoteOf(19), /^`call test_2\('2025-02-06','2025-02-12 09:38:25\.999982000','2025-01-28'\);`$/m);
  assert.equal((quoteOf(19).match(/call test_2\(/g) || []).length, 20, 'all 20 calls');
  assert.match(quoteOf(20), /Create a streamlit app that would clone a database with the right permisions for development and readonly role\./);
  assert.match(quoteOf(22), /^ {3}2\. Make it more clear to you and to "business side" \(mentor\)$/m, 'nested lines keep their spaces');
  assert.match(quoteOf(27), /^- stg_film\.sql$/m);
  const rules = data.overview.find(s => s.heading === 'Rules for the graded tasks');
  const text = rules.blocks.flatMap(b => b.items.map(i => i.text)).join(' ');
  for (const part of ['never the solution', 'defend each one', '.gitignore']) assert.ok(text.includes(part), part);
});

test('task ids are unique, the trackers point at real days, and links are https only', () => {
  const ids = [
    ...days.flatMap(d => tasksOf(d).map(t => [t.id, `${d.key}-`])),
    ...data.trackers.flatMap((tracker, i) => tracker.items.map(t => [t.id, `t${i + 1}-`])),
  ];
  assert.equal(new Set(ids.map(([id]) => id)).size, ids.length, 'no id is used twice');
  ids.forEach(([id, prefix]) => assert.ok(id.startsWith(prefix), `${id} starts with ${prefix}`));
  assert.deepEqual(data.trackers.map(t => t.title), ['LMS lessons', 'Graded tasks', 'Work without AI']);
  const numbers = new Set(days.map(d => d.number));
  for (const tracker of data.trackers) for (const item of tracker.items) {
    assert.ok(item.when, `${item.text} says which day`);
    for (const n of item.when.match(/\d+/g)) assert.ok(numbers.has(Number(n)), `${item.text}: Day ${n} exists`);
  }
  const texts = days.flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.text) : b.t === 'quote' ? b.lines : [b.text]));
  let links = 0;
  for (const text of texts) {
    for (const [, url] of String(text).matchAll(/\]\(([^)\s]+)\)/g)) { links++; assert.match(url, /^https:\/\//, `link ${url}`); }
    assert.doesNotMatch(String(text), /\]\(https?:\/\/[^)\s]*\([^)\s]*$/, 'a URL with "(" breaks the page\'s link pattern: write %28 and %29');
  }
  assert.ok(links > 200, `every Learn line points at its page (${links} links)`);
});

test('on every theory day each Learn topic names the red questions it answers, and every red question has a topic', () => {
  // The day is learned topic by topic: study a Learn topic, then answer the red questions it names.
  const theory = study.filter(d => redItems(d).length && !labelsOf(d).some(l => /^Build — task work/.test(l)));
  assert.deepEqual(theory.map(d => d.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 21]);
  for (const d of theory) {
    const questions = questionIds(d);
    assert.equal(new Set(questions).size, questions.length, `${d.label}: question numbers are unique`);
    const answered = [];
    for (const text of learnItems(d)) {
      const m = /→ \*\*Answers checklist: ([^*]+)\*\*$/.exec(text);
      assert.ok(m || /→ \*\*No checklist question[^*]*\*\*$/.test(text), `${d.label}: "${text.slice(0, 60)}" says which red questions it answers`);
      if (!m) continue;
      for (const ref of m[1].split(', ').map(r => r.replace(/ \(.*\)$/, ''))) {
        assert.ok(questions.includes(ref), `${d.label}: ${ref} is a red question of the day`);
        answered.push(ref);
      }
    }
    assert.deepEqual(questions.filter(q => !answered.includes(q)), [], `${d.label}: every red question has a Learn topic`);
    // Topics follow the checklist: each topic starts after the one before it.
    const firsts = learnItems(d).map(t => /Answers checklist: ([^,*]+)/.exec(t)).filter(Boolean).map(m => questions.indexOf(m[1].replace(/ \(.*\)$/, '')));
    assert.deepEqual(firsts, [...firsts].sort((a, b) => a - b), `${d.label}: Learn topics are in checklist order`);
  }
  assert.match(learnItems(day(4))[1], /→ \*\*Answers checklist: 1 \(Deep Dive 1\)\*\*$/);
  assert.match(learnItems(day(11))[0], /→ \*\*Answers checklist: 1\.1, 1\.2, 1\.6\*\*$/);
});
