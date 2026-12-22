const test = require('node:test');
const assert = require('node:assert/strict');
const AiTutor = require('../public/ai-tutor');
const catalog = require('../data/preparation-catalog.json');

const skill = id => catalog.skills.find(s => s.id === id);
const lessons = s => (s.lessonIds || []).map(id => catalog.lessons.find(l => l.id === id)).filter(Boolean);

test('a learn prompt lists the topic parts and asks for short, in-depth answers with examples and official docs', () => {
  const s = skill('python-core');
  const text = AiTutor.prompt('learn', { skill: s, lessons: lessons(s) });
  for (const part of ['"Python collections, mutability and functions"', 'Junior level', 'short but in depth', '1. Conditionals', '4. Object Mutability', 'runnable example', 'common mistake', s.work, 'https://docs.python.org/3/tutorial/datastructures.html', '3 short questions'])
    assert.ok(text.includes(part), part);
});

test('a topic without course lessons still gets parts to cover', () => {
  const s = skill('spark-joins');
  assert.equal(lessons(s).length, 0);
  const text = AiTutor.prompt('learn', { skill: s });
  assert.match(text, /1\. What it is/);
  assert.match(text, /How it works under the hood/);
});

test('build and explain prompts carry the exercise or the interview question, never a full solution first', () => {
  const s = skill('sql-windows');
  const build = AiTutor.prompt('build', { skill: s });
  assert.ok(build.includes(s.exercise));
  assert.match(build, /Don't write the full solution/);
  const custom = AiTutor.prompt('build', { skill: s, exercise: 'Rank rows per day.' });
  assert.ok(custom.includes('Rank rows per day.') && !custom.includes(s.exercise));
  const explain = AiTutor.prompt('explain', { skill: s });
  assert.ok(explain.includes(s.interview));
  assert.match(explain, /one question at a time/);
});

test('only public https documentation goes into a prompt, not the course\'s own notebook paths', () => {
  const s = skill('spark-dataframes');
  assert.ok(s.resources.some(r => r.url.startsWith('/')));
  assert.deepEqual(AiTutor.docLinks(s), ['https://spark.apache.org/docs/latest/sql-programming-guide.html']);
  assert.ok(!AiTutor.prompt('learn', { skill: s }).includes('/spark-lab/'));
});

test('ChatGPT and Claude links pre-fill the same prompt and stay a safe URL length for every topic', () => {
  for (const s of catalog.skills) for (const kind of ['learn', 'build', 'explain']) {
    const [gpt, claude] = AiTutor.links(kind, { skill: s, lessons: lessons(s) });
    assert.equal(gpt.name, 'ChatGPT'); assert.equal(claude.name, 'Claude');
    assert.ok(gpt.url.startsWith('https://chatgpt.com/?q='));
    assert.ok(claude.url.startsWith('https://claude.ai/new?q='));
    assert.equal(new URL(gpt.url).searchParams.get('q'), gpt.prompt);
    assert.equal(new URL(claude.url).searchParams.get('q'), gpt.prompt);
    assert.ok(claude.url.length < 4000, `${s.id} ${kind}: ${claude.url.length}`);
  }
});

// ---- Day roadmaps: "Learn with ChatGPT" (the theory) and "Do with ChatGPT" (the hands-on part) ----
// Both ask for depth: how it works under the hood, runnable examples, trade-offs and reviews.
const roadmap = require('../data/databricks-roadmap.json');
const entry = label => roadmap.days.find(e => e.label === label);
const learnOf = (day, map) => AiTutor.roadmapPrompt(day, map, 'learn');
const doOf = (day, map) => AiTutor.roadmapPrompt(day, map, 'do');
// chatgpt.com answered 200 to a 32,000-character ?q= link (checked 2026-12-22). Data Warehouse days carry 25
// to 35 LMS questions word for word and job tickets make other plans long, so links stay under 16,000; the
// prompt is also copied to the clipboard in case a browser or the site cuts it.
const LINK_LIMIT = 16000;
function checkLinks(days, map) {
  for (const e of days) {
    const links = AiTutor.roadmapLinks(e, map);
    assert.deepEqual(links.map(l => [l.id, l.mode, l.name]), [['chatgpt', 'learn', 'Learn with ChatGPT'], ['chatgpt', 'do', 'Do with ChatGPT']]);
    for (const link of links) {
      assert.ok(link.url.startsWith('https://chatgpt.com/?q='), e.label);
      assert.equal(decodeURIComponent(link.url.slice('https://chatgpt.com/?q='.length)), link.prompt);
      assert.ok(link.prompt.includes(e.title), `${e.label} names its topic`);
      assert.ok(link.url.length < LINK_LIMIT, `${e.label} ${link.mode}: the link is ${link.url.length} characters`);
      assert.doesNotMatch(link.prompt, /keep your answers short/);
      assert.ok(!/\*\*|\]\(/.test(link.prompt), 'no Markdown marks are left in the prompt');
    }
    assert.notEqual(links[0].prompt, links[1].prompt, `${e.label}: Learn and Do are different chats`);
  }
}

test('the Learn prompt teaches the day\'s theory in depth and leaves the hands-on part to the Do chat', () => {
  const text = learnOf(entry('Day 3'));
  for (const part of ["You will be my instructor for today's theory, and I want it explained in depth.", 'Databricks Free Edition', 'Day 3: Understand Delta Lake',
    'Learn — about 1 hour:', 'A Delta table uses Parquet data files and a transaction log in `_delta_log`.',
    'How to teach me:', 'teach each one in depth', 'how it works under the hood, step by step', 'a small runnable example with its real output',
    'the follow-up questions an interviewer would ask', 'how it is used in real data engineering work', "I do today's Build steps in a separate chat",
    'long, detailed answers are fine', 'wait for me to say "next"', 'official Databricks documentation', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  // The Build steps and Check yourself belong to the Do chat.
  assert.doesNotMatch(text, /Build — job task|Ticket:|Check yourself|transaction log prevent readers|act as my team lead/);
});

test('the Do prompt walks through the Build steps in depth, reviews my code and ends with Check yourself', () => {
  const text = doOf(entry('Day 3'));
  for (const part of ["You will be my instructor for today's hands-on work, and I want it explained in depth.", 'Day 3: Understand Delta Lake',
    'Learn — about 1 hour:', 'Fix one clone with `RESTORE` and see that the good write is lost.', 'Check yourself:', 'How does the transaction log prevent readers from seeing a partially committed write?',
    'How to work with me today:', 'Guide me through the Build steps in order', 'how they work under the hood', 'let me type the code myself',
    'Show the full solution only if I ask for it, and then explain it line by line', 'review it like a senior data engineer', 'act as my team lead',
    'ask me the Check yourself questions one at a time', 'official Databricks documentation', 'Start with the first Build step'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Start with the first Learn item|quiz me/);
});

test('a day with a Course part starts the Learn chat with the course; a day without labels is taught as tasks', () => {
  const learn = learnOf(entry('Day 4'));
  assert.match(learn, /Course 3, part 2 of 3 — Data ingestion with Lakeflow Connect/);
  assert.match(learn, /one of the five Databricks Academy courses/);
  assert.match(learn, /1\. Start with the Course part\./);
  assert.match(learn, /2\. Then go through the Learn items one at a time/);
  assert.match(learn, /which step of the course I'm on/);
  const build = doOf(entry('Day 4'));
  assert.match(build, /1\. Guide me through the Build steps in order/);
  assert.match(build, /The Build part is a ticket from a real data team/);
  assert.doesNotMatch(learnOf(entry('Day 3')), /Academy courses|Course part/);
  const extra = { label: 'Day 99', title: 'Extra', blocks: [{ t: 'list', ordered: true, items: [{ text: 'Do the thing' }] }] };
  assert.match(learnOf(extra), /Tasks:/);
  assert.match(learnOf(extra), /Teach me in depth the concepts behind today's tasks/);
  assert.match(learnOf(extra), /Start with the first concept\./);
  assert.match(doOf(extra), /Guide me through the tasks in order/);
  assert.match(doOf(extra), /Start with the first task/);
  assert.equal(AiTutor.roadmapPrompt(entry('Day 3')), learnOf(entry('Day 3')), 'Learn is the default');
});

test('every Databricks day gets a Learn and a Do link that carry their prompts and stay a safe length', () => {
  checkLinks(roadmap.days, 'databricks');
});

// ---- Web APIs roadmap: its own learner, project and scraping rules ----
const apisRoadmap = require('../data/apis-roadmap.json');

test('a Web APIs roadmap day prompt is about that roadmap, not Databricks, and keeps the scraping rules', () => {
  const day = apisRoadmap.days.find(d => d.label === 'Day 7');
  const learn = learnOf(day, 'apis'), build = doOf(day, 'apis');
  for (const text of [learn, build])
    for (const part of ['explained in depth', 'roadmap on web APIs', 'api-ingestion-lab', 'written permission',
      'Day 7: Tokens, sessions, hidden fields and signatures', 'Learn — about 1 hour 15 minutes:',
      'If I hit a captcha or a block, tell me to stop', 'official documentation (MDN'])
      assert.ok(text.includes(part), part);
  assert.match(learn, /Start with the first Learn item\./);
  assert.match(build, /act as my team lead/);
  assert.match(build, /Ticket: "Three sources need more than a plain GET/);
  for (const text of [learn, build]) assert.doesNotMatch(text, /Databricks/);
  assert.match(doOf(apisRoadmap.days.find(d => d.label === 'Day 11'), 'apis'), /act as my team lead/, 'the on-call drill is a ticket too');
  assert.equal(AiTutor.roadmapPrompt(entry('Day 3'), 'no-such-roadmap'), AiTutor.roadmapPrompt(entry('Day 3')), 'an unknown roadmap falls back to Databricks');
});

test('every Web APIs day gets a Learn and a Do link that carry their prompts and stay a safe length', () => {
  checkLinks(apisRoadmap.days, 'apis');
});

// ---- Data Warehouse roadmap: the LMS checklist is quizzed in Learn, graded tasks get hints only ----
const blockM = require('../data/block-m-roadmap.json');
const blockMDay = n => blockM.days.find(d => d.number === n);

test('a Data Warehouse theory day: Learn teaches and quizzes the LMS questions word for word, Do runs the lab', () => {
  const learn = learnOf(blockMDay(3), 'blockm');
  for (const part of ["today's theory, and I want it explained in depth", 'Innowise Big Data DE Trainee course, doing its data warehouse module', 'Pagila in PostgreSQL 18',
    'Checklist — Databases theory - basics', '4.1.1. What is a database transaction?', 'first teach the topic in depth',
    'BEGIN, COMMIT, ROLLBACK and SAVEPOINT. PostgreSQL tutorial: Transactions (https://www.postgresql.org/docs/current/tutorial-transactions.html) → Answers checklist: 4.1.1',
    'Each Learn item ends with "Answers checklist: ...", the Checklist questions it answers; my mentor checks me on exactly these questions.',
    'While you teach it, answer each of its Checklist questions: quote the question word for word, then give the answer I should give my mentor: first a clear spoken answer in 3–6 sentences',
    'the follow-up question a mentor is likely to ask, with its answer', 'Then ask me to say each of those answers back in my own words, one at a time; score each 1–5',
    'Then move on to the next Learn item.', 'give me a review sheet: every Checklist question of the day, word for word, with its short answer',
    'never write a task\'s solution', 'Kimball Group', 'Start with the first Learn item.'])
    assert.ok(learn.includes(part), part);
  assert.doesNotMatch(learn, /Databricks|This is graded work|Check yourself|Build — lab/);
  const build = doOf(blockMDay(3), 'blockm');
  for (const part of ["today's hands-on work, and I want it explained in depth", 'Build — lab', 'Check yourself:', 'Show the full solution only if I ask for it', 'Start with the first Build step'])
    assert.ok(build.includes(part), part);
  // The LMS questions belong to the Learn chat.
  assert.doesNotMatch(build, /4\.1\.1\. What is a database transaction\?|answer each of its Checklist questions|review sheet|This is graded work/);
});

test('a Data Warehouse graded task day carries the task text and gives hints only, even when asked for the solution', () => {
  for (const text of [learnOf(blockMDay(19), 'blockm'), doOf(blockMDay(19), 'blockm')]) {
    assert.match(text, /^> Determine if it is possible to replace following code with a kind of cycle in SQL procedure\./m, 'the task text, word for word');
    assert.match(text, /^> `call test_2\('2025-02-06','2025-02-12 09:38:25\.999982000','2025-01-28'\);`$/m);
    assert.doesNotMatch(text, /Show the full solution only if I ask for it|answer each of its Checklist questions|review sheet/);
  }
  assert.match(learnOf(blockMDay(19), 'blockm'), /graded work that I do myself in a separate chat, so teach the ideas the task needs on other data, and never write the task's solution, even if I ask\./);
  assert.match(doOf(blockMDay(19), 'blockm'), /This is graded work: never give the solution, even if I ask\./);
  // On a graded day the LMS checklist is what the work must meet, so the Do chat keeps it.
  const sada = doOf(blockMDay(28), 'blockm');
  assert.match(sada, /This is graded work/);
  assert.match(sada, /Checklist — SADA 4\.2 Staging and Intermediate layers/);
  assert.match(sada, /The Checklist lines are what my work must meet/);
  // The setup day and the dbt lab are not graded.
  assert.doesNotMatch(doOf(blockMDay(21), 'blockm'), /This is graded work/);
  assert.match(learnOf(blockMDay(21), 'blockm'), /While you teach it, answer each of its Checklist questions/);
  for (const text of [learnOf(blockMDay(0), 'blockm'), doOf(blockMDay(0), 'blockm')]) assert.doesNotMatch(text, /This is graded work|answer each of its Checklist questions|review sheet/);
});

test('every Data Warehouse day gets a Learn and a Do link that carry their prompts and stay a safe length', () => {
  checkLinks(blockM.days, 'blockm');
});
