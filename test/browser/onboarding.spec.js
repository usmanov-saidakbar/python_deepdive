// The course is for junior data engineers: there is no placement survey. Everyone
// starts on Today with the first topic, four problems and the path to Strong Middle.
const {test,expect,currentEmail,signedContext}=require('./account-fixture');
const plan=p=>p.locator('#daily-plan :is(.topic-card:not(.track-card) h3, .problem-title)').allTextContents();

test('a new learner starts straight on Today: no placement survey, one topic, four problems and the career path',async({page,request})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('#daily-plan .problem-row')).toHaveCount(4);
  await expect(page.locator('#onboarding')).toHaveCount(0);await expect(page.locator('dialog[open]')).toHaveCount(0);
  const topic=page.locator('#daily-plan .topic-card:not(.track-card)');
  await expect(topic).toHaveCount(1);await expect(topic.locator('h3')).toHaveText('Python collections, mutability and functions');
  await expect(topic.locator('.topic-steps')).toContainText('Conditionals');
  await expect(topic.getByRole('button',{name:'Mark as learned'})).toBeVisible();
  await expect(page.locator('#career-path .path-step:not(.track-step)')).toHaveCount(3);
  await expect(page.locator('#career-path')).toContainText('Strong Middle');await expect(page.locator('#career-path')).not.toContainText('Senior');
  await expect(page.locator('#career-path .path-step').nth(1)).toContainText(/\d+ days?/);
  const email=await currentEmail(request),saved=async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json());
  await expect.poll(async()=>Object.keys((await saved()).routines||{}).length).toBe(1);
  expect((await saved()).profile?.onboarding).toBeUndefined();
  await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});

test('an old placement survey is ignored: no level is awarded and every device shows the same day',async({page,browser,request})=>{
  const email=await currentEmail(request);
  await request.put(`/api/leetcode-progress/${email}`,{data:{profile:{onboarding:{version:1,experience:'professional',python:2,sql:2,spark:2,delivery:2,answers:{}},levelGoal:'data-engineering:middle',daysPerWeek:5}}});
  await page.goto('/');
  // Survey answers no longer skip topics: the plan starts at the first Python topic.
  await expect(page.locator('#daily-plan .topic-card:not(.track-card) h3')).toHaveText('Python collections, mutability and functions');
  await expect(page.locator('#daily-plan .problem-row')).toHaveCount(4);
  const titles=await plan(page);
  await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).profile?.levelGoal).toBe('data-engineering:strong-middle');
  const c=await signedContext(browser,email);
  try{const p=await c.newPage();await p.goto('/');await expect(p.locator('#daily-plan .problem-row')).toHaveCount(4);expect(await plan(p)).toEqual(titles);await expect(p.locator('#career-path .path-step.next')).toContainText('Junior');}
  finally{await c.close();}
  const state=await(await request.get(`/api/competence/${email}`)).json();expect(state.levels.tracks.every(t=>!t.current)).toBeTruthy();
});
