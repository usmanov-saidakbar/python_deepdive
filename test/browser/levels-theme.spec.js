const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, signedContext, password } = require('./account-fixture');
test.beforeEach(async({page})=>existingLearner(page));
const { items } = require('../../lib/competence');

test('the roadmap has one destination: Today works toward Strong Middle and the day keeps its shape',async({page,request})=>{
  await page.goto('/preparation.html');
  // The goal selector and its card are gone; an old saved goal is replaced.
  await expect(page.locator('#level-goal')).toHaveCount(0);await expect(page.locator('#learning-levels')).toHaveCount(0);
  const next=page.locator('#career-path .path-step.next');
  await expect(next).toContainText('Junior');await expect(next).toContainText('Now');
  await expect(page.locator('#career-path .path-step').last()).toContainText(/\d+ days?|years/);
  const middle=async()=>Number((await page.locator('#career-path .path-step').nth(1).locator('.path-status').textContent()).match(/(\d+) days?/)?.[1]);
  await expect.poll(middle).toBeGreaterThan(0);const before=await middle();
  const email=await currentEmail(request),saved=async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).profile;
  await page.goto('/preparation.html#settings');await page.locator('#prep-days').selectOption('7');
  await expect.poll(async()=>(await saved())?.daysPerWeek).toBe(7);
  expect((await saved()).levelGoal).toBe('data-engineering:strong-middle');
  // More study days a week: the forecast is recomputed and Middle comes sooner.
  await page.goto('/preparation.html#today');await expect.poll(middle).toBeLessThan(before);
  // Whatever the schedule, a study day is one big topic (or two small ones) and four problems.
  await expect(page.locator('#daily-plan .topic-card:not(.track-card)')).toHaveCount(1);
  await expect(page.locator('#daily-plan .topic-card:not(.track-card)')).toContainText('Big topic');
  await expect(page.locator('#daily-plan .problem-row')).toHaveCount(4);
});

test('scored evidence alone never marks a career level as reached',async({page,request})=>{
  const email=await currentEmail(request);
  const a=await(await request.post(`/api/competence/${email}/attempts`,{data:{kind:'diagnostic'}})).json();
  const answers=Object.fromEntries(a.questions.map(q=>[q.id,q.options.find(o=>o.text===items.find(i=>i.id===q.id).choices[0]).id]));
  expect((await request.post(`/api/competence/${email}/attempts/${a.id}`,{data:{answers,assisted:false}})).ok()).toBeTruthy();
  await page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
  await page.goto('/preparation.html');
  await expect(page.locator('#career-path .path-step').first()).toContainText(/\d+ days?/);
  await expect(page.locator('#career-path')).not.toContainText('Reached');
  await expect(page.locator('#career-path')).not.toContainText('Requirements met');
  const state=await(await request.get(`/api/competence/${email}`)).json();expect(state.levels.tracks.find(t=>t.id==='data-engineering').current).toBeNull();
});

test('dark mode follows the system and a saved choice survives reloads and course navigation',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.emulateMedia({colorScheme:'dark'});await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('#career-path')).toHaveCSS('background-color','rgb(21, 25, 34)');
  await page.getByRole('button',{name:'Switch to light mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  for(const path of ['/courses.html','/databricks.html','/roadmap.html','/russian.html','/interview.html']){
    await page.goto(path);await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
    await expect(page.locator('body')).toHaveCSS('background-color','rgb(13, 16, 23)');
    await expect(page.getByRole('button',{name:'Switch to light mode'})).toBeVisible();
  }
  await page.goto('/preparation.html');await page.setViewportSize({width:390,height:844});
  await page.locator('#career-path .level-details > summary').click();
  for(const view of ['today','exercises','settings']){
    await page.locator(view==='settings'?'#profile-avatar':`.mobile-navigation [data-view="${view}"]`).click();
    await expect(page.locator(`[data-panel="${view}"]`)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
