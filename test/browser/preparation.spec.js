const { test, expect } = require('@playwright/test');
const catalog=require('../../data/preparation-catalog.json');
const seedEmail=async(page,email)=>page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);

test('Today opens the supplied lesson, records completion and keeps a stable daily routine',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/preparation.html');
  await expect(page.getByRole('heading',{name:'A little better, every day.'})).toBeVisible();
  await expect(page.locator('.routine-card h3').first()).toHaveText('Conditionals');
  await expect(page.locator('.routine-card').first().getByRole('link',{name:'Watch video'})).toHaveAttribute('href','https://t.me/sm1523/62');
  const blocks=await page.locator('.routine-card').count();
  await page.locator('.routine-card').first().getByRole('button',{name:'Open lesson'}).click();
  await expect(page.locator('#lesson-reader')).toBeVisible();
  await expect.poll(async()=> (await page.locator('#reader-content').textContent()).length).toBeGreaterThan(1000);
  await expect(page.locator('#reader-links a').first()).toHaveAttribute('href','https://t.me/sm1523/62');
  await page.locator('#reader-complete').click();
  await expect(page.locator('.routine-card').first()).toHaveClass(/done/);
  await page.reload();
  await expect(page.locator('.routine-card').first()).toHaveClass(/done/);
  await expect(page.locator('.routine-card')).toHaveCount(blocks);
  expect(errors).toEqual([]);
});

test('existing course progress resumes an advanced lesson and syncs back without losing other statuses',async({page,browser,request})=>{
  const email=`codex-coach-${Date.now()}@example.test`;
  const course={62:'done',65:'done',74:'done',104:'done',243:'done',249:'in_progress',9999:'in_progress'};
  expect((await request.put(`/api/progress/${email}`,{data:course})).ok()).toBeTruthy();
  await seedEmail(page,email);await page.goto('/preparation.html');
  await expect(page.locator('.routine-card h3').first()).toHaveText('Unpacking Iterables - Lecture');
  await expect(page.locator('.routine-card').first()).toContainText('already started');
  await page.locator('.routine-card').first().getByRole('button',{name:'Open lesson'}).click();
  await page.locator('#reader-complete').click();
  await expect.poll(async()=> (await (await request.get(`/api/progress/${email}`)).json())['249']).toBe('done');
  expect((await (await request.get(`/api/progress/${email}`)).json())['9999']).toBe('in_progress');
  await expect.poll(async()=> (await (await request.get(`/api/leetcode-progress/${email}`)).json()).lessons?.['p1-250']?.status).toBe('done');
  const context=await browser.newContext();await context.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
  const fresh=await context.newPage();await fresh.goto('/preparation.html');await expect(fresh.locator('.routine-card').first()).toHaveClass(/done/);await context.close();
});

test('learning assessments, practice filters, classification and hidden solutions remain available',async({page})=>{
  await page.goto('/preparation.html#skill-sql-basics');
  const skill=page.locator('#skill-sql-basics');await expect(skill).toHaveAttribute('open','');
  await skill.getByRole('button',{name:'Understood',exact:true}).click();
  await expect(skill.getByRole('button',{name:'Understood',exact:true})).toHaveAttribute('aria-pressed','true');
  await skill.locator('textarea').fill('Built and tested daily metrics with duplicate orders.');
  await skill.getByRole('button',{name:'Applied at work / in a lab'}).click();
  await page.goto('/preparation.html#practice');
  await page.locator('#library-platform').selectOption('DataLemur');await expect(page.locator('#library-results > ul > li')).toHaveCount(4);
  await page.locator('#library-results .lc-rate-help').first().click();
  await expect(page.locator('#library-results .lc-status').filter({hasText:'Needed help today'})).toHaveCount(1);
  await page.locator('#library-platform').selectOption('HackerRank');await expect(page.locator('#library-results > ul > li')).toHaveCount(5);
  await page.locator('#library-platform').selectOption('Telegram exercises');await page.locator('#library-search').fill('telegram-sql');
  await page.locator('#library-difficulty').selectOption('Easy');await expect(page.locator('#library-results > ul > li')).toHaveCount(1);
  await page.locator('.prep-classification > summary').click();await expect(page.locator('#library-results')).toContainText('One self-join');
  await page.locator('.prep-question > summary').click();const reveal=page.getByText('Reveal supplied solution',{exact:true});await expect(reveal).toBeVisible();await expect(reveal.locator('..')).not.toHaveAttribute('open','');
});

test('all progress namespaces persist through the frontend proxy and validate input',async({request})=>{
  const email=`codex-compose-${Date.now()}@example.test`;
  for(const route of ['progress','databricks-progress','roadmap-progress','russian-progress','leetcode-progress','interview-progress','anki']){
    const url=`/api/${route}/${email}`;expect((await request.put(url,{data:{test:true}})).ok()).toBeTruthy();expect(await (await request.get(url)).json()).toEqual({test:true});
  }
  expect((await request.put('/api/leetcode-progress/not-an-email',{data:{}})).status()).toBe(400);
  expect(await(await request.get('/api/health')).json()).toMatchObject({ok:true,storage:'postgres'});
});

test('all mobile views fit the viewport, old URL redirects and packed slides are restored',async({page,request})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/leetcode.html');await expect(page).toHaveURL(/preparation\.html$/);
  await expect(page.locator('.routine-card').first()).toBeVisible();
  for(const view of ['learning','practice','assessments','progress','settings','today']){
    await page.locator(`.mobile-navigation [data-view="${view}"]`).click();await expect(page.locator(`[data-panel="${view}"]`)).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
  const lesson=catalog.lessons.find(l=>l.id==='p1-172');
  expect((await request.head(lesson.slides[0].url)).status()).toBe(200);
  const first=catalog.lessons.find(l=>l.id==='p1-63');expect((await request.get(first.transcript)).ok()).toBeTruthy();
});

test('the named Today dashboard is home and existing course pages share the workspace',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page).toHaveURL(/preparation\.html$/);
  await expect(page).toHaveTitle(/SaidakbaR \* LMS/);
  await expect(page.locator('.app-brand')).toHaveAttribute('aria-label','SaidakbaR * LMS');
  for(const path of ['/courses.html','/databricks.html','/roadmap.html','/russian.html','/interview.html']){
    await page.goto(path);await expect(page.locator('#overall-progress .progress')).toBeAttached();
    await expect(page).toHaveTitle(/SaidakbaR \* LMS/);
    await expect(page.locator('.app-sidebar')).toBeVisible();
  }
  expect(errors).toEqual([]);
});
