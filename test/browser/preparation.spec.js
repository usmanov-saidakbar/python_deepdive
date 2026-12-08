const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, signedContext, password } = require('./account-fixture');
test.beforeEach(async({page})=>existingLearner(page));
const catalog=require('../../data/preparation-catalog.json');
const seedEmail=async(page,email)=>page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);

test('Today opens the supplied lesson, records completion and keeps a stable daily routine',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/preparation.html');
  await expect(page.getByRole('heading',{name:'Today’s checklist'})).toBeVisible();
  const lesson=page.locator('.routine-card').filter({has:page.getByRole('heading',{name:'Conditionals',exact:true})});
  await expect(lesson).toBeVisible();
  await expect(lesson.getByRole('link',{name:'Watch video'})).toHaveAttribute('href','https://t.me/sm1523/62');
  const blocks=await page.locator('.routine-card').count();
  await lesson.getByRole('button',{name:'Read lesson'}).click();
  await expect(page.locator('#lesson-reader')).toBeVisible();
  await expect.poll(async()=> (await page.locator('#reader-content').textContent()).length).toBeGreaterThan(1000);
  await expect(page.locator('#reader-links a').first()).toHaveAttribute('href','https://t.me/sm1523/62');
  await page.locator('#reader-complete').click();
  await expect(lesson).toHaveClass(/done/);
  await page.reload();
  await expect(lesson).toHaveClass(/done/);
  await expect(page.locator('.routine-card')).toHaveCount(blocks);
  expect(errors).toEqual([]);
});

test('existing course progress resumes an advanced lesson and syncs back without losing other statuses',async({page,browser,request})=>{
  const email=await currentEmail(request);
  const course={62:'done',65:'done',74:'done',104:'done',243:'done',249:'in_progress',9999:'in_progress'};
  expect((await request.put(`/api/progress/${email}`,{data:course})).ok()).toBeTruthy();
  await seedEmail(page,email);await page.goto('/preparation.html');
  const lesson=page.locator('.routine-card').filter({has:page.getByRole('heading',{name:'Unpacking Iterables - Lecture',exact:true})});
  await expect(lesson).toBeVisible();
  await expect(lesson).toContainText('already started');
  await lesson.getByRole('button',{name:'Read lesson'}).click();
  await page.locator('#reader-complete').click();
  await expect.poll(async()=> (await (await request.get(`/api/progress/${email}`)).json())['249']).toBe('done');
  expect((await (await request.get(`/api/progress/${email}`)).json())['9999']).toBe('in_progress');
  await expect.poll(async()=> (await (await request.get(`/api/leetcode-progress/${email}`)).json()).lessons?.['p1-250']?.status).toBe('done');
  const context=await signedContext(browser,email);
  const fresh=await context.newPage();await fresh.goto('/preparation.html');await expect(fresh.locator('.routine-card').filter({has:fresh.getByRole('heading',{name:'Unpacking Iterables - Lecture',exact:true})})).toHaveClass(/done/);await context.close();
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
  const external=require('../../data/external-problems.json').problems,count=platform=>external.filter(p=>p.platform===platform).length;
  await page.locator('#library-platform').selectOption('StrataScratch');await expect(page.locator('#library-results')).toContainText(`${count('StrataScratch')} matching questions`);
  await expect(page.locator('#library-results .prep-source').first()).toContainText('PostgreSQL, pandas or PySpark');
  await expect(page.locator('#library-results a[href^="https://platform.stratascratch.com/coding/"]').first()).toBeVisible();
  await page.locator('#library-platform').selectOption('DataDriven');await expect(page.locator('#library-results')).toContainText(`${count('DataDriven')} matching questions`);
  await expect(page.locator('#library-results a[href^="https://datadriven.io/problems/"]').first()).toBeVisible();
  await page.locator('#library-platform').selectOption('Telegram exercises');await page.locator('#library-search').fill('telegram-sql');
  await page.locator('#library-difficulty').selectOption('Easy');await expect(page.locator('#library-results > ul > li')).toHaveCount(1);
  await page.locator('.prep-classification > summary').click();await expect(page.locator('#library-results')).toContainText('One self-join');
  await page.locator('.prep-question > summary').click();const reveal=page.getByText('Reveal supplied solution',{exact:true});await expect(reveal).toBeVisible();await expect(reveal.locator('..')).not.toHaveAttribute('open','');
});

test('all progress namespaces persist through the frontend proxy and validate input',async({request})=>{
  const email=await currentEmail(request);
  for(const route of ['progress','databricks-progress','roadmap-progress','russian-progress','leetcode-progress','interview-progress','anki']){
    const url=`/api/${route}/${email}`;expect((await request.put(url,{data:{test:true}})).ok()).toBeTruthy();expect(await (await request.get(url)).json()).toEqual({test:true});
  }
  expect((await request.put('/api/leetcode-progress/not-an-email',{data:{}})).status()).toBe(403);
  // A malformed patch is a client error and leaves the stored progress unchanged.
  const leetcode=`/api/leetcode-progress/${email}`;
  expect((await request.put(leetcode,{headers:{'X-LMS-Patch':'1'},data:{changes:[{path:['log','p'],day:'2026-12-05',value:['2026-12-04','ok']}]}})).status()).toBe(400);
  expect(await (await request.get(leetcode)).json()).toEqual({test:true});
  // The admin key is accepted only from the Authorization header, never the URL.
  expect((await request.post('/api/sync?key=anything')).status()).toBe(403);
  expect(await(await request.get('/api/health')).json()).toMatchObject({ok:true,storage:'postgres'});
});

