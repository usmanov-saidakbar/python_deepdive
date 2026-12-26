// How much AI may help on each roadmap day (public/ai-mode.js, `ai` in the roadmap JSON files). The help must shrink:
// a learner who finishes the track has built more and more days with AI closed.
const test = require('node:test');
const assert = require('node:assert/strict');
const AiMode = require('../public/ai-mode');
const TrackPlan = require('../public/track-plan');
const sources = {
  aws: require('../data/aws-roadmap.json'), blockm: require('../data/block-m-roadmap.json'), production: require('../data/production-roadmap.json'),
  databricks: require('../data/databricks-roadmap.json'), apis: require('../data/apis-roadmap.json'),
};
const numbers = text => (text.match(/\d+(?:–\d+)?/g) || []).flatMap(r => { const [a, b = a] = r.split('–').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); });

test('every study day has a mode with its texts, and the setup days have none', () => {
  for (const [track, source] of Object.entries(sources)) for (const day of source.days) {
    const mode = AiMode.of(day);
    if (!day.number) { assert.equal(day.ai, undefined); assert.equal(mode, null); continue; }
    assert.ok(mode && AiMode.NAMES[mode.id] === mode.name && mode.text.length > 40, `${track} ${day.label}`);
    if (mode.id === 'off') assert.match(mode.text, /^Do the (Build|Practice|Build and the Practice) without ChatGPT/, `${track} ${day.label}`);
  }
  assert.equal(AiMode.of({ ai: 'sometimes' }), null);
  assert.ok(AiMode.STUCK.length >= 6 && /45 minutes/.test(AiMode.STUCK.at(-1)), 'the way out comes last');
});

test('the overview and the tracker of a roadmap name exactly its AI-closed days', () => {
  for (const [track, source] of Object.entries(sources)) {
    const closed = source.days.filter(d => d.ai === 'off');
    const section = source.overview.find(s => s.heading === 'Learn to work without AI');
    const line = section.blocks.flatMap(b => b.items || []).map(i => i.text).find(t => t.startsWith('**AI closed'));
    assert.deepEqual(numbers(line.match(/\(Days ([^)]+)\)/)[1]), closed.map(d => d.number), track);
    const tracker = source.trackers.at(-1);
    assert.equal(tracker.title, 'Work without AI');
    assert.deepEqual(tracker.items.map(i => [i.text, i.when]), closed.map(d => [d.title, d.label]), track);
  }
});

test('along the track AI helps less and less, and the last day of every roadmap but the AWS interviews has AI closed', () => {
  const plan = TrackPlan.build(sources), modes = plan.days.map(d => sources[d.track]?.days.find(x => `${d.track}:${x.key}` === d.key)?.ai).filter(Boolean);
  const share = (from, to, id) => { const part = modes.slice(Math.floor(modes.length * from), Math.floor(modes.length * to)); return part.filter(m => m === id).length / part.length; };
  assert.ok(share(0, 1 / 3, 'off') < share(1 / 3, 2 / 3, 'off') && share(1 / 3, 2 / 3, 'off') < share(2 / 3, 1, 'off'), 'more AI-closed days in each third');
  assert.ok(share(2 / 3, 1, 'off') >= 0.4);
  assert.equal(share(1 / 3, 1, 'teach'), 0, 'AI teaches only at the start');
  assert.equal(modes[0], 'teach');
  for (const [track, source] of Object.entries(sources)) assert.equal(source.days.at(-1).ai, track === 'aws' ? 'try' : 'off', track);
  // The three capstone days of AWS and Production are built alone.
  for (const [track, days] of [['aws', [25, 26, 27]], ['production', [15, 16, 17]]]) for (const n of days) assert.equal(sources[track].days.find(d => d.number === n).ai, 'off', `${track} Day ${n}`);
});
