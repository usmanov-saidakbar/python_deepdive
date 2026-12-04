const {existingLearner}=require('./profile-fixture');
const { test, expect } = require('@playwright/test');
test.beforeEach(async({page})=>existingLearner(page));
const { items } = require('../../lib/competence');

test('choosing a tool level guides Today, persists, and keeps a short plan usable',async({page})=>{
  await page.goto('/preparation.html');
  await expect(page.locator('#learning-levels')).toContainText('Building foundations');
  await page.locator('#level-goal').selectOption('sql:intermediate');
  await expect(page.locator('.checklist-group > h2')).toHaveText(['SQL']);
  await page.locator('#learning-levels .level-details > summary').click();
  await expect(page.locator('.level-requirements')).toContainText('SQL: first versus returning customers');
  await page.reload();
  await expect(page.locator('#level-goal')).toHaveValue('sql:intermediate');
  await page.goto('/preparation.html#settings');await page.locator('#prep-minutes').selectOption('15');
  await page.goto('/preparation.html#today');
  await expect(page.locator('.checklist-row')).toHaveCount(1);
  await expect(page.locator('.checklist-summary')).toContainText('15 minutes');
  await expect(page.locator('.checklist-row')).toContainText('Learn / build');
});

test('scored evidence updates visible tool levels without awarding a career title',async({page,request})=>{
  const email=`codex-level-${Date.now()}@example.test`;
  const a=await(await request.post(`/api/competence/${email}/attempts`,{data:{kind:'diagnostic'}})).json();
  const answers=Object.fromEntries(a.questions.map(q=>[q.id,q.options.find(o=>o.text===items.find(i=>i.id===q.id).choices[0]).id]));
  expect((await request.post(`/api/competence/${email}/attempts/${a.id}`,{data:{answers,assisted:false}})).ok()).toBeTruthy();
  await page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
  await page.goto('/preparation.html');
  await page.locator('#level-goal').selectOption('sql:intermediate');
  await expect(page.locator('#learning-levels .level-heading h2')).toHaveText('SQL foundations');
  await page.locator('#learning-levels .level-details > summary').click();
  await expect(page.locator('.level-tracks>div').filter({hasText:'Data engineering'})).toContainText('Not assessed');
  await expect(page.locator('.level-tracks>div').filter({hasText:'SQL'})).toContainText('SQL foundations');
  await page.reload();await expect(page.locator('#learning-levels .level-heading h2')).toHaveText('SQL foundations');
});

test('dark mode follows the system and a saved choice survives reloads and course navigation',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMedia({colorScheme:'dark'});await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#learning-levels')).toHaveCSS('background-color','rgb(26, 39, 33)');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  for(const path of ['/courses.html','/databricks.html','/roadmap.html','/russian.html','/interview.html']){
    await page.goto(path);await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('body')).toHaveCSS('background-color','rgb(17, 26, 23)');
    await expect(page.getByRole('button',{name:'Switch to light mode'})).toBeVisible();
  }
  await page.goto('/preparation.html');await page.setViewportSize({width:390,height:844});
  await page.locator('#learning-levels .level-details > summary').click();
  for(const view of ['today','learning','practice','competence','settings']){
    await page.locator(`.mobile-navigation [data-view="${view}"]`).click();
    await expect(page.locator(`[data-panel="${view}"]`)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  expect(errors).toEqual([]);
});

test('a chosen level syncs to a new email even before the first lesson or question',async({page,browser,request})=>{
  const email=`codex-level-sync-${Date.now()}@example.test`;
  await page.goto('/preparation.html');await page.locator('#level-goal').selectOption('python:advanced');
  await page.goto('/preparation.html#settings');
  await page.locator('#email-input').fill(email);await page.locator('#email-submit').click();
  await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).profile?.levelGoal).toBe('python:advanced');
  const context=await browser.newContext();
  try{
    await context.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
    const other=await context.newPage();await other.goto('/preparation.html');
    await expect(other.locator('#level-goal')).toHaveValue('python:advanced');
  }finally{await context.close();}
});