test('all mobile views fit the viewport, old URL redirects and packed slides are restored',async({page,request})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/leetcode.html');await expect(page).toHaveURL(/preparation\.html$/);
  await expect(page.locator('.routine-card').first()).toBeVisible();
  for(const view of ['learning','practice','competence','settings','today']){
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

test('a simple checklist opens a real scored diagnostic without awarding a job level',async({page,request})=>{
  const {items}=require('../../lib/competence');const email=await currentEmail(request);
  await seedEmail(page,email);await page.goto('/');
  await expect(page.locator('.app-sidebar')).not.toBeVisible();
  await expect(page.locator('.checklist-group > h2')).toHaveText(['Python','SQL']);
  await page.goto('/preparation.html#competence');
  const pending=page.waitForResponse(r=>r.url().includes('/api/competence/')&&r.url().endsWith('/attempts')&&r.request().method()==='POST');
  await page.goto('/preparation.html#competence');await page.locator('#baseline-start').click();
  const attempt=await(await pending).json();await expect(page.locator('#competence-session')).toBeVisible();
  for(const question of attempt.questions){
    const answer=items.find(i=>i.id===question.id).choices[0];
    await page.locator('.assessment-question').getByLabel(answer,{exact:true}).check();
    await page.locator('#question-next').click();
  }
  await page.locator('#submit-evidence').click();await expect(page.locator('#session-body')).toContainText('100%');
  const status=await(await request.get(`/api/competence/${email}`)).json();
  expect(status.diagnosticCompleted).toBeTruthy();expect(status.benchmarkComplete).toBeFalsy();expect(status.domains.every(d=>!d.passed)).toBeTruthy();
  await page.locator('#result-close').click();await expect(page.locator('[data-panel="today"]')).toBeVisible();
});

test('practical checks grade outputs and exclude assisted work from independent evidence',async({page,request})=>{
  const {expected}=require('../../lib/competence');const email=await currentEmail(request);
  await seedEmail(page,email);await page.goto('/preparation.html#competence');
  await page.locator('.evidence-section').filter({has:page.locator('summary').filter({hasText:'Practical output checks'})}).locator('summary').first().click();
  const pending=page.waitForResponse(r=>r.url().endsWith('/attempts')&&r.request().method()==='POST');
  await page.locator('#practical-checks .evidence-domain').first().getByRole('button',{name:'Open new variant'}).click();
  const attempt=await(await pending).json();
  await page.locator('#lab-output').fill(JSON.stringify({outputs:attempt.cases.map(c=>expected('python-batch',c))}));
  await page.locator('#lab-next').click();await page.locator('#used-assistance').check();await page.locator('#submit-evidence').click();
  await expect(page.locator('#session-body')).toContainText('assisted practice');
  const status=await(await request.get(`/api/competence/${email}`)).json();expect(status.labs[0].passes).toBe(0);
});

test('editable course progress cannot forge server-managed evidence',async({request})=>{
  const email=await currentEmail(request);
  await request.put(`/api/leetcode-progress/${email}`,{data:{benchmarkComplete:true,competence:{passed:true},skills:Object.fromEntries(catalog.skills.map(s=>[s.id,{level:3,evidence:'claimed'}]))}});
  const status=await(await request.get(`/api/competence/${email}`)).json();expect(status.benchmarkComplete).toBeFalsy();expect(status.domains.every(d=>d.distinct===0)).toBeTruthy();
  expect((await request.put(`/api/competence/${email}`,{data:{benchmarkComplete:true}})).status()).toBe(404);
});

test('I do not know persists through navigation and resume, submits, and links to learning',async({page,request})=>{
  const email=await currentEmail(request);
  await seedEmail(page,email);await page.goto('/');
  const pending=page.waitForResponse(r=>r.url().endsWith('/attempts')&&r.request().method()==='POST');
  await page.goto('/preparation.html#competence');await page.locator('#baseline-start').click();
  const a=await(await pending).json();
  await page.locator('#question-next').click();await expect(page.locator('#session-error')).toContainText('I don’t know yet');
  await page.getByRole('radio',{name:"I don't know yet",exact:true}).check();
  await page.locator('#question-next').click();await page.locator('#question-prev').click();
  await expect(page.getByRole('radio',{name:"I don't know yet",exact:true})).toBeChecked();
  await page.locator('#session-close').click();await page.reload();
  await page.getByRole('button',{name:'Resume diagnostic',exact:true}).click();
  await expect(page.getByRole('radio',{name:"I don't know yet",exact:true})).toBeChecked();
  for(const q of a.questions){
    await page.getByRole('radio',{name:"I don't know yet",exact:true}).check();
    await page.locator('#question-next').click();
  }
  await page.locator('#submit-evidence').click();await expect(page.locator('#session-body h2')).toContainText('0%');
  await expect(page.locator('.assessment-feedback')).toContainText('Not learned yet.');
  const result=await(await request.get(`/api/competence/${email}/attempts/${a.id}`)).json();
  expect(result.result.feedback.every(r=>r.unknown&&!r.correct)).toBeTruthy();
  const learn=page.getByRole('link',{name:'Learn concept'}).first();const skill=await learn.getAttribute('data-review-skill');
  await learn.click();await expect(page.locator('#competence-session')).not.toBeVisible();
  await expect(page.locator('#skill-'+skill)).toHaveAttribute('open','');
});
