// The problem-set player (/workspace.html?set=…): the set's own documents first, then each task like a
// LeetCode problem page, solved and checked inside the site. Python (Pyodide) and PostgreSQL (PGlite)
// load from cdn.jsdelivr.net, so those tests use a context without the suite's X-LMS-Request header.
const { test, expect, currentEmail, regularPlan } = require('./account-fixture');
const fs = require('fs');
const path = require('path');

const online = test.extend({
  cdnPage: async ({ browser, context, request }, use, testInfo) => {
    const ok = await request.get('https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide-lock.json').then(r => r.ok()).catch(() => false);
    testInfo.skip(!ok, 'The online runtimes load from cdn.jsdelivr.net, which is unreachable');
    testInfo.setTimeout(240000);
    const plain = await browser.newContext({ baseURL: testInfo.project.use.baseURL, timezoneId: 'Asia/Samarkand', extraHTTPHeaders: {} });
    await plain.addCookies(await context.cookies());
    await regularPlan(plain);
    await use(await plain.newPage());
    await plain.close();
  },
});
// Python with pandas needs ~400 MB in a tab; on a machine short of memory Chrome can drop the tab
// (the page just closes, with no crash event). One retry tells that apart from a real failure.
online.describe.configure({ retries: 1 });
const verdict = page => page.locator('.ps-verdict');
const check = (page, name) => page.locator('.ps-results li').filter({ has: page.locator('strong', { hasText: name }) });

test('ShipFast opens with README, DATASET.md and TASKS.md, then gives the ten tasks one by one', async ({ page, request }) => {
  const set = await (await request.get('/api/problem-sets/shipfast-week2')).json();
  expect((await request.get('/api/problem-sets/nope')).status()).toBe(404);
  await page.goto('/workspace.html?set=shipfast-week2');
  await expect(page.locator('#ws-title')).toHaveText('ShipFast Week 2: Python for Data Engineering');
  const docs = page.locator('.ps-docs');
  await expect(docs.getByRole('tab')).toHaveText(['README.md', 'DATASET.md', 'TASKS.md']);
  await expect(docs.getByRole('tab', { name: 'README.md' })).toHaveAttribute('aria-selected', 'true');
  await expect(docs.locator('.ps-tabbody')).toContainText('ShipFast is a delivery aggregator');
  await docs.getByRole('tab', { name: 'DATASET.md' }).click();
  await expect(docs.locator('.ps-tabbody')).toContainText('Tashkent time (UTC+5, no daylight saving)');
  await expect(page.locator('.ps-steps a')).toHaveCount(11);
  for (const [i, t] of set.tasks.entries()) await expect(page.locator('.ps-steps a').nth(i + 1)).toContainText(t.code);
  await expect(page.locator('.ps-task-list li')).toHaveCount(10);
  // One task: its text on the left (with the documents a tab away), its file in the editor.
  await page.getByRole('link', { name: 'Start with T1 →' }).click();
  await expect(page).toHaveURL(/\?set=shipfast-week2&task=t1$/);
  await page.locator('.ps-steps a', { hasText: 'T4' }).click();
  await expect(page).toHaveURL(/task=t4$/);
  await expect(page.locator('.ps-task-head h2')).toHaveText('clean_shipments');
  await expect(page.locator('.ps-left .ps-part h3').first()).toContainText('T4 · clean_shipments');
  await expect(page.locator('.ps-files [aria-selected="true"]')).toHaveText('cleaning.py ●');
  await expect(page.locator('.ps-right .ps-code')).toHaveValue(set.files.find(f => f.name === 'shipfast/cleaning.py').starter);
  await page.locator('.ps-left').getByRole('tab', { name: 'TASKS.md' }).click();
  await expect(page.locator('.ps-left .ps-tabbody')).toContainText('Week 2 tasks · 100 points');
  // Edits are kept per file, across tasks and reloads.
  await page.locator('.ps-right .ps-code').fill('# my cleaning\n');
  await page.locator('.ps-pager').getByRole('link', { name: 'T5 →' }).click();
  await expect(page.locator('.ps-files [aria-selected="true"]')).toHaveText('events.py ●');
  await page.locator('.ps-files').getByRole('tab', { name: 'cleaning.py' }).click();
  await expect(page.locator('.ps-right .ps-code')).toHaveValue('# my cleaning\n');
  await page.goBack();
  await expect(page).toHaveURL(/task=t4$/);
  await expect(page.locator('.ps-right .ps-code')).toHaveValue('# my cleaning\n');
  // T9 says up front that the upsert is tested on your computer.
  await page.goto('/workspace.html?set=shipfast-week2&task=t9');
  await expect(page.locator('.ps-left .ps-note')).toContainText('there is none in a browser');
});

