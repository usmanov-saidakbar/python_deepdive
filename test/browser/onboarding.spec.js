const {test,expect,currentEmail,signedContext,password}=require('./account-fixture');
async function survey(page,{python=0,sql=0,minutes=60,goal='strong-middle'}={}){
  await expect(page.locator('#onboarding')).toBeVisible();
  for(const [name,value]of Object.entries({experience:'new',python,sql,spark:0,delivery:0}))await page.locator(`#onboarding [name="${name}"]`).selectOption(String(value));
  await page.locator('#onboarding').getByRole('button',{name:'Continue'}).click();
  const questions=require('../../public/career-plan').questions;
  for(let start=0;start<questions.length;start+=3){for(const q of questions.slice(start,start+3))await page.locator(`#onboarding input[name="${q.id}"][value="${python===2?q.answer:3}"]`).check();await page.locator('#onboarding').getByRole('button',{name:'Continue'}).click();}
  await page.locator('#onboarding [name="goal"]').selectOption(goal);
  await page.locator('#onboarding [name="minutes"]').selectOption(String(minutes));
  await page.locator('#onboarding').getByRole('button',{name:'Build my plan'}).click();
}
test('first visit establishes a baseline before learning, with a capped career path and estimates',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page.locator('#onboarding')).toBeVisible();
  await page.locator('#onboarding').getByRole('button',{name:'Continue'}).click();
  await expect(page.locator('#onboarding')).toContainText('Where are you starting?');
  await survey(page);
  await expect(page.locator('#onboarding')).not.toBeVisible();
  await expect(page.locator('#career-path')).toContainText('Strong Middle');
  await expect(page.locator('#career-path')).not.toContainText('Senior');
  await expect(page.locator('.career-milestone')).toHaveCount(3);
  await expect(page.locator('#career-path')).toContainText('calendar days');
  await expect(page.locator('#daily-plan')).toContainText('Conditionals');
  await expect(page.locator('#daily-plan')).toContainText('Try it:');
  await expect(page.locator('#daily-plan')).not.toContainText('Open check');
  await page.reload();await expect(page.locator('#onboarding')).not.toBeVisible();
  await expect(page.locator('#level-goal')).toHaveValue('data-engineering:strong-middle');
  const old=await page.locator('.career-milestone').nth(1).textContent();
  await page.locator('#edit-baseline').click();await survey(page,{minutes:120});
  expect(await page.locator('.career-milestone').nth(1).textContent()).not.toBe(old);
  await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});
test('experienced baseline changes learning placement without awarding levels and syncs across devices',async({page,browser,request})=>{
  await page.goto('/');await survey(page,{python:2,sql:2,goal:'middle'});
  await expect(page.locator('#daily-plan')).not.toContainText('Conditionals');
  const email=await currentEmail(request);
  await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).profile?.onboarding?.version).toBe(1);
  const c=await signedContext(browser,email);try{const p=await c.newPage();await p.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);await p.goto('/');await expect(p.locator('#onboarding')).not.toBeVisible();await expect(p.locator('#level-goal')).toHaveValue('data-engineering:middle');}finally{await c.close();}
  const state=await(await request.get(`/api/competence/${email}`)).json();expect(state.levels.tracks.every(t=>!t.current)).toBeTruthy();
});
