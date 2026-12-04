const {existingLearner}=require('./profile-fixture');
const { test, expect } = require('@playwright/test');
test.beforeEach(async({page})=>existingLearner(page));
const { chromium } = require('@playwright/test');

test('a public-style HTTP origin loads with crypto.randomUUID unavailable', async () => {
  const port = new URL(process.env.TEST_BASE_URL || 'http://127.0.0.1:8080').port;
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHROMIUM ? undefined : 'chrome',
    args: ['--no-proxy-server', '--host-resolver-rules=MAP lms-http.test 127.0.0.1'],
  });
  try {
    const page = await browser.newPage();
    await existingLearner(page);
    await page.goto(`http://lms-http.test:${port}/preparation.html`);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
    await expect(page.locator('.checklist-row').first()).toBeVisible();
    await expect(page.locator('#status')).not.toContainText('Could not load');
    const id = await page.evaluate(() => localStorage.getItem('lms-evidence-profile'));
    expect(id).toMatch(/^browser-[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}@local\.lms$/);
    await page.reload();
    await expect(page.locator('.checklist-row').first()).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('lms-evidence-profile'))).toBe(id);
    await page.goto(`http://lms-http.test:${port}/preparation.html#competence`);
    await expect(page.locator('#baseline-start')).toBeVisible();
  } finally { await browser.close(); }
});

test('unavailable assessment randomness does not prevent the learning checklist from loading',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(crypto,'getRandomValues',{value:undefined,configurable:true}));
  await page.goto('/preparation.html');
  await expect(page.locator('.checklist-row').first()).toBeVisible();
  await expect(page.locator('#status')).not.toContainText('Could not load');
  await page.goto('/preparation.html#competence');
  await expect(page.locator('#competence-panel')).toContainText('Evidence is unavailable');
});
