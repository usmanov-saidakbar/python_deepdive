// The Databricks page: the 2-week roadmap (data/databricks-roadmap.json) opens first, next to the video lessons.
// Ticks and notes are saved per account under /api/databricks-roadmap-progress, apart from the lessons' progress.
const { test, expect, currentEmail } = require('./account-fixture');

test('the Databricks page opens on the roadmap and saves ticks and notes to the account', async ({ page, request }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const email = await currentEmail(request);
  await page.goto('/databricks.html');
  await expect(page.locator('#roadmap-view')).toBeVisible();
  await expect(page.locator('#lessons-view')).toBeHidden();
  // Overview, Day 0 to Day 15, Trackers.
  await expect(page.locator('#roadmap-tabs .tab')).toHaveCount(18);
  // Day 1 is the video course itself; its link switches to the Video lessons view.
  await page.getByRole('button', { name: 'Day 1', exact: true }).click();
  await expect(page.locator('#roadmap-day h2')).toContainText('Finish the Databricks course');
  await page.locator('#roadmap-day a[href="#lessons"]').click();
  await expect(page.locator('#lessons-view')).toBeVisible();
  await page.getByRole('button', { name: '2-week roadmap' }).click();
  await expect(page.locator('#roadmap-day')).toContainText('What you will build');

  await page.getByRole('button', { name: 'Day 4', exact: true }).click();
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 4');
  await page.locator('#roadmap-day .check-item input').nth(0).check();
  await page.locator('#roadmap-day textarea.notes').fill('The log is the source of truth');
  await expect.poll(async () => {
    const saved = await (await request.get(`/api/databricks-roadmap-progress/${email}`)).json();
    // Day 4 is saved under its stable key d3, which it had before the course day was added.
    return [!!(saved.checked || {})['d3-1'], (saved.notes || {})['day-3']];
  }).toEqual([true, 'The log is the source of truth']);
  // The lessons' own progress map is separate.
  expect(await (await request.get(`/api/databricks-progress/${email}`)).json()).toEqual({});

  await page.reload();
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 4');
  await expect(page.locator('#roadmap-day .check-item.done')).toHaveCount(1);
  await expect(page.locator('#roadmap-day textarea.notes')).toHaveValue('The log is the source of truth');

  await page.getByRole('button', { name: 'Trackers' }).click();
  await page.locator('#roadmap-day .check-item .link-btn', { hasText: 'Day 7' }).first().click();
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 7');

  await page.getByRole('button', { name: 'Video lessons' }).click();
  await expect(page).toHaveURL(/#lessons$/);
  await expect(page.locator('#lessons-view')).toBeVisible();
  await expect(page.locator('#roadmap-view')).toBeHidden();
  expect(errors).toEqual([]);
});
