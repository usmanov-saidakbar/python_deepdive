// "Remember" on Today: five questions a day on what was already learned, only from lines ticked on the roadmap pages
// (public/recall-plan.js), checked by ChatGPT, whose scores are pasted back; and the warm-up of the roadmap pages' Learn with ChatGPT prompt.
const { test, expect, currentEmail } = require('./account-fixture');
const RecallPlan = require('../../public/recall-plan');
const sources = { aws: require('../../data/aws-roadmap.json'), blockm: require('../../data/block-m-roadmap.json') };
const bank = RecallPlan.bank(sources);
const prompt = async link => decodeURIComponent((await link.getAttribute('href')).split('?q=')[1]);
// Every line of a roadmap's Days 0 to n, as if they were all ticked on its page.
const ticks = (track, n) => Object.fromEntries(sources[track].days.filter(d => d.number <= n)
  .flatMap(d => d.blocks.flatMap(b => b.t === 'list' ? b.items.map(i => i.id) : b.id ? [b.id] : [])).map(id => [id, true]));
async function learned(request, email, days) {
  const pages = { aws: 'aws', blockm: 'block-m' };
  for (const [track, n] of Object.entries(days)) expect((await request.put(`/api/${pages[track]}-roadmap-progress/${email}`, { data: { checked: ticks(track, n), notes: {} } })).ok()).toBe(true);
}
const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };

test('a new learner gets no questions: nothing has been learned yet', async ({ page }) => {
  await page.goto('/preparation.html');
  await expect(page.locator('#daily-plan .aws-card')).toBeVisible();
  await expect(page.locator('.recall-card')).toHaveCount(0);
  expect(await prompt(page.locator('#daily-plan .aws-card .ai-chatgpt'))).not.toMatch(/warm-up/i);
});

