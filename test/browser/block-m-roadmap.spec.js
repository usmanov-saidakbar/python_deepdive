// The Data Warehouse page: the one-month plan for the data warehouse module of the Innowise course (Block M in its
// LMS; data/block-m-roadmap.json), Day 0 to
// Day 30. LMS checklist questions show in red, word for word; graded task texts show as grey quotes with no
// checkboxes. Ticks and notes are saved per account under /api/block-m-roadmap-progress.
const { test, expect, currentEmail } = require('./account-fixture');

test('the Data Warehouse page shows red LMS questions and word-for-word task quotes, and saves ticks and notes', async ({ page, request }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const email = await currentEmail(request);
  // The old address still works.
  await page.goto('/block-m.html');
  await expect(page).toHaveURL(/\/data-warehouse\.html$/);
  await expect(page.locator('#roadmap-view')).toBeVisible();
  await expect(page.locator('h1')).toHaveText('Data Warehouse: Databases, Snowflake, Data Modeling and dbt');
  // Overview, Day 0 to Day 30, Trackers.
  await expect(page.locator('#roadmap-tabs .tab')).toHaveCount(33);
  await expect(page.getByRole('link', { name: 'Data Warehouse' }).first()).toHaveAttribute('aria-current', 'page');

  await page.getByRole('button', { name: 'Day 1', exact: true }).click();
  const red = page.locator('#roadmap-day .list.rm-checklist');
  await expect(red.first().locator('.check-text').first()).toHaveText('1.1.1. What is the fundamental difference between SQL and NoSQL architectures?');
  const colors = await page.evaluate(() => {
    const color = sel => getComputedStyle(document.querySelector(sel)).color;
    return [color('#roadmap-day .rm-checklist .check-text'), color('#roadmap-day .list:not(.rm-checklist) .check-text')];
  });
  expect(colors[0]).not.toBe(colors[1]);

  await page.getByRole('button', { name: 'Day 19', exact: true }).click();
  const quote = page.locator('#roadmap-day blockquote.rm-quote');
  await expect(quote).toContainText('Determine if it is possible to replace following code with a kind of cycle in SQL procedure.');
  await expect(quote.locator('p', { hasText: 'call test_2(' })).toHaveCount(20);
  await expect(quote.locator('input')).toHaveCount(0);
  // Two ChatGPT buttons: Learn (the theory) and Do (the hands-on part); on a graded day neither gives the solution.
  const prompt = async name => decodeURIComponent((await page.getByRole('link', { name }).getAttribute('href')).split('?q=')[1]);
  await expect(page.locator('#roadmap-day .ai-actions .ai-btn')).toHaveText(['Learn with ChatGPT', 'Do with ChatGPT']);
  expect(await prompt(/^Learn with ChatGPT/)).toContain("never write the task's solution, even if I ask.");
  expect(await prompt(/^Do with ChatGPT/)).toContain('This is graded work: never give the solution, even if I ask.');

  // Nested LMS lines keep their spaces.
  await page.getByRole('button', { name: 'Day 22', exact: true }).click();
  const nested = page.locator('#roadmap-day blockquote.rm-quote p', { hasText: 'clarify it' });
  expect(await nested.evaluate(p => [p.textContent, getComputedStyle(p).whiteSpace])).toEqual(['   1. clarify it', 'pre-wrap']);

  await page.getByRole('button', { name: 'Day 3', exact: true }).click();
  await page.locator('#roadmap-day .check-item input').nth(0).check();
  await page.locator('#roadmap-day textarea.notes').fill('Dirty read: I saw it in session 2');
  await expect.poll(async () => {
    const saved = await (await request.get(`/api/block-m-roadmap-progress/${email}`)).json();
    return [!!(saved.checked || {})['d3-1'], (saved.notes || {})['day-3']];
  }).toEqual([true, 'Dirty read: I saw it in session 2']);
  expect(await (await request.get(`/api/apis-roadmap-progress/${email}`)).json()).toEqual({});
  await page.reload();
  await expect(page.locator('#roadmap-day h2')).toContainText('Day 3');
  await expect(page.locator('#roadmap-day .check-item.done')).toHaveCount(1);

  await page.getByRole('button', { name: 'Trackers' }).click();
  await expect(page.locator('#roadmap-day')).toContainText('Data Modeling theory - Data Vault & Anchor [OPTIONAL TASK]');
  expect(errors).toEqual([]);
});

test('the Data Warehouse page fits a phone: six items in the bottom bar and no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/data-warehouse.html');
  await page.getByRole('button', { name: 'Day 27', exact: true }).click();
  await expect(page.locator('.mobile-navigation a')).toHaveCount(6);
  await expect(page.locator('.mobile-navigation a.active')).toHaveText('Warehouse');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
