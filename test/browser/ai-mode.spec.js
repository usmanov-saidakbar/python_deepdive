// Each roadmap day says how much AI may help (public/ai-mode.js): on its page and on Today's card. The ChatGPT prompt follows it.
const { test, expect, currentEmail } = require('./account-fixture');
const prompt = async link => decodeURIComponent((await link.getAttribute('href')).split('?q=')[1]);

test('a roadmap page shows the day\'s AI mode, what to do when stuck, and the AI-closed days in a tracker', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/aws.html#day-1');
  const mode = page.locator('#roadmap-day .ai-mode');
  await expect(mode).toContainText('AI teaches.');
  await mode.locator('summary', { hasText: 'Stuck?' }).click();
  await expect(mode.locator('[data-help="stuck"] li')).toHaveCount(7);
  // Ticking a line draws the day again: the list stays open.
  await page.locator('#roadmap-day .check-item input').first().check();
  await expect(mode.locator('[data-help="stuck"] li').first()).toBeVisible();
  await expect(mode.locator('[data-help="start"] li').first()).toBeHidden();
  await mode.locator('summary', { hasText: "Don't know where to start?" }).click();
  await expect(mode.locator('[data-help="start"] li').first()).toBeVisible();

  await page.goto('/aws.html#day-11');
  await expect(mode).toContainText('AI closed. Do the Build and the Practice without ChatGPT, Claude or Copilot.');
  const text = await prompt(page.locator('#roadmap-day .ai-chatgpt'));
  expect(text).toContain('Tell me to close this chat and to come back with the finished work.');
  await page.goto('/aws.html#day-0');
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 0');
  await expect(mode).toHaveCount(0);

  await page.locator('#roadmap-tabs .tab', { hasText: 'Trackers' }).click();
  await expect(page.locator('#roadmap-day')).toContainText('Work without AI 0/8');
  await page.locator('#roadmap-tabs .tab', { hasText: 'Overview' }).click();
  await expect(page.locator('#roadmap-day')).toContainText('Learn to work without AI');
  expect(errors).toEqual([]);
});

test('Today shows the mode of its roadmap day and asks for the daily problems without AI, also on a phone', async ({ page, request }) => {
  const email = await currentEmail(request), aws = require('../../data/aws-roadmap.json');
  // Setup is done, so Day 1 is next.
  const checked = Object.fromEntries(aws.days[0].blocks.flatMap(b => b.t === 'list' ? b.items.map(i => [i.id, true]) : []));
  expect((await request.put(`/api/aws-roadmap-progress/${email}`, { data: { checked, notes: {} } })).ok()).toBe(true);
  await page.goto('/preparation.html');
  await expect(page.locator('#daily-plan .aws-card .ai-mode')).toContainText('AI teaches.');
  await expect(page.locator('#daily-plan .solve-rule')).toContainText('Try each one alone for 25 minutes');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of ['/preparation.html', '/production.html#day-4']) {
    await page.goto(url);
    await expect(page.locator('.ai-mode').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(390);
  }
});
