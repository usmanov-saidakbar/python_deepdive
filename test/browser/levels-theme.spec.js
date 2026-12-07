const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, signedContext, password } = require('./account-fixture');
test.beforeEach(async({page})=>existingLearner(page));
const { items } = require('../../lib/competence');

test('the roadmap has one destination: Today works toward Strong Middle and a short plan stays usable',async({page,request})=>{
  await page.goto('/preparation.html');
  // The goal selector and its card are gone; an old saved goal is replaced.
  await expect(page.locator('#level-goal')).toHaveCount(0);await expect(page.locator('#learning-levels')).toHaveCount(0);
  await expect(page.locator('#career-path .career-milestone.next')).toContainText('Junior');
  await expect(page.locator('#career-path .career-milestone.next')).toContainText('Now building');
  await expect(page.locator('#career-path .career-milestone').last()).toContainText(/days left|More than/);
  const email=await currentEmail(request);
  await page.goto('/preparation.html#settings');await page.locator('#prep-minutes').selectOption('15');
  await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).profile?.levelGoal).toBe('data-engineering:strong-middle');
  await page.goto('/preparation.html#today');
  await expect(page.locator('.checklist-row')).toHaveCount(1);
  await expect(page.locator('.checklist-summary')).toContainText('15 minutes');
  await expect(page.locator('.checklist-row')).toContainText('15 min · Course lesson');
});

test('scored evidence alone never marks a career level as reached',async({page,request})=>{
  const email=await currentEmail(request);
  const a=await(await request.post(`/api/competence/${email}/attempts`,{data:{kind:'diagnostic'}})).json();
  const answers=Object.fromEntries(a.questions.map(q=>[q.id,q.options.find(o=>o.text===items.find(i=>i.id===q.id).choices[0]).id]));
  expect((await request.post(`/api/competence/${email}/attempts/${a.id}`,{data:{answers,assisted:false}})).ok()).toBeTruthy();
  await page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
  await page.goto('/preparation.html');
  await expect(page.locator('#career-path .career-milestone').first()).toContainText('days left');
  await expect(page.locator('#career-path')).not.toContainText('Reached');
  await expect(page.locator('#career-path')).not.toContainText('Requirements met');
  const state=await(await request.get(`/api/competence/${email}`)).json();expect(state.levels.tracks.find(t=>t.id==='data-engineering').current).toBeNull();
});

test('dark mode follows the system and a saved choice survives reloads and course navigation',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMedia({colorScheme:'dark'});await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#career-path')).toHaveCSS('background-color','rgb(26, 39, 33)');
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
  await page.locator('#career-path .level-details > summary').click();
  for(const view of ['today','learning','practice','competence','settings']){
    await page.locator(`.mobile-navigation [data-view="${view}"]`).click();
    await expect(page.locator(`[data-panel="${view}"]`)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
