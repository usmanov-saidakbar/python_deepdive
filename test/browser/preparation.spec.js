const { test, expect } = require('@playwright/test');

test('growth recommendations, multi-platform practice, evidence and local/server persistence', async ({ page, browser, request }) => {
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/preparation.html');
  await expect(page.getByRole('heading',{name:'Your data engineering growth path'})).toBeVisible();
  await expect(page.locator('#daily-plan')).toContainText('Python collections');
  await expect(page.locator('#daily-plan')).toContainText('SQL grain');
  await expect(page.locator('#skill-path > details')).toHaveCount(31);
  await page.locator('#prep-focus').selectOption('SQL');
  const skill=page.locator('#skill-sql-basics');
  await skill.locator('summary').click();
  await skill.getByRole('button',{name:'Understood',exact:true}).click();
  await expect(skill.getByRole('button',{name:'Understood',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#daily-plan')).toContainText('Practise');
  await page.locator('#library-platform').selectOption('DataLemur');
  await expect(page.locator('#library-results > ul > li')).toHaveCount(4);
  await page.locator('#library-results .lc-rate-help').first().click();
  await expect(page.locator('#library-results .lc-status').filter({hasText:'Needed help today'})).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#skill-sql-basics summary')).toContainText('Understood');
  await page.locator('#library-platform').selectOption('HackerRank');
  await expect(page.locator('#library-results > ul > li')).toHaveCount(5);
  await page.locator('#library-platform').selectOption('Telegram exercises');
  await page.locator('#library-search').fill('telegram-sql');
  await expect(page.locator('#library-results > ul > li')).toHaveCount(4);
  await page.locator('#library-results .prep-question > summary').first().click();
  await expect(page.locator('#library-results .md-code').first()).toBeVisible();
  const reveal=page.locator('#library-results').getByText('Reveal supplied solution',{exact:true}).first();
  await expect(reveal).toBeVisible();
  await expect(reveal.locator('..')).not.toHaveAttribute('open','');
  await page.locator('#library-difficulty').selectOption('Easy');
  await expect(page.locator('#library-results > ul > li')).toHaveCount(1);
  await page.locator('#library-results .prep-classification > summary').click();
  await expect(page.locator('#library-results')).toContainText('One self-join');
  await page.locator('#skill-sql-basics > summary').click();
  await skill.getByRole('button',{name:'Applied at work / in a lab'}).click();
  await expect(skill.getByRole('button',{name:'Understood',exact:true})).toHaveAttribute('aria-pressed','true');
  await skill.locator('textarea').fill('Built daily metrics from customer_orders; tested repeated orders and NULL customers.');
  await skill.getByRole('button',{name:'Applied at work / in a lab'}).click();
  await expect(skill.getByRole('button',{name:'Applied at work / in a lab'})).toHaveAttribute('aria-pressed','true');
  await page.reload();
  await expect(page.locator('#skill-sql-basics summary')).toContainText('Applied');
  const email=`codex-ui-${Date.now()}@example.test`;
  await page.locator('#email-input').fill(email);
  await page.locator('#email-submit').click();
  await expect(page.locator('#account')).toContainText(email);
  await expect.poll(async()=> (await (await request.get(`/api/leetcode-progress/${email}`)).json()).skills?.['sql-basics']?.level).toBe(2);
  const other=await browser.newContext();
  await other.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
  const fresh=await other.newPage();
  await fresh.goto('/preparation.html');
  await expect(fresh.locator('#skill-sql-basics summary')).toContainText('Applied');
  await other.close();
  expect(errors).toEqual([]);
});

test('all progress namespaces persist through the frontend proxy and validate input',async({request})=>{
  const email=`codex-compose-${Date.now()}@example.test`;
  for(const route of ['progress','databricks-progress','roadmap-progress','russian-progress','leetcode-progress','interview-progress','anki']) {
    const url=`/api/${route}/${email}`;
    expect((await request.put(url,{data:{test:true,notes:'persistent JSONB'}})).ok()).toBeTruthy();
    expect(await (await request.get(url)).json()).toEqual({test:true,notes:'persistent JSONB'});
  }
  expect((await request.put('/api/leetcode-progress/not-an-email',{data:{}})).status()).toBe(400);
  expect((await request.put(`/api/leetcode-progress/${email}`,{data:[]})).status()).toBe(400);
  expect(await (await request.get('/api/health')).json()).toMatchObject({ok:true,storage:'postgres'});
});

test('old URL redirects, imported assets load and the preparation page fits mobile',async({page,request})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/leetcode.html');
  await expect(page).toHaveURL(/preparation\.html$/);
  await expect(page.getByRole('heading',{name:'Interview Preparation',exact:true})).toBeVisible();
  await expect(page.locator('#skill-path > details')).toHaveCount(31);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  const sets=await (await request.get('/api/interview-questions')).json();
  for(const set of sets.sets)for(const link of [...(set.downloads||[]),...set.questions.flatMap(q=>q.downloads||[])])if(link.url.startsWith('/'))expect((await request.get(link.url)).ok()).toBeTruthy();
});