test('a ShipFast task done in the player is ticked on Today', async ({ page, request }) => {
  await page.goto('/workspace.html?set=shipfast-week2&task=t9');
  await expect(page.locator('.ps-split')).toBeVisible();
  await page.evaluate(async () => { ps.today = await loadToday(); await tickToday(ps.set.tasks.find(t => t.id === 't9')); renderStepper(); });
  await expect(page.locator('.ps-steps a.is-done')).toHaveText(/T9/);
  const record = await (await request.get(`/api/leetcode-progress/${await currentEmail(request)}`)).json();
  expect(record.checked['deadline:shipfast-week2:t9']).toEqual({ done: true, on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) });
});

test('every interview set opens as a problem set, and old links land on the right task', async ({ page, request }) => {
  const { sets } = await (await request.get('/api/problem-sets')).json();
  const { sets: questions } = await (await request.get('/api/interview-questions')).json();
  expect(sets.map(s => s.id)).toEqual(['shipfast-week2', ...questions.map(s => s.id)]);
  await page.goto('/workspace.html?q=real%3Anorthbank-stage1%3AT7');
  await expect(page).toHaveURL(/\?set=northbank-stage1&task=t7$/);
  await expect(page.locator('.ps-files').getByRole('tab')).toHaveText(['task07a.sql', 'task07b.sql']);
  await expect(page.locator('.ps-left')).toContainText('task07b.sql: expected output, ordered by merchant_id');
  await page.goto('/workspace.html?sql=northbank');
  await expect(page).toHaveURL(/\?set=northbank-stage1$/);
  await expect(page.locator('.ps-docs').getByRole('tab')).toHaveText(['README.md', 'DATASET.md', 'TASKS.md']);
  const readme = fs.readFileSync(path.join(__dirname, '../../interview/northbank-stage1/README.md'), 'utf8');
  await expect(page.locator('.ps-docs .ps-tabbody')).toContainText(readme.match(/^#\s+(.+)$/m)[1].replace(/[*`]/g, ''));
  await page.goto('/workspace.html?set=telegram-python-tuples');
  await expect(page.locator('.ps-docs').getByRole('tab')).toHaveText(['About', 'All tasks']);
  await expect(page.locator('.ps-steps a')).toHaveCount(16);
  await page.goto('/workspace.html');
  await expect(page.locator('.ps-landing li')).toHaveCount(sets.length);
});

online('ShipFast checks run the kit in the browser and say what is missing', async ({ cdnPage: page, request }) => {
  const stub = (await (await request.get('/api/problem-sets/shipfast-week2')).json()).files.find(f => f.name === 'shipfast/parsing.py').starter;
  await page.goto('/workspace.html?set=shipfast-week2&task=t1');
  await page.getByRole('button', { name: 'Run checks ▶' }).click();
  await expect(verdict(page)).toHaveText('Checks: 0 of 3 pass', { timeout: 180000 });
  await expect(check(page, 'Public test: test_amount')).toContainText('Not written yet: parsing.py: parse_amount() still raises NotImplementedError.');
  await expect(page.locator('.ps-steps a.is-fail')).toHaveText(/T1/);
  // A written function that breaks a rule gets the failing cases, not just a red mark.
  await page.locator('.ps-right .ps-code').fill(stub.replace(/(def parse_amount[\s\S]*?)raise NotImplementedError/, '$1return Decimal("0.00")'));
  await page.getByRole('button', { name: 'Run checks ▶' }).click();
  await expect(check(page, 'Public test: test_amount')).toContainText(/failed at:\s+assert parse_amount\("1.250,50"\) == Decimal\("1250\.50"\)/);
  await expect(check(page, 'DATASET.md §5 money examples')).toContainText("parse_amount('$12.50') returned Decimal('0.00'), expected Decimal('12.50')");
  // The console runs in the kit folder with the current files.
  await page.locator('.ps-console > summary').click();
  await page.locator('.ps-console .ws-editor').fill('import os\nfrom shipfast.parsing import parse_amount\nprint(parse_amount("x"), sorted(os.listdir("data"))[:2])');
  await page.locator('.ps-console').getByRole('button', { name: 'Run ▶' }).click();
  await expect(page.locator('.ps-console .ws-console')).toHaveText("0.00 ['carriers.json', 'cities.json']\n", { timeout: 60000 });
});

online('NorthBank checks a file like the grader: columns, types, order, sample counts and a second run', async ({ cdnPage: page }) => {
  await page.goto('/workspace.html?set=northbank-stage1&task=t10');
  await page.locator('.ps-right .ps-code').fill(`select current_user, current_setting('search_path') as path;`);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('.ps-output .ws-table')).toContainText('intern', { timeout: 120000 });
  await expect(page.locator('.ps-output .ws-table')).toContainText('work, nb, public');
  await page.locator('.ps-right .ps-code').fill('select customer_id, current_date as streak_start, current_date as streak_end, 1 as streak_length from nb.customers order by customer_id limit 100;');
  await page.getByRole('button', { name: 'Run checks ▶' }).click();
  await expect(check(page, 'Column types')).toContainText('streak_length: integer, expected bigint', { timeout: 60000 });
  await expect(check(page, 'Column names and order')).toHaveClass(/ok/);
  await expect(check(page, '100 rows')).toHaveClass(/ok/);
  await expect(check(page, 'Re-runnable')).toHaveClass(/ok/);
  await expect(check(page, 'task01 first')).toHaveCount(1);
  await page.locator('.ps-right .ps-code').fill('create index on nb.transactions (account_id);');
  await page.getByRole('button', { name: 'Run checks ▶' }).click();
  await expect(check(page, 'Runs without errors')).toContainText('must be owner of table transactions');
});

online('Telegram SQL checks against the supplied solution; Python reads input() lines', async ({ cdnPage: page, request }) => {
  const d1 = (await (await request.get('/api/interview-questions')).json()).sets.find(s => s.id === 'telegram-sql').questions[0];
  await page.goto('/workspace.html?set=telegram-sql&task=d1');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('.ps-output .ws-table tbody tr')).toHaveCount(5, { timeout: 120000 });
  await page.locator('.ps-right .ps-code').fill(d1.solution);
  await page.getByRole('button', { name: 'Run checks ▶' }).click();
  await expect(verdict(page)).toHaveText('Checks: all 3 pass');
  await expect(page.locator('.ps-steps a.is-pass')).toHaveText(/D1/);
  await page.locator('.ps-right .ps-code').fill('select 1;\nselect nope from icc_world_cup;');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('.ps-output .ws-error')).toContainText('column "nope" does not exist (line 2, column 8)');
  await page.reload();
  await expect(page.locator('.ps-right .ps-code')).toHaveValue(/select nope/);
  await page.goto('/workspace.html?set=telegram-control-flow&task=q1');
  await page.locator('.ps-right .ps-code').fill("n = int(input('Number: '))\nprint('positive' if n > 0 else 'not positive')\nn * 2");
  await page.locator('.ws-stdin-text').fill('5');
  await page.getByRole('button', { name: 'Run ▶' }).click();
  await expect(page.locator('.ps-right .ws-console')).toHaveText('Number: 5\npositive\n10\n', { timeout: 120000 });
  await page.getByRole('button', { name: 'Mark solved' }).click();
  await expect(page.locator('.ps-steps a.is-solved')).toHaveText(/Q1/);
});
