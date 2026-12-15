// Solving on a phone: the SQL and Python editors get a bar of coding keys above the on-screen
// keyboard. These tests need no CDN: they exercise the editor, not the runtimes.
const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, regularPlan } = require('./account-fixture');
const {devices}=require('@playwright/test');
const seedEmail=async(page,email)=>page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);

const phone=test.extend({
  phonePage:async({browser,context},use,testInfo)=>{
    const {defaultBrowserType,...pixel}=devices['Pixel 7'];
    const mobile=await browser.newContext({...pixel,baseURL:testInfo.project.use.baseURL,timezoneId:'Asia/Samarkand',extraHTTPHeaders:{}});
    await mobile.addCookies(await context.cookies());
    await regularPlan(mobile);
    const page=await mobile.newPage();
    await use(page);
    await mobile.close();
  },
});
const bar=page=>page.locator('.ck-bar');
const keyIn=(page,row,name)=>bar(page).locator(`.${row} .ck-key`).filter({hasText:new RegExp('^'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')}).first();
const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);

phone('the SQL editor shows coding keys above the keyboard and edits without leaving the editor',async({phonePage:page})=>{
  await page.goto('/workspace.html?sql=scratch');
  const editor=page.locator('textarea.ws-editor');
  await expect(editor).toHaveValue(/CREATE TABLE t/);
  expect(await fits(page)).toBe(true);
  expect(await editor.evaluate(e=>[getComputedStyle(e).fontSize,e.getAttribute('autocapitalize'),e.getAttribute('spellcheck')])).toEqual(['16px','off','false']);
  await expect(bar(page)).toBeHidden();
  await editor.tap();
  await expect(bar(page)).toBeVisible();
  const box=await bar(page).boundingBox(),view=page.viewportSize();
  expect(Math.abs(box.y+box.height-view.height)).toBeLessThan(2); // sits at the bottom of the visible area
  expect(box.width).toBeGreaterThan(view.width-2);
  await editor.evaluate(e=>{e.value='';e.setSelectionRange(0,0);});
  // Snippets, symbols, suggestions and keys; focus (and the phone keyboard) stays in the editor.
  await keyIn(page,'ck-suggest','SELECT').tap();
  await keyIn(page,'ck-symbols','*').tap();
  await page.keyboard.type(' FROM t wh');
  await expect(keyIn(page,'ck-suggest','where')).toBeVisible(); // keywords come in the case typed
  await page.keyboard.press('Backspace');await page.keyboard.press('Backspace');
  await page.keyboard.type('WH');await keyIn(page,'ck-suggest','WHERE').tap();
  await page.keyboard.type(' name = ');
  await keyIn(page,'ck-symbols',"'").tap();await page.keyboard.type('a');await keyIn(page,'ck-symbols',"'").tap();
  await expect(editor).toHaveValue("SELECT * FROM t WHERE name = 'a'");
  expect(await editor.evaluate(e=>document.activeElement===e)).toBe(true);
  await keyIn(page,'ck-controls','--').tap();
  await expect(editor).toHaveValue("-- SELECT * FROM t WHERE name = 'a'");
  await keyIn(page,'ck-controls','↶').tap();
  await expect(editor).toHaveValue("SELECT * FROM t WHERE name = 'a'");
  await keyIn(page,'ck-controls','⇥').tap(); // undo re-selected the line: Tab indents it
  await expect(editor).toHaveValue("  SELECT * FROM t WHERE name = 'a'");
  await keyIn(page,'ck-controls','→').tap();await keyIn(page,'ck-controls','⇥').tap(); // cursor at the end: Tab inserts spaces
  await expect(editor).toHaveValue("  SELECT * FROM t WHERE name = 'a'  ");
  // Enter between brackets puts the cursor on an indented line inside them.
  await editor.evaluate(e=>{e.value='WITH x AS ()';e.setSelectionRange(11,11);});
  await page.keyboard.press('Enter');await page.keyboard.type('select 1');
  await expect(editor).toHaveValue('WITH x AS (\n  select 1\n)');
  await keyIn(page,'ck-controls','⌄').tap();
  await expect(bar(page)).toBeHidden();
  expect(await editor.evaluate(e=>document.activeElement===e)).toBe(false);
});

phone('the Python editor indents blocks and completes names and calls',async({phonePage:page})=>{
  await page.goto('/workspace.html?python');
  const editor=page.locator('textarea.ws-editor').first();
  await editor.tap();await editor.evaluate(e=>{e.value='';e.setSelectionRange(0,0);});
  await page.keyboard.type('totals = {}');await page.keyboard.press('Enter');
  await page.keyboard.type('for word in words:');await page.keyboard.press('Enter');
  await page.keyboard.type('tot');
  await keyIn(page,'ck-suggest','totals').tap();
  await keyIn(page,'ck-symbols','[').tap();await page.keyboard.type('word');await keyIn(page,'ck-symbols',']').tap();
  await page.keyboard.type(' = 1');await page.keyboard.press('Enter');
  await keyIn(page,'ck-controls','⇤').tap();
  await page.keyboard.type('pri');await keyIn(page,'ck-suggest','print()').tap();
  await page.keyboard.type('totals');
  await expect(editor).toHaveValue('totals = {}\nfor word in words:\n    totals[word] = 1\nprint(totals)');
  await keyIn(page,'ck-controls','↑').tap();await keyIn(page,'ck-controls','↑').tap();
  expect(await editor.evaluate(e=>e.value.slice(0,e.selectionStart).split('\n').length)).toBe(2);
  expect(await fits(page)).toBe(true);
});

phone('a practical check on a phone gets the coding keys inside its dialog',async({phonePage:page,request})=>{
  await existingLearner(page);await seedEmail(page,await currentEmail(request));
  await page.goto('/preparation.html#exercises');
  await page.locator('.evidence-section').filter({has:page.locator('summary').filter({hasText:'Practical output checks'})}).locator('summary').first().tap();
  await page.locator('#practical-checks .evidence-domain').first().getByRole('button',{name:'Open new variant'}).tap();
  const code=page.locator('#lab-code');
  await expect(code).toHaveValue(/def solve_case/);
  await code.tap();
  await expect(page.locator('dialog .ck-bar')).toBeVisible();
  await keyIn(page,'ck-symbols',':').tap();
  await expect(code).toHaveValue(/:$|:\n/);
  expect(await code.evaluate(e=>document.activeElement===e)).toBe(true);
});
