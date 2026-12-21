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

// ---- Databricks roadmap: "Learn with ChatGPT" at the bottom of every day ----
const roadmap = require('../data/databricks-roadmap.json');
const entry = label => roadmap.days.find(e => e.label === label);

test('a roadmap day prompt makes the chat the instructor and carries the whole plan of that day', () => {
  const day = entry('Day 3');
  const text = AiTutor.roadmapPrompt(day);
  for (const part of ['You will be my instructor for today', 'Databricks Free Edition', 'Day 3: Understand Delta Lake', 'Learn — about 1 hour:', 'Build — job task, about 2 hours 45 minutes:', 'Ticket: "Someone ran a bad UPDATE', 'Check yourself:',
    'A Delta table uses Parquet data files and a transaction log in `_delta_log`.', 'Fix one clone with `RESTORE` and see that the good write is lost.', 'act as my team lead',
    'How does the transaction log prevent readers from seeing a partially committed write?', 'How to teach me:', 'Say what to do and why', "Don't give the full solution",
    'official Databricks documentation', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.ok(!/\*\*|\]\(/.test(text), 'no Markdown marks are left in the prompt');
});

test('a day with a Course part starts with the course and asks which step I am on; one without labels is taught as tasks', () => {
  const day = AiTutor.roadmapPrompt(entry('Day 4'));
  assert.match(day, /Course 3, part 2 of 3 — Data ingestion with Lakeflow Connect/);
  assert.match(day, /one of the five Databricks Academy courses/);
  assert.match(day, /1\. Start with the Course part\./);
  assert.match(day, /2\. Then go through the Learn items one at a time/);
  assert.match(day, /3\. Then guide me through the Build steps/);
  assert.match(day, /4\. The Build part is a ticket from a real data team/);
  assert.match(day, /which step of the course I'm on/);
  assert.doesNotMatch(AiTutor.roadmapPrompt(entry('Day 3')), /Academy courses|Course part/);
  const tasks = AiTutor.roadmapPrompt({ label: 'Day 99', title: 'Extra', blocks: [{ t: 'list', ordered: true, items: [{ text: 'Do the thing' }] }] });
  assert.match(tasks, /Tasks:/);
  assert.match(tasks, /Guide me through the tasks in order/);
  assert.match(tasks, /Start with the first task\./);
});

test('every day gets a ChatGPT link that carries its prompt and stays a safe length', () => {
  for (const e of roadmap.days) {
    const link = AiTutor.roadmapLink(e);
    assert.equal(link.id, 'chatgpt');
    assert.ok(link.url.startsWith('https://chatgpt.com/?q='), e.label);
    assert.equal(decodeURIComponent(link.url.slice('https://chatgpt.com/?q='.length)), link.prompt);
    assert.ok(link.prompt.includes(e.title), `${e.label} names its topic`);
    // The job tickets make the plans long; the prompt is also copied to the clipboard in case a link is cut.
    assert.ok(link.url.length < 8000, `${e.label}: the link is ${link.url.length} characters`);
  }
});

// ---- Web APIs roadmap: the same button, with its own learner, project and scraping rules ----
const apisRoadmap = require('../data/apis-roadmap.json');

test('a Web APIs roadmap day prompt is about that roadmap, not Databricks, and keeps the scraping rules', () => {
  const day = apisRoadmap.days.find(d => d.label === 'Day 7');
  const text = AiTutor.roadmapPrompt(day, 'apis');
  for (const part of ['You will be my instructor for today', 'roadmap on web APIs', 'api-ingestion-lab', 'written permission',
    'Day 7: Tokens, sessions, hidden fields and signatures', 'Learn — about 1 hour 15 minutes:', 'Ticket: "Three sources need more than a plain GET',
    'act as my team lead', 'If I hit a captcha or a block, tell me to stop', 'official documentation (MDN', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Databricks/);
  assert.ok(!/\*\*|\]\(/.test(text), 'no Markdown marks are left in the prompt');
  assert.match(AiTutor.roadmapPrompt(apisRoadmap.days.find(d => d.label === 'Day 11'), 'apis'), /act as my team lead/, 'the on-call drill is a ticket too');
  assert.equal(AiTutor.roadmapPrompt(entry('Day 3'), 'no-such-roadmap'), AiTutor.roadmapPrompt(entry('Day 3')), 'an unknown roadmap falls back to Databricks');
});

test('every Web APIs day gets a ChatGPT link that carries its prompt and stays a safe length', () => {
  for (const e of apisRoadmap.days) {
    const link = AiTutor.roadmapLink(e, 'apis');
    assert.equal(decodeURIComponent(link.url.slice('https://chatgpt.com/?q='.length)), link.prompt);
    assert.ok(link.prompt.includes(e.title), `${e.label} names its topic`);
    assert.ok(link.url.length < 8000, `${e.label}: the link is ${link.url.length} characters`);
  }
});
