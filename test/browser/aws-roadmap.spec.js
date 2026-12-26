// The AWS page (data/aws-roadmap.json): the basics of every tool in Days 1 to 8, then each tool in depth, then a
// capstone. Every study day is Learn, a Build job ticket, Practice without steps, and Check yourself. Ticks and notes
// are saved per account under /api/aws-roadmap-progress.
const { test, expect, currentEmail } = require('./account-fixture');
const roadmap = require('../../data/aws-roadmap.json');

test('the AWS page shows every day with its practice part, offers the shop files, and saves ticks and notes', async ({ page, request }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const email = await currentEmail(request);
  await page.goto('/aws.html');
  await expect(page.locator('h1')).toHaveText('AWS Data Engineering');
  await expect(page.locator('#roadmap-tabs .tab')).toHaveCount(roadmap.days.length + 2); // Overview and Trackers
  await expect(page.getByRole('link', { name: 'AWS', exact: true }).first()).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#roadmap-day')).toContainText('What you know after the first 8 days');

  // The shop database's files download from this site.
  const file = page.locator('#roadmap-day a[download]').first();
  await expect(file).toHaveAttribute('href', '/downloads/aws-lab/shop_schema.sql');
  expect((await request.get('/downloads/aws-lab/shop_schema.sql')).ok()).toBe(true);
  expect((await request.get('/downloads/aws-lab/shop_generator.py')).ok()).toBe(true);

  await page.goto('/aws.html#day-6');
  await expect(page.locator('#roadmap-day h2')).toHaveText('Day 6: Change data capture and AWS DMS');
  await expect(page.locator('#roadmap-day .day-meta')).toContainText('Stage 1:');
  for (const name of [/^Learn — about/, /^Build — job task/, /^Practice — on your own/, /^Check yourself$/]) await expect(page.locator('#roadmap-day h4').filter({ hasText: name })).toHaveCount(1);
  await expect(page.locator('#roadmap-day')).not.toContainText('](');

  await page.locator('#roadmap-day .check-item input').nth(0).check();
  await page.locator('#roadmap-day textarea.notes').fill('A stopped slot keeps the WAL');
  await expect.poll(async () => {
    const saved = await (await request.get(`/api/aws-roadmap-progress/${email}`)).json();
    return [!!(saved.checked || {})['d6-1'], (saved.notes || {})['day-6']];
  }).toEqual([true, 'A stopped slot keeps the WAL']);
  expect(await (await request.get(`/api/apis-roadmap-progress/${email}`)).json()).toEqual({});
  await page.reload();
  await expect(page.locator('#roadmap-day .check-item.done')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('each Learn topic opens the points it must cover, and they are not tasks', async ({ page }) => {
  await page.goto('/aws.html#day-4');
  const day = roadmap.days.find(d => d.number === 4), topic = page.locator('#roadmap-day .check-item').first();
  const counted = await page.locator('#roadmap-day .progress-text').first().textContent();
  await expect(page.locator('#roadmap-day .rm-must')).toHaveCount(day.blocks.flatMap(b => b.items || []).filter(i => i.must).length);
  const points = topic.locator('.rm-must li');
  await expect(points.first()).toBeHidden();
  await topic.locator('summary').click();
  await expect(points).toHaveCount(day.blocks.find(b => b.t === 'list').items[0].must.length);
  await expect(points.first()).toBeVisible();
  await expect(topic.locator('input')).not.toBeChecked(); // opening the list ticks nothing
  // The list is under the topic, not beside it, so neither text is squeezed.
  const [line, list] = [await topic.locator('.check-text').boundingBox(), await topic.locator('.rm-must').boundingBox()];
  expect(list.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
  expect(await page.locator('#roadmap-day .progress-text').first().textContent()).toBe(counted);
  // A tick draws the day again; the list stays open.
  await topic.locator('input').check();
  await expect(points.first()).toBeVisible();
  const last = page.locator('#roadmap-day .rm-must').last();
  await last.locator('summary').click();
  await expect(last.locator('li').last()).toContainText('Find in the docs: how old must a snapshot be');
  await expect(last.locator('li').last().locator('a')).toHaveAttribute('href', /vacuum-statement/);
  // The prompt behind the button carries the same points.
  const prompt = new URL(await page.locator('.ai-chatgpt').getAttribute('href')).searchParams.get('q');
  expect(prompt).toContain('  + The catalog keeps one pointer');
});

test('the AWS page fits a phone: seven items in the bottom bar and no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/aws.html#day-7');
  await expect(page.locator('.mobile-navigation a')).toHaveCount(7);
  await expect(page.locator('.mobile-navigation a.active')).toHaveText('AWS');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // No label is cut, wraps or runs into the next one.
  expect(await page.evaluate(() => new Set([...document.querySelectorAll('.mobile-navigation a')].map(a => a.offsetHeight)).size)).toBe(1);
  expect(await page.locator('.mobile-navigation a').first().evaluate(a => a.offsetHeight)).toBeLessThan(60);
  const overlaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.mobile-navigation a span')].map(s => { const r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect(); });
    return boxes.slice(1).filter((b, i) => b.left < boxes[i].right + 1).length + boxes.filter(b => b.left < 0 || b.right > innerWidth).length;
  });
  expect(overlaps).toBe(0);
});