test('ChatGPT checks the answers: its pasted scores are saved with what was missed and decide when each question returns', async ({ page, request, context }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const email = await currentEmail(request);
  await learned(request, email, { aws: 8, blockm: 2 });
  await page.goto('/preparation.html');
  const rows = page.locator('.recall-row');
  await expect(rows).toHaveCount(5);
  await expect(page.locator('#daily-plan h2').first()).toHaveText('Remember');
  const asked = await rows.evaluateAll(list => list.map(r => r.dataset.questionId));
  const finished = new Set(bank.filter(q => (q.track === 'aws' && q.number <= 8) || (q.track === 'blockm' && q.number <= 2)).map(q => q.id));
  expect(asked.filter(id => !finished.has(id))).toEqual([]);
  expect(new Set(asked.map(id => id.split(':')[0]))).toEqual(new Set(['aws', 'blockm']));

  // The examiner's prompt has the same five questions, and today's lesson warms up with others.
  const button = page.locator('.recall-card .ai-chatgpt');
  await expect(button).toHaveText('Check me with ChatGPT');
  const exam = await prompt(button);
  const lesson = await prompt(page.locator('#daily-plan .blockm-card .ai-chatgpt'));
  const plain = id => bank.find(q => q.id === id).text.replace(/\*\*/g, '');
  for (const id of asked) { expect(exam).toContain(`[${id}]`); expect(exam).toContain(plain(id)); expect(lesson).not.toContain(plain(id)); }
  expect(lesson).toContain('Start with the first warm-up question.');

  // The button copied the prompt: pasting that is not a result, and the paste box opens instead.
  const copy = text => page.evaluate(t => navigator.clipboard.writeText(t), text);
  const paste = page.getByRole('button', { name: 'Paste the result' });
  await copy(exam); await paste.click();
  await expect(page.locator('.recall-note')).toContainText('No result found');
  await expect(page.locator('.recall-paste textarea')).toBeFocused();

  const ring = page.locator('#today-progress .ring');
  const before = Number((await ring.innerText()).split('/')[0]);
  await copy(`LMS result ${today()}\n${asked[0]} = 2 | <b>the price</b>\n${asked[1]} = 3 | the default\n${asked[2]} = 5 | nothing`); await paste.click();
  await expect(page.locator('.recall-note')).toHaveText('Saved 3 scores from ChatGPT.');
  await expect(rows.nth(0)).toContainText('2/5');
  await expect(rows.nth(0)).toContainText('Missed: <b>the price</b>');
  await expect(rows.nth(2)).toContainText('5/5');
  await expect(page.locator('.recall-missed')).toHaveCount(2);
  // Two are left: the prompt asks only those, and the box takes a result typed or pasted by hand.
  const rest = await prompt(button);
  expect(rest).not.toContain(`[${asked[0]}]`); expect(rest).toContain(`[${asked[3]}]`);
  await copy('something else'); await paste.click();
  await page.locator('.recall-paste textarea').fill(`LMS result ${today()}\n${asked[3]} = 4 | nothing\n${asked[4]} = 1 | all of it`);
  await expect(rows.nth(4)).toContainText('1/5');
  await expect(ring).toHaveText(new RegExp(`^${before + 1}/`));
  await expect(button).toHaveCount(0);
  await expect.poll(async () => {
    const saved = (await (await request.get(`/api/leetcode-progress/${email}`)).json()).recall;
    return [asked.map(id => saved?.answers?.[id]?.[today()]), saved?.missed?.[asked[0]]];
  }).toEqual([[2, 3, 5, 4, 1], '<b>the price</b>']);
  await page.reload();
  await expect(rows).toHaveCount(5);
  expect(await rows.evaluateAll(list => list.map(r => r.dataset.questionId))).toEqual(asked);
  await expect(rows.nth(1)).toContainText('3/5');

  await page.getByRole('button', { name: '5 more questions' }).click();
  await expect(rows).toHaveCount(10);
  await page.locator('#day-switch button', { hasText: 'Tomorrow' }).click();
  await expect(page.locator('.recall-card')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('without ChatGPT the learner can rate alone, change a rating and take it back; a blocked clipboard opens the box', async ({ page, request }) => {
  const email = await currentEmail(request);
  await learned(request, email, { aws: 8 });
  await page.addInitScript(() => { navigator.clipboard.readText = () => Promise.reject(new Error('blocked')); });
  await page.goto('/preparation.html');
  const first = page.locator('.recall-row').first();
  await expect(first).toBeVisible();
  await expect(first.getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Paste the result' }).click();
  await expect(page.locator('.recall-paste textarea')).toBeFocused();
  await page.getByRole('button', { name: 'No ChatGPT? Rate yourself' }).click();
  await first.getByRole('button', { name: 'Forgot' }).click();
  await expect(first).toContainText('Comes back');
  await expect(first.getByRole('button', { name: 'Forgot' })).toBeFocused();
  await first.getByRole('button', { name: 'Knew it' }).click();
  await expect(first.getByRole('button', { name: 'Knew it' })).toHaveAttribute('aria-pressed', 'true');
  await first.getByRole('button', { name: 'Knew it' }).click();
  await expect(first).not.toContainText('Comes back');
  await expect.poll(async () => Object.keys((await (await request.get(`/api/leetcode-progress/${email}`)).json()).recall?.answers || {}).length).toBe(0);
});

test('a page whose ticks fail to load does not change today\'s questions', async ({ page, request }) => {
  const email = await currentEmail(request);
  await learned(request, email, { aws: 3 });
  await page.goto('/preparation.html');
  await expect(page.locator('.recall-row')).toHaveCount(5);
  const saved = async () => (await (await request.get(`/api/leetcode-progress/${email}`)).json()).recall?.days?.[today()];
  await expect.poll(async () => Object.keys(await saved() || {}).length).toBe(5);
  const list = await saved();
  await page.route('**/api/aws-roadmap-progress/**', r => r.fulfill({ status: 500, body: '{}' }));
  await page.reload();
  await expect(page.locator('#daily-plan .plan-section').first()).toBeVisible();
  await expect(page.locator('.recall-card')).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(await saved()).toEqual(list);
});

test('a roadmap page\'s Learn with ChatGPT asks about its ticked days, and forgets a question when its line is unticked', async ({ page, request }) => {
  const email = await currentEmail(request);
  await learned(request, email, { aws: 1 });
  await page.goto('/aws.html#day-2');
  const link = page.locator('#roadmap-day .ai-chatgpt');
  await expect(link).toBeVisible();
  expect(await prompt(link)).toMatch(/Warm-up questions, from days I have already finished:\n- \(Day 1\) /);
  expect(await prompt(link)).toContain('send me to the docs only where I need them');
  // Day 0 has no questions, so without Day 1's "Check yourself" ticks nothing is left to ask on Day 2.
  await page.goto('/aws.html#day-1');
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 1');
  for (const q of bank.filter(q => q.dayKey === 'aws:d1')) await page.locator('#roadmap-day .check-item', { hasText: q.text.replace(/`/g, '') }).locator('input').uncheck();
  await page.locator('#roadmap-tabs .tab', { hasText: 'Day 2' }).first().click();
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 2');
  expect(await prompt(link)).not.toMatch(/warm-up/i);
});

test('on a phone the questions fit and the rating buttons are easy to press', async ({ page, request }) => {
  await learned(request, await currentEmail(request), { aws: 8, blockm: 3 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/preparation.html');
  await expect(page.locator('.recall-row')).toHaveCount(5);
  await page.getByRole('button', { name: 'No ChatGPT? Rate yourself' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const heights = await page.locator('.recall-rate button').evaluateAll(list => list.map(b => b.getBoundingClientRect().height));
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
});
