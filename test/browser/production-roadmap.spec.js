// The Production page (data/production-roadmap.json): Airflow, ClickHouse, streaming, quality, Kubernetes and a migration,
// all in Docker, then a capstone and a mock interview. Ticks and notes are saved per account under
// /api/production-roadmap-progress. On phones Settings is a gear in the top bar, because the bottom bar is full.
const { test, expect, currentEmail } = require('./account-fixture');
const roadmap = require('../../data/production-roadmap.json');

test('the Production page shows every day, offers the lab files, and saves ticks and notes', async ({ page, request }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const email = await currentEmail(request);
  await page.goto('/production.html');
  await expect(page.locator('h1')).toHaveText('Production Data Engineering');
  await expect(page.locator('#roadmap-tabs .tab')).toHaveCount(roadmap.days.length + 2); // Overview and Trackers
  await expect(page.getByRole('link', { name: 'Production', exact: true }).first()).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#roadmap-day')).toContainText('What the job posts ask, and where you learn it');

  await page.goto('/production.html#day-0');
  await expect(page.locator('#roadmap-day a[download]').first()).toHaveAttribute('href', '/downloads/production-lab/compose.yml');
  for (const file of ['compose.yml', 'airflow.Dockerfile', 'spark-defaults.conf', 'clicks_generator.py', 'legacy_dwh.sql', 'clickhouse-cluster.yml']) {
    expect((await request.get('/downloads/production-lab/' + file)).ok(), file).toBe(true);
  }

  await page.goto('/production.html#day-6');
  await expect(page.locator('#roadmap-day h2')).toHaveText('Day 6: Loads that stay right: engines, views and retries');
  await expect(page.locator('#roadmap-day .day-meta')).toContainText('Stage 2:');
  for (const name of [/^Learn — about/, /^Build — job task/, /^Practice — on your own/, /^Check yourself$/]) await expect(page.locator('#roadmap-day h4').filter({ hasText: name })).toHaveCount(1);
  await expect(page.locator('#roadmap-day')).not.toContainText('](');

  await page.locator('#roadmap-day .check-item input').nth(0).check();
  await page.locator('#roadmap-day textarea.notes').fill('A view sees the insert, not the table');
  await expect.poll(async () => {
    const saved = await (await request.get(`/api/production-roadmap-progress/${email}`)).json();
    return [!!(saved.checked || {})['d6-1'], (saved.notes || {})['day-6']];
  }).toEqual([true, 'A view sees the insert, not the table']);
  expect(await (await request.get(`/api/aws-roadmap-progress/${email}`)).json()).toEqual({});
  await page.reload();
  await expect(page.locator('#roadmap-day .check-item.done')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('on a phone the page fits, the seven study pages are in the bottom bar and Settings is in the top bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/production.html#day-7');
  await expect(page.locator('.mobile-navigation a')).toHaveText(['Today', 'Exercises', 'AWS', 'Warehouse', 'Production', 'Databricks', 'APIs']);
  await expect(page.locator('.mobile-navigation a.active')).toHaveText('Production');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const overlaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.mobile-navigation a span')].map(s => { const r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect(); });
    return boxes.slice(1).filter((b, i) => b.left < boxes[i].right + 1).length + boxes.filter(b => b.left < 0 || b.right > innerWidth).length;
  });
  expect(overlaps).toBe(0);
  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.locator('[data-panel="settings"]')).toBeVisible();
});

test('after Zillacode, Today plans the Production roadmap and its card opens the right day', async ({ page, request }) => {
  const email = await currentEmail(request);
  const track = require('../../public/track-plan');
  const plan = track.build({ aws: require('../../data/aws-roadmap.json'), blockm: require('../../data/block-m-roadmap.json'), spark: require('../../data/roadmap.json'), zillacode: require('../../data/zillacode-problems.json'), production: roadmap });
  const checked = {};
  for (const day of plan.days) if (day.track !== 'production') track.markDone(checked, day, { done: true, on: '2026-12-01' });
  const url = `/api/leetcode-progress/${email}`, saved = await (await request.get(url)).json();
  expect((await request.put(url, { data: { ...saved, routines: {}, checked: { ...saved.checked, ...checked } } })).ok()).toBe(true);
  await page.goto('/preparation.html');
  const card = page.locator('#daily-plan .production-card');
  await expect(card).toContainText('Set up the platform');
  await expect(card.locator('a.button-primary')).toHaveAttribute('href', '/production.html#day-0');
});
