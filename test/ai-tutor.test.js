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
