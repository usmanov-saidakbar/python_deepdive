const {planTest:test,expect,regularPlan}=require('./account-fixture');
const password='Strong-test-password-123';
async function register(request,email){const r=await request.post('/api/auth/register',{data:{email,password}});expect(r.status()).toBe(201);return r.json();}
test('course dropdown changes survive reload while an earlier save is still waiting',async({page,request})=>{
 const email=`codex-course-${Date.now()}@example.test`;await register(request,email);await page.context().addCookies((await request.storageState()).cookies);
 await page.goto('/courses.html');const selects=page.locator('#list .item select');await expect(selects.first()).toBeAttached();
 await page.route('**/api/progress/**',async route=>{if(route.request().method()==='PUT'){await new Promise(resolve=>setTimeout(resolve,1000));await route.abort().catch(()=>{});}else await route.continue();});
 await selects.nth(0).selectOption('done',{force:true});await selects.nth(1).selectOption('done',{force:true});
 await page.reload();await expect(selects.nth(0)).toHaveValue('done');await expect(selects.nth(1)).toHaveValue('done');
 await page.unroute('**/api/progress/**');await page.reload();
 await expect.poll(async()=>Object.values(await(await request.get(`/api/progress/${email}`)).json()).filter(v=>v==='done').length).toBe(2);
});
test('repeated saves from an open page preserve new work saved by another device',async({page,request})=>{
 const email=`codex-merge-${Date.now()}@example.test`;await register(request,email);await page.context().addCookies((await request.storageState()).cookies);
 const url=`/api/leetcode-progress/${email}`;
 await request.put(url,{data:{profile:{daysPerWeek:5}}});
 await page.goto('/');await expect(page.locator('#daily-plan .topic-card').first()).toBeVisible();
 await request.put(url,{headers:{'X-LMS-Patch':'1'},data:{changes:[{path:['notes','other-device'],value:'Keep this work'}]}});
 for(const note of ['First local edit','Second local edit'])await page.evaluate(async value=>{progress.notes.log=value;await persistProgress();},note);
 const saved=await(await request.get(url)).json();expect(saved.notes['other-device']).toBe('Keep this work');expect(saved.notes.log).toBe('Second local edit');
});
test('signup, login and logout protect every progress namespace and assessment from another account',async({page,request,browser})=>{
 const email=`codex-private-${Date.now()}@example.test`;await register(request,email);await page.context().addCookies((await request.storageState()).cookies);
 await request.put(`/api/leetcode-progress/${email}`,{data:{notes:{private:'mine'}}});
 const other=await browser.newContext({extraHTTPHeaders:{'X-LMS-Request':'1'}});try{
  for(const prefix of ['progress','databricks-progress','databricks-roadmap-progress','roadmap-progress','russian-progress','leetcode-progress','interview-progress','anki','competence'])expect((await other.request.get(`/api/${prefix}/${email}`)).status()).toBe(401);
  await register(other.request,`codex-other-${Date.now()}@example.test`);
  expect((await other.request.get(`/api/leetcode-progress/${email}`)).status()).toBe(403);
  expect((await other.request.put(`/api/leetcode-progress/${email}`,{data:{}})).status()).toBe(403);
  expect((await other.request.post(`/api/competence/${email}/attempts`,{data:{kind:'diagnostic'}})).status()).toBe(403);
 }finally{await other.close();}
 expect((await request.post('/api/auth/login',{data:{email,password:'wrong'}})).status()).toBe(401);
 const cookie=(await request.storageState()).cookies.find(c=>c.name==='lms_session');expect(cookie.httpOnly).toBeTruthy();expect(cookie.sameSite).toBe('Lax');
 expect((await request.put(`/api/leetcode-progress/${email}`,{headers:{Origin:'https://evil.example'},data:{}})).status()).toBe(403);
 await request.post('/api/auth/logout');expect((await request.get(`/api/leetcode-progress/${email}`)).status()).toBe(401);
 await page.goto('/login.html');await page.locator('#auth-email').fill(email);await page.locator('#auth-password').fill(password);await page.locator('#auth-submit').click();await expect(page).toHaveURL(/preparation.html/);
});
test('a completed Python block survives immediate reload, an interrupted save and a second device',async({page,request,browser})=>{
 const email=`codex-reload-${Date.now()}@example.test`;await register(request,email);await page.context().addCookies((await request.storageState()).cookies);
 await request.put(`/api/leetcode-progress/${email}`,{data:{profile:{daysPerWeek:5}}});
 // Today's plan: the topic and its four problems, by title.
 const plan=p=>p.locator('#daily-plan :is(.topic-card h3, .problem-title)').allTextContents();
 const step=p=>p.locator('#daily-plan .topic-steps li').filter({has:p.getByRole('checkbox',{name:'Mark Conditionals complete'})});
 await page.goto('/');const lesson=step(page);await expect(lesson).toBeVisible();
 const titles=await plan(page);expect(titles).toHaveLength(5);
 await page.route('**/api/leetcode-progress/**',route=>route.request().method()==='PUT'?route.abort():route.continue());
 await lesson.getByRole('checkbox').check();await expect(lesson).toHaveClass(/done/);
 await page.reload();await expect(lesson).toHaveClass(/done/);expect(await plan(page)).toEqual(titles);
 await page.unroute('**/api/leetcode-progress/**');await page.reload();await expect(lesson).toHaveClass(/done/);
 await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).lessons?.['p1-63']?.status).toBe('done');
 const c=await browser.newContext({extraHTTPHeaders:{'X-LMS-Request':'1'}});await regularPlan(c);try{await c.request.post('/api/auth/login',{data:{email,password}});const p=await c.newPage();await p.goto('/');await expect(step(p)).toHaveClass(/done/);expect(await plan(p)).toEqual(titles);await p.goto('/preparation.html#activity');await expect(p.locator('[data-panel="today"]')).toBeVisible();await expect(p.locator('#learning-activity')).toContainText('activities this year');await expect(p.locator('#activity-calendar button')).toHaveCount(365);}finally{await c.close();}
});

