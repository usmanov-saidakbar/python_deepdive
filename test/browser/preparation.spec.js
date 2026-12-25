const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, signedContext, password } = require('./account-fixture');
test.beforeEach(async({page})=>existingLearner(page));
const catalog=require('../../data/preparation-catalog.json');
const seedEmail=async(page,email)=>page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);

// The topic and the problems; a track day (AWS, Data Warehouse, ...) is a card of its own after them.
const plan=p=>p.locator('#daily-plan :is(.topic-card:not(.track-card) h3, .problem-title)').allTextContents();
const step=(p,title)=>p.locator('#daily-plan .topic-steps li').filter({has:p.getByRole('button',{name:title,exact:true})});

test('Today opens the supplied lesson, records completion and keeps a stable daily routine',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/preparation.html');
  await expect(page.locator('.plan-section-head h2')).toHaveText(['Learn','Solve','AWS roadmap']);
  // The track card has the same ChatGPT button as its roadmap page.
  await expect(page.locator('#daily-plan .track-card .ai-btn')).toHaveText(['Learn with ChatGPT']);
  await expect(page.locator('#daily-plan .track-card a.button-primary')).toHaveAttribute('href','/aws.html#day-0');
  const lesson=step(page,'Conditionals');
  await expect(lesson).toBeVisible();
  await expect(lesson.getByRole('link',{name:'Watch Conditionals video'})).toHaveAttribute('href','https://t.me/sm1523/62');
  const titles=await plan(page);expect(titles).toHaveLength(5);
  await lesson.getByRole('button',{name:'Conditionals',exact:true}).click();
  await expect(page.locator('#lesson-reader')).toBeVisible();
  await expect.poll(async()=> (await page.locator('#reader-content').textContent()).length).toBeGreaterThan(1000);
  await expect(page.locator('#reader-links a').first()).toHaveAttribute('href','https://t.me/sm1523/62');
  await page.locator('#reader-complete').click();
  await expect(page.locator('#lesson-reader')).not.toBeVisible();
  await expect(lesson).toHaveClass(/done/);
  await page.reload();
  await expect(lesson).toHaveClass(/done/);
  expect(await plan(page)).toEqual(titles);
  // Finishing the topic marks its lessons and the stage; Undo restores both.
  const card=page.locator('#daily-plan .topic-card:not(.track-card)');
  await card.getByRole('button',{name:'Mark as learned'}).click();
  await expect(card).toHaveClass(/done/);await expect(step(page,'Functions')).toHaveClass(/done/);
  await card.getByRole('button',{name:'Undo'}).click();
  await expect(card).not.toHaveClass(/done/);await expect(step(page,'Functions')).not.toHaveClass(/done/);await expect(lesson).toHaveClass(/done/);
  expect(errors).toEqual([]);
});

test('existing course progress resumes an advanced lesson and syncs back without losing other statuses',async({page,browser,request})=>{
  const email=await currentEmail(request);
  const course={62:'done',65:'done',74:'done',104:'done',243:'done',249:'in_progress',9999:'in_progress'};
  expect((await request.put(`/api/progress/${email}`,{data:course})).ok()).toBeTruthy();
  await seedEmail(page,email);await page.goto('/preparation.html');
  const lesson=step(page,'Unpacking Iterables - Lecture');
  await expect(lesson).toBeVisible();
  await expect(lesson).toContainText('Started');
  await lesson.getByRole('button',{name:'Unpacking Iterables - Lecture',exact:true}).click();
  await page.locator('#reader-complete').click();
  await expect.poll(async()=> (await (await request.get(`/api/progress/${email}`)).json())['249']).toBe('done');
  expect((await (await request.get(`/api/progress/${email}`)).json())['9999']).toBe('in_progress');
  await expect.poll(async()=> (await (await request.get(`/api/leetcode-progress/${email}`)).json()).lessons?.['p1-250']?.status).toBe('done');
  const context=await signedContext(browser,email);
  const fresh=await context.newPage();await fresh.goto('/preparation.html');await expect(step(fresh,'Unpacking Iterables - Lecture')).toHaveClass(/done/);await context.close();
});

