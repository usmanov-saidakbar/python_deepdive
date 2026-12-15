const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, signedContext, password, regularPlan } = require('./account-fixture');
test.beforeEach(async({page})=>existingLearner(page));
const { chromium } = require('@playwright/test');

test('a public-style HTTP origin loads with crypto.randomUUID unavailable', async ({request}) => {
  const port = new URL(process.env.TEST_BASE_URL || 'http://127.0.0.1:8080').port;
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHROMIUM ? undefined : 'chrome',
    args: ['--no-proxy-server', '--host-resolver-rules=MAP lms-http.test 127.0.0.1'],
  });
  try {
    const page = await browser.newPage();
    await regularPlan(page.context());
    const email=await currentEmail(request);
    await page.context().addCookies((await request.storageState()).cookies.map(c=>({...c,domain:'lms-http.test'})));
    await page.goto(`http://lms-http.test:${port}/preparation.html`);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);
    expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
    await expect(page.locator('#daily-plan .problem-row').first()).toBeVisible();
    await expect(page.locator('#status')).not.toContainText('Could not load');
    await page.reload();
    await expect(page.locator('#daily-plan .problem-row').first()).toBeVisible();
    await page.goto(`http://lms-http.test:${port}/preparation.html#exercises`);
    await expect(page.locator('#baseline-start')).toBeVisible();
  } finally { await browser.close(); }
});

test('unavailable assessment randomness does not prevent the learning checklist from loading',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(crypto,'getRandomValues',{value:undefined,configurable:true}));
  await page.goto('/preparation.html');
  await expect(page.locator('#daily-plan .problem-row').first()).toBeVisible();
  await expect(page.locator('#status')).not.toContainText('Could not load');
  await page.goto('/preparation.html#exercises');
  await expect(page.locator('#baseline-start')).toBeVisible();
});