test('hard and easy ratings persist, show different due dates and return hard work in Today',async({page,request})=>{
 const email=`codex-rating-${Date.now()}@example.test`;await register(request,email);await page.context().addCookies((await request.storageState()).cookies);
 await request.put(`/api/leetcode-progress/${email}`,{data:{profile:{daysPerWeek:5},skills:{'sql-basics':{level:1},'sql-windows':{level:1}}}});
 const questions=require('../../data/interview-questions.json').sets.find(s=>s.id==='telegram-sql').questions;
 await page.goto('/preparation.html#source-telegram-sql');
 const rows=page.locator('#source-telegram-sql .source-questions > li');await expect(rows).toHaveCount(questions.length);
 const title=await rows.first().locator('.lc-title a').textContent();
 await rows.first().locator('.lc-rate-hard').click();await rows.nth(1).locator('.lc-rate-easy').click();
 await expect.poll(async()=>Object.keys((await(await request.get(`/api/leetcode-progress/${email}`)).json()).log||{}).length).toBe(2);
 const record=await(await request.get(`/api/leetcode-progress/${email}`)).json();const entries=Object.entries(record.log);const hard=entries.find(([,v])=>v.at(-1)[1]==='hard'),easy=entries.find(([,v])=>v.at(-1)[1]==='easy');const engine=require('../../public/prep-engine');const date=hard[1].at(-1)[0];
 const difficulty=id=>questions.find(q=>id.endsWith(':'+q.id)).difficulty||'Medium';
 expect(engine.state(hard[1],difficulty(hard[0]),date).due<engine.state(easy[1],difficulty(easy[0]),date).due).toBeTruthy();
 await page.reload();await expect(page.locator('#source-telegram-sql .lc-rate-hard.chosen')).toHaveCount(1);
 const due=engine.state(hard[1],difficulty(hard[0]),date).due;await page.clock.install({time:new Date(due+'T12:00:00+05:00')});await page.goto('/preparation.html#today');await page.reload();
 await expect(page.locator('#daily-plan .problem-row')).toContainText([title]);
 const data=await page.evaluate(()=>JSON.parse(localStorage.getItem('lms:'+LMSAuth.user.id+':leetcode-progress')));
 expect(data.routines[due].tasks.some(t=>t.type==='review'&&t.problemId===hard[0])).toBeTruthy();
});
