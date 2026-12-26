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
  assert.match(build, /I want to be able to do this without AI, so I go first and you don't write the full solution\./);
  const custom = AiTutor.prompt('build', { skill: s, exercise: 'Rank rows per day.' });
  assert.ok(custom.includes('Rank rows per day.') && !custom.includes(s.exercise));
  const explain = AiTutor.prompt('explain', { skill: s });
  assert.ok(explain.includes(s.interview));
  assert.match(explain, /one question at a time/);
});

test('every topic prompt names the one goal of the LMS, strong middle, whatever level the topic starts at', () => {
  for (const s of catalog.skills) {
    for (const kind of ['learn', 'build']) assert.match(AiTutor.prompt(kind, { skill: s, lessons: lessons(s) }), /My goal is to reach strong middle level\./, `${s.id} ${kind}`);
    // A Strong Middle topic is asked at that level from the first question.
    assert.match(AiTutor.prompt('explain', { skill: s }), s.level < 3 ? /last question one that a strong middle data engineer would get/ : /for a Strong Middle data engineer role/, s.id);
  }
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

// ---- Day roadmaps: one "Learn with ChatGPT" button per day ----
// One chat covers the whole day with short answers, taught to a strong middle data engineer level: the theory first (with the LMS questions answered on the Data
// Warehouse roadmap), then the Build steps, then Check yourself.
const roadmap = require('../data/databricks-roadmap.json');
const entry = label => roadmap.days.find(e => e.label === label);
// chatgpt.com answered 200 to a 32,000-character ?q= link (checked 2026-12-22). One prompt carries the whole day,
// and Data Warehouse days carry 25 to 35 LMS questions word for word, so links stay under 20,000; the prompt is
// also copied to the clipboard in case a browser or the site cuts it.
const LINK_LIMIT = 20000;
function checkLinks(days, map) {
  for (const e of days) {
    const link = AiTutor.roadmapLink(e, map);
    assert.deepEqual([link.id, link.name], ['chatgpt', 'Learn with ChatGPT']);
    assert.ok(link.url.startsWith('https://chatgpt.com/?q='), e.label);
    assert.equal(decodeURIComponent(link.url.slice('https://chatgpt.com/?q='.length)), link.prompt);
    assert.ok(link.prompt.includes(e.title), `${e.label} names its topic`);
    assert.ok(link.url.length < LINK_LIMIT, `${e.label}: the link is ${link.url.length} characters`);
    assert.match(link.prompt, /keep your answers short/);
    assert.doesNotMatch(link.prompt.slice(link.prompt.indexOf('How to teach me:')), /in depth|separate chat/, 'the instructions ask for short answers');
    assert.ok(!/\*\*|\]\(/.test(link.prompt), 'no Markdown marks are left in the prompt');
  }
}

test('a roadmap day prompt teaches the theory short, to a strong middle level, then guides the Build steps, then asks Check yourself', () => {
  // Day 3 is an AI-closed day; here it shows the guided form of the prompt (the modes are tested below).
  const text = AiTutor.roadmapPrompt({ ...entry('Day 3'), ai: 'teach' });
  for (const part of ['You will be my instructor for today. My goal is to reach strong middle data engineer level, so teach me what a strong middle data engineer must know: how things work and why, not only what to type.',
    'Databricks Free Edition', 'Day 3: Understand Delta Lake', 'Learn — about 1 hour:', 'A Delta table uses Parquet data files and a transaction log in `_delta_log`.',
    'Build — job task, about 2 hours 45 minutes:', 'Ticket: "Someone ran a bad UPDATE', 'Fix one clone with `RESTORE` and see that the good write is lost.',
    'Check yourself:', 'How does the transaction log prevent readers from seeing a partially committed write?', 'How to teach me:',
    '1. Go through the Learn items one at a time. Explain each in simple words with a small example, as deep as a strong middle data engineer needs it. Then say in 1–2 sentences what the simple version left out, and when the idea is wrong or a bad choice.',
    'Then ask me to explain it in my own words, without notes, including when I would not use it. Score it 1–5 and tell me what I missed. Below 4, explain only the missing part in a new way and ask me again, up to three times. Then give a short model answer the way a strong candidate would say it in an interview and move on.',
    '2. Explain things yourself, and send me to the docs only where I need them',
    '3. Then guide me through the Build steps in order. Ask how I would do each step, then say what to do and why, give one hint per step, and let me type the code myself.',
    'Don\'t give the full solution, even if I ask, until I have shown you two real tries', '4. The Build part is a ticket from a real data team, so act as my team lead',
    '5. At the end, give me an interview round: the Check yourself questions, then your own questions on today\'s topics. Ask as many as the topics need, not just 3: more for important, long or deep topics, fewer for small ones.',
    'Ask them one at a time, like an interviewer. After each answer, score it 1–5, tell me honestly what I missed, and give a short model answer the way a strong candidate would say it in an interview. When the round is done, list what I should review, and what I needed you for today: how can I do that without AI next time?', '6. One item or step per message', 'keep your answers short', 'official Databricks documentation', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /in depth|long, detailed|line by line/, 'no wording that invites long answers');
});

test('a day with a Course part starts with the course and asks which step I am on; one without labels is taught as tasks', () => {
  const day = AiTutor.roadmapPrompt(entry('Day 4'));
  assert.match(day, /Course 3, part 2 of 3 — Data ingestion with Lakeflow Connect/);
  assert.match(day, /one of the five Databricks Academy courses/);
  assert.match(day, /1\. Start with the Course part\./);
  assert.match(day, /2\. Then go through the Learn items one at a time/);
  assert.match(day, /3\. Explain things yourself, and send me to the docs only where I need them/);
  assert.match(day, /4\. Then guide me through the Build steps/);
  assert.match(day, /5\. The Build part is a ticket from a real data team/);
  assert.match(day, /which step of the course I'm on/);
  assert.match(day, /ask me 2–3 short interview questions; after each answer, tell me honestly what I missed and give a short model answer the way a strong candidate would say it in an interview\./);
  assert.doesNotMatch(AiTutor.roadmapPrompt(entry('Day 3')), /Academy courses|Course part/);
  const tasks = AiTutor.roadmapPrompt({ label: 'Day 99', title: 'Extra', blocks: [{ t: 'list', ordered: true, items: [{ text: 'Do the thing' }] }] });
  assert.match(tasks, /Tasks:/);
  assert.match(tasks, /1\. Guide me through the tasks in order/);
  assert.match(tasks, /Start with the first task\./);
});

test('every Databricks day gets one Learn with ChatGPT link that carries its prompt and stays a safe length', () => {
  checkLinks(roadmap.days, 'databricks');
});

// ---- Web APIs roadmap: its own learner, project and scraping rules ----
const apisRoadmap = require('../data/apis-roadmap.json');

test('the points a topic must cover are in the prompt, and the chat has to account for every one', () => {
  const day = aws.days.find(d => d.number === 4), text = AiTutor.roadmapPrompt(day, 'aws');
  const points = day.blocks.flatMap(b => b.items || []).flatMap(i => i.must || []);
  assert.ok(points.length > 20);
  assert.equal((text.match(/^  \+ /gm) || []).length, points.length);
  for (const part of ['  + Common mistake: `hour` on a small table makes thousands of tiny files.', '  + Docs: how old must a snapshot be before `VACUUM` removes it by default? VACUUM (https://docs.aws.amazon.com/athena/latest/ug/vacuum-statement.html)',
    'The lines with "+" under a Learn item are what it must cover, at least. Cover every one', 'three groups: explained well, weak, not covered',
    'only where I need them: for the points that start with "Docs:", and when today\'s work depends on an exact limit', 'Then don\'t tell me the fact.'])
    assert.ok(text.includes(part), part);
  // A day without such points keeps the shorter prompt.
  assert.doesNotMatch(AiTutor.roadmapPrompt(entry('Day 3')), /lines with "\+"|start with "Docs:"/);
});

test('a Web APIs roadmap day prompt is about that roadmap, not Databricks, and keeps the scraping rules', () => {
  const day = apisRoadmap.days.find(d => d.label === 'Day 7');
  const text = AiTutor.roadmapPrompt(day, 'apis');
  for (const part of ['You will be my instructor for today', 'roadmap on web APIs', 'api-ingestion-lab', 'written permission',
    'Day 7: Tokens, sessions, hidden fields and signatures', 'Learn — about 1 hour 15 minutes:', 'Ticket: "Three sources need more than a plain GET',
    'act as my team lead', 'I go first', 'If I hit a captcha or a block, tell me to stop', 'official documentation (MDN', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Databricks/);
  assert.match(AiTutor.roadmapPrompt(apisRoadmap.days.find(d => d.label === 'Day 11'), 'apis'), /like my team lead reviews a pull request/, 'the on-call drill is a ticket too');
  assert.equal(AiTutor.roadmapPrompt(entry('Day 3'), 'no-such-roadmap'), AiTutor.roadmapPrompt(entry('Day 3')), 'an unknown roadmap falls back to Databricks');
});

test('every Web APIs day gets one Learn with ChatGPT link that carries its prompt and stays a safe length', () => {
  checkLinks(apisRoadmap.days, 'apis');
});

// ---- Data Warehouse roadmap: the LMS questions are answered while teaching, graded tasks get hints only ----
const blockM = require('../data/block-m-roadmap.json');
const blockMDay = n => blockM.days.find(d => d.number === n);

test('a Data Warehouse theory day answers each topic\'s LMS questions word for word while teaching, then runs the lab', () => {
  const text = AiTutor.roadmapPrompt(blockMDay(3), 'blockm');
  for (const part of ['Innowise Big Data DE Trainee course, doing its data warehouse module', 'Pagila in PostgreSQL 18',
    'Checklist — Databases theory - basics', '4.1.1. What is a database transaction?',
    'BEGIN, COMMIT, ROLLBACK and SAVEPOINT. PostgreSQL tutorial: Transactions (https://www.postgresql.org/docs/current/tutorial-transactions.html) → Answers checklist: 4.1.1',
        '1. Go through the Learn items one at a time. Each ends with "Answers checklist: ...", the Checklist questions my mentor checks me on.',
    'Explain each in simple words with a small example, as deep as a strong middle data engineer needs it, and answer each of its Checklist questions: quote it word for word and give a short answer I can say to my mentor.',
    'Then ask me to say those answers back in my own words, without notes, one at a time; score each 1–5 and say what was missing or wrong. Below 4, explain only the missing part in a new way and ask me again, up to three times. Then give a short model answer the way a strong candidate would say it in an interview.',
    'Then move on to the next item.', '2. Explain things yourself, and send me to the docs only where I need them', '3. When the theory is done, give me a review sheet: every Checklist question of the day, word for word, with a 1–2 sentence answer',
    '4. Then guide me through the Build steps in order', 'Build — lab', 'Don\'t give the full solution, even if I ask, until I have shown you two real tries', 'Check yourself:',
    'never write a task\'s solution', 'Kimball Group', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Databricks|This is graded work|about my own task work/);
});

test('a Data Warehouse graded task day carries the task text and gives hints only, even when asked for the solution', () => {
  const text = AiTutor.roadmapPrompt(blockMDay(19), 'blockm');
  assert.match(text, /^> Determine if it is possible to replace following code with a kind of cycle in SQL procedure\./m, 'the task text, word for word');
  assert.match(text, /^> `call test_2\('2025-02-06','2025-02-12 09:38:25\.999982000','2025-01-28'\);`$/m);
  assert.match(text, /This is graded work: never give the solution, even if I ask\./);
  // Check yourself still gets interview answers, but a question about the learner's own task work does not.
  assert.match(text, /like an interviewer\. .*When a question is about my own task work, don't write the answer for me: tell me what a strong interview answer must cover\./);
  assert.doesNotMatch(text, /Don't give the full solution|two real tries|answer each of its Checklist questions|review sheet/);
  // On a graded day the LMS checklist is what the work must meet.
  const sada = AiTutor.roadmapPrompt(blockMDay(28), 'blockm');
  assert.match(sada, /This is graded work/);
  assert.match(sada, /Checklist — SADA 4\.2 Staging and Intermediate layers/);
  assert.match(sada, /The Checklist lines are what my work must meet/);
  // The setup day and the dbt lab are not graded.
  assert.doesNotMatch(AiTutor.roadmapPrompt(blockMDay(21), 'blockm'), /This is graded work/);
  assert.match(AiTutor.roadmapPrompt(blockMDay(21), 'blockm'), /answer each of its Checklist questions/);
  assert.doesNotMatch(AiTutor.roadmapPrompt(blockMDay(0), 'blockm'), /This is graded work|answer each of its Checklist questions|review sheet/);
});

test('every Data Warehouse day gets one Learn with ChatGPT link that carries its prompt and stays a safe length', () => {
  checkLinks(blockM.days, 'blockm');
});

// ---- AWS roadmap: Terraform only, and a practice part done alone ----
const aws = require('../data/aws-roadmap.json');

test('an AWS day prompt uses the Databricks prompt with the AWS learner, a strong middle goal and a practice step', () => {
  const text = AiTutor.roadmapPrompt(aws.days.find(d => d.number === 6), 'aws');
  for (const part of ['You will be my instructor for today. My goal is to reach strong middle data engineer level', 'aws-data-platform', 'Azure DevOps',
    'Day 6: Change data capture and AWS DMS', 'Ticket: "The lake shows yesterday\'s orders', 'Practice — on your own, about 45 minutes:',
    '1. Go through the Learn items one at a time. Explain each in simple words with a small example, as deep as a strong middle data engineer needs it',
    '2. The lines with "+" under a Learn item', '4. Then guide me through the Build steps in order', '5. The Build part is a ticket from a real data team, so act as my team lead',
    '6. Then give me the Practice tasks one at a time. I do them with this chat closed and without notes, so give no steps and no hint: wait for my answer.',
    '7. At the end, give me an interview round', 'Give me infrastructure as Terraform, not console clicks', 'remind me to destroy what must not run overnight',
    'Never ask for or let me paste an access key', 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Databricks|graded work/);
  assert.doesNotMatch(AiTutor.roadmapPrompt(entry('Day 3')), /Practice tasks one at a time/, 'the other roadmaps have no practice step');
  assert.doesNotMatch(AiTutor.roadmapPrompt(aws.days[0], 'aws'), /\/downloads\//, 'a chat can\'t open files of this site');
});

test('every AWS day gets one Learn with ChatGPT link that carries its prompt and stays a safe length', () => {
  checkLinks(aws.days, 'aws');
});

// ---- Production roadmap: local labs with planted problems ----
const production = require('../data/production-roadmap.json');

test('a Production day prompt has its own learner and lab, asks for proofs, and keeps the planted problems secret', () => {
  const text = AiTutor.roadmapPrompt(production.days.find(d => d.number === 6), 'production');
  for (const part of ['My goal is to reach strong middle data engineer level', 'data-platform-lab', 'shop-analytics-platform', 'Day 6: Loads that stay right',
    'Ticket: "Load the shop\'s orders into ClickHouse every day.', 'act as my team lead', 'Then give me the Practice tasks one at a time',
    'Make me prove every step with a number or an exact error', "Don't tell me the planted problems of slow_queries.sql, review_dag.py or legacy_dwh.sql before I have tried", 'Start with the first Learn item.'])
    assert.ok(text.includes(part), part);
  assert.doesNotMatch(text, /Databricks|graded work|Azure/);
  assert.doesNotMatch(AiTutor.roadmapPrompt(production.days[0], 'production'), /\/downloads\//, 'a chat can\'t open files of this site');
  // Day 4 is an on-call drill, not a job task: the chat still plays the team lead.
  assert.match(AiTutor.roadmapPrompt(production.days.find(d => d.number === 4), 'production'), /like my team lead reviews a pull request/);
});

test('every Production day gets one Learn with ChatGPT link that carries its prompt and stays a safe length', () => {
  checkLinks(production.days, 'production');
});

// ---- The chat has to push: easy explanations alone are not learning (2026-12-26) ----
const RecallPlan = require('../public/recall-plan');
const sources = { databricks: roadmap, apis: apisRoadmap, blockm: blockM, aws, production };
const bank = RecallPlan.bank(sources);
const allTicked = {}; for (const q of bank) (allTicked[q.track] ||= {})[q.tick] = true;

test('every day follows its AI mode on all five roadmaps: guided, me first, or AI closed until the work is finished', () => {
  const seen = new Set();
  for (const [map, source] of Object.entries(sources)) for (const day of source.days) {
    const text = AiTutor.roadmapPrompt(day, map), rules = text.slice(text.indexOf('How to teach me:')), labels = day.blocks.filter(b => b.t === 'label').map(b => b.text);
    const has = re => labels.some(l => re.test(l)), learn = has(/^learn\b/i), build = has(/^build\b/i), graded = map === 'blockm' && has(/^Build — task work/);
    const name = `${map} ${day.label}`;
    const off = day.ai === 'off', practice = has(/^practice\b/i); seen.add(day.ai);
    // The theory: always explained by the chat, and a weak answer never passes.
    if (learn) assert.ok(rules.includes('Below 4, explain only the missing part in a new way and ask me again, up to three times'), name);
    if (learn) for (const part of ['what the simple version left out, and when the idea is wrong or a bad choice', 'in my own words, without notes']) assert.ok(rules.includes(part), `${name}: ${part}`);
    // The docs only where the work needs an exact fact, on every day with theory or a Build.
    assert.equal(/send me to the docs only where I need them: .*never for general ideas\. .*Go on only after I paste the sentence that answers it\./.test(rules), learn || build, name);
    assert.equal(rules.includes('what the smallest first step is'), off || (day.ai === 'try' && build && !graded), name);
    // The hands-on part.
    assert.equal(rules.includes('with AI closed: only the docs, logs, error messages and my own notes. Tell me to close this chat'), off, name);
    assert.equal(rules.includes('train me to check AI'), off, name);
    assert.equal(rules.includes('one hint per step'), !off && !(day.ai === 'try' && build), name);
    assert.equal(rules.includes('but I go first'), day.ai === 'try' && build && !graded, name);
    assert.equal(rules.includes('until I have shown you two real tries'), build && !graded && !off, name);
    if (off) { assert.ok(rules.includes('give no hint and no code') && !rules.includes('Practice tasks one at a time'), name); assert.ok(rules.includes(`do ${[build && 'the Build', practice && 'the Practice'].filter(Boolean).join(' and ')} with AI closed`), name); }
    if (graded) assert.ok(rules.includes('never give the solution, even if I ask'), name);
    if (graded && off) assert.ok(rules.includes('the same idea with other data') && !rules.includes("one part of today's work"), `${name}: not the learner's graded task`);
    assert.ok(rules.includes('If I say "next" but have not answered your question, ask it again.'), name);
  }
  assert.deepEqual([...seen].sort(), ['off', 'teach', 'try', undefined]);
});

test('a roadmap day opens with questions from finished days, and with none when nothing is ticked', () => {
  const day = aws.days.find(d => d.number === 9), warmup = RecallPlan.warmup(bank, allTicked, 'aws', 9);
  const text = AiTutor.roadmapPrompt(day, 'aws', warmup);
  assert.equal(warmup.length, 3);
  assert.match(text, /Warm-up questions, from days I have already finished:\n- \(Day 8\) .*\n- \(Day 6\) .*\n- \(Day 2\) /);
  assert.match(text, /1\. Start with the warm-up questions: ask them one at a time, and I answer from memory\./);
  assert.match(text, /2\. Then go through the Learn items/);
  assert.match(text, /Start with the first warm-up question\.$/);
  assert.equal(AiTutor.roadmapPrompt(day, 'aws', RecallPlan.warmup(bank, {}, 'aws', 9)), AiTutor.roadmapPrompt(day, 'aws'));
  assert.doesNotMatch(AiTutor.roadmapPrompt(day, 'aws'), /warm-up/i);
  // A question about graded work says so: the chat must not write that answer.
  assert.match(AiTutor.roadmapPrompt(blockMDay(19), 'blockm', RecallPlan.warmup(bank, allTicked, 'blockm', 19)), /- \(Day 18, about my own graded work\) /);
  // With the warm-up, every link still stays a safe length.
  for (const [map, source] of Object.entries(sources)) for (const d of source.days) {
    const { url } = AiTutor.roadmapLink(d, map, RecallPlan.warmup(bank, allTicked, map, d.number));
    assert.ok(url.length < LINK_LIMIT, `${map} ${d.label}: ${url.length}`);
  }
});

test('the prompt for Today\'s questions makes the chat an examiner: feedback, a score, and a result to paste back', () => {
  const graded = bank.find(q => q.graded), questions = [bank.find(q => q.id === 'aws:d5-24'), graded].map(q => ({ ...q, from: q.track === 'aws' ? 'AWS' : 'Data Warehouse', missed: '' }));
  const link = AiTutor.recallLink(questions, '2026-12-26');
  assert.deepEqual([link.id, link.name], ['chatgpt', 'Check me with ChatGPT']);
  assert.equal(decodeURIComponent(link.url.slice('https://chatgpt.com/?q='.length)), link.prompt);
  for (const part of ['check what I still remember', '- [aws:d5-24] (AWS, Day 5) ', `- [${graded.id}] (Data Warehouse, ${graded.label}, about my own graded work) `, 'no hint and no explanation before I have tried',
    'give me honest feedback: what was right, what was missing, what was wrong. Score it 1–5', 'explain the missing idea in simple words', 'Send me to an official docs page only when I missed an exact fact', "don't write the answer for me",
    'should take about 4 minutes', 'finish with my result in one code block', `LMS result 2026-12-26\naws:d5-24 = SCORE | WHAT I MISSED\n${graded.id} = SCORE | WHAT I MISSED`])
    assert.ok(link.prompt.includes(part), part);
  assert.doesNotMatch(link.prompt, /last time/i);
  assert.doesNotMatch(AiTutor.recallPrompt(questions.slice(0, 1), '2026-12-26'), /graded work/);
  // What was missed last time is checked again, without giving it away.
  const again = AiTutor.recallPrompt([{ ...questions[0], missed: 'the partition' }], '2026-12-26');
  assert.match(again, /\(Last time I missed: the partition\)/);
  assert.match(again, /check that part too, but don't mention it before I answer/);
  // The button copies this prompt, so the clipboard may hold it when "Paste the result" is pressed: it is not a result.
  assert.deepEqual(RecallPlan.parseResult(link.prompt).scores, {});
});