test('local exercises: topic exercises rate and filter, interview tasks keep classification and hidden solutions',async({page,request})=>{
  const email=await currentEmail(request);
  await page.goto('/preparation.html#exercises');
  const rows=page.locator('#topic-exercises .ex-row');await expect(rows).toHaveCount(catalog.skills.length);
  // Only the course's own exercises: nothing links to a problem site.
  await expect(page.locator('[data-panel="exercises"]').locator('a[href*="leetcode.com"], a[href*="stratascratch.com"], a[href*="datadriven.io"], a[href*="datalemur.com"], a[href*="hackerrank.com"]')).toHaveCount(0);
  const row=page.locator('#skill-sql-basics');
  await row.locator('.problem-check').click();await page.locator('#practice-feedback [data-rating="help"]').click();
  await expect(row).toHaveClass(/done/);await expect(row.locator('.ex-status')).toContainText('Needed help today');
  await expect.poll(async()=>(await(await request.get(`/api/leetcode-progress/${email}`)).json()).log?.['daily:sql-basics:work']?.[0]?.[1]).toBe('help');
  expect((await(await request.get(`/api/leetcode-progress/${email}`)).json()).exercises['daily:sql-basics:work'].body).toBe(catalog.skills.find(s=>s.id==='sql-basics').exercise);
  await page.getByRole('button',{name:/^Done/}).click();await expect(rows).toHaveCount(1);
  await page.getByRole('button',{name:/^Not tried/}).click();await expect(rows).toHaveCount(catalog.skills.length-1);
  await page.getByRole('button',{name:/^All/}).click();await expect(rows).toHaveCount(catalog.skills.length);
  const set=page.locator('#source-telegram-sql');await set.locator(':scope > summary').click();
  await expect(set.locator('.source-questions > li')).toHaveCount(4);
  const easy=set.locator('.source-questions > li').filter({has:page.locator('.lc-easy')});await expect(easy).toHaveCount(1);
  await easy.locator('.prep-classification > summary').click();await expect(easy).toContainText('One self-join');
  await easy.locator('.prep-question > summary').click();const reveal=easy.getByText('Reveal supplied solution',{exact:true});await expect(reveal).toBeVisible();await expect(reveal.locator('..')).not.toHaveAttribute('open','');
});

test('study buttons open ChatGPT and Claude with a prompt on the topic that cites the official docs',async({page})=>{
  await page.goto('/preparation.html');
  const card=page.locator('#daily-plan .topic-card:not(.track-card)');
  const gpt=card.getByRole('link',{name:'Learn with ChatGPT'}),claude=card.getByRole('link',{name:'Learn with Claude'});
  const href=await gpt.getAttribute('href');expect(href).toMatch(/^https:\/\/chatgpt\.com\/\?q=/);
  const prompt=new URL(href).searchParams.get('q');
  for(const part of ['Python collections, mutability and functions','short but in depth','1. Conditionals','4. Object Mutability','runnable example','https://docs.python.org/3/tutorial/datastructures.html'])expect(prompt).toContain(part);
  expect(await claude.getAttribute('href')).toMatch(/^https:\/\/claude\.ai\/new\?q=/);
  expect(new URL(await claude.getAttribute('href')).searchParams.get('q')).toBe(prompt);
  await expect(gpt).toHaveAttribute('target','_blank');
  // The prompt is copied as well, in case a site ignores the pre-filled text.
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await page.context().route('https://chatgpt.com/**',r=>r.fulfill({contentType:'text/html',body:'<p>ok</p>'}));
  const popup=page.waitForEvent('popup');await gpt.click();await (await popup).close();
  await expect(card.locator('.ai-note')).toContainText('Prompt copied');
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(prompt);
  // A topic exercise gets the same buttons for building it.
  await page.goto('/preparation.html#skill-sql-windows');
  const build=page.locator('#skill-sql-windows').getByRole('link',{name:'Build with Claude'});await expect(build).toBeVisible();
  const q=new URL(await build.getAttribute('href')).searchParams.get('q');
  expect(q).toContain(catalog.skills.find(s=>s.id==='sql-windows').exercise);expect(q).toContain('Don’t write the full solution'.replace('’',"'"));expect(q).toContain('https://www.postgresql.org/docs/16/tutorial-window.html');
});

test('all progress namespaces persist through the frontend proxy and validate input',async({request})=>{
  const email=await currentEmail(request);
  for(const route of ['progress','databricks-progress','databricks-roadmap-progress','roadmap-progress','russian-progress','leetcode-progress','interview-progress','anki']){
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
  await expect(page.locator('#daily-plan .topic-card').first()).toBeVisible();
  await expect(page.locator('.mobile-navigation a')).toHaveText(['Today','Exercises','AWS','Warehouse','Production','Databricks','APIs']);
  for(const view of ['exercises','settings','today']){
    // Settings opens from the avatar in the top bar: the bottom bar holds the study pages.
    await page.locator(view==='settings'?'#profile-avatar':`.mobile-navigation [data-view="${view}"]`).click();await expect(page.locator(`[data-panel="${view}"]`)).toBeVisible();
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
  await expect(page.locator('.app-navigation a')).toHaveText(['Today','Local exercises','AWS','Data Warehouse','Production','Databricks','Web APIs','Settings']);
  await expect(page.locator('.plan-section-head h2')).toHaveText(['Learn','Solve','AWS roadmap']);
  const pending=page.waitForResponse(r=>r.url().includes('/api/competence/')&&r.url().endsWith('/attempts')&&r.request().method()==='POST');
  await page.goto('/preparation.html#exercises');await page.locator('#baseline-start').click();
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
  await seedEmail(page,email);await page.goto('/preparation.html#exercises');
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
  await page.goto('/preparation.html#exercises');await page.locator('#baseline-start').click();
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
  // The concept's topic exercise opens on Local exercises, with its study buttons.
  await expect(page.locator('[data-panel="exercises"]')).toBeVisible();
  await expect(page.locator('#skill-'+skill)).toBeInViewport();
  await expect(page.locator('#skill-'+skill).getByRole('link',{name:'Build with ChatGPT'})).toBeVisible();
});
