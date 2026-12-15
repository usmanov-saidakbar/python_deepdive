// Exercises that used to need downloads run online: PostgreSQL (PGlite) and Python (Pyodide)
// load from cdn.jsdelivr.net inside the page; PySpark notebooks open there too (SQLFrame on DuckDB),
// with Google Colab as the real-Spark option.
const {existingLearner}=require('./profile-fixture');
const { test, expect, currentEmail, regularPlan } = require('./account-fixture');
const COLAB='https://colab.research.google.com/github/usmanov-saidakbar/python_deepdive/blob/main/public/spark-lab/notebooks/';
const seedEmail=async(page,email)=>page.addInitScript(email=>localStorage.setItem('course-tracker-email',email),email);
// The suite adds X-LMS-Request to every request; on a cross-origin module import that forces a CORS
// preflight jsDelivr refuses. Learners' browsers never send it, so runtime tests use a context without it.
const online=test.extend({
  cdnPage:async({browser,context,request},use,testInfo)=>{
    const ok=await request.get('https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.2/package.json').then(r=>r.ok()).catch(()=>false);
    testInfo.skip(!ok,'The online runtimes load from cdn.jsdelivr.net, which is unreachable');
    testInfo.setTimeout(90000);
    const plain=await browser.newContext({baseURL:testInfo.project.use.baseURL,timezoneId:'Asia/Samarkand',extraHTTPHeaders:{}});
    await plain.addCookies(await context.cookies());
    await regularPlan(plain);
    await use(await plain.newPage());
    await plain.close();
  },
});

test('real questions, sources and notebooks link to online runtimes instead of downloads',async({page,request})=>{
  await existingLearner(page);
  const questions=await(await request.get('/api/interview-questions')).json();
  const raw=questions.sets.flatMap(s=>[...(s.downloads||[]),...s.questions.flatMap(q=>q.downloads||[])]).map(d=>d.url);
  expect(raw.filter(u=>/\.(txt|py)$/.test(u))).toEqual([]);
  await page.goto('/preparation.html#exercises');
  const source=page.locator('#source-telegram-python-lists');
  await source.locator(':scope > summary').click();
  await expect(source.getByRole('link',{name:'Open online workspace ↗'})).toHaveAttribute('href','/workspace.html?notebook=%2Finterview-assets%2Ftelegram%2Flist_Assignment.ipynb');
  await expect(source.getByRole('link',{name:'Solutions notebook (online)'})).toHaveAttribute('href',/list_assignment_solution\.ipynb$/);
  await page.locator('#source-telegram-sql > summary').click();
  const row=page.locator('#source-telegram-sql .lc-row').filter({hasText:'Tournament standings'}).first();
  await expect(row.getByRole('link',{name:'Solve online ↗'})).toHaveAttribute('href','/workspace.html?q=real%3Atelegram-sql%3AD1');
  await page.goto('/roadmap.html');
  expect(await page.evaluate(()=>renderLink('Notebook','/spark-lab/notebooks/zillacode_prep_day12.ipynb').href)).toMatch(/\/workspace\.html\?notebook=%2Fspark-lab%2Fnotebooks%2Fzillacode_prep_day12\.ipynb$/);
  expect(await page.evaluate(()=>OnlineRuntime.practice({id:'lab:spark-window'},'PySpark'))).toEqual({url:'/workspace.html?q=lab%3Aspark-window',label:'Solve online'});
  for(const file of ['zillacode_prep_day12','zillacode_prep_day13','zillacode_prep_day14_15']){
    const nb=await(await request.get(`/spark-lab/notebooks/${file}.ipynb`)).json();
    const setup=nb.cells.find(c=>c.cell_type==='code');
    expect(setup.id).toBe('colab-setup');expect(setup.source.join('')).toContain('pyspark==4.2.0');
  }
});

online('SQL questions run in PostgreSQL in the browser and check against the supplied solution',async({cdnPage:page,request})=>{
  const sql=(await(await request.get('/api/interview-questions')).json()).sets.find(s=>s.id==='telegram-sql').questions[0];
  await page.goto('/workspace.html?q=real%3Atelegram-sql%3AD1');
  await page.getByRole('button',{name:'Run ▶'}).click();
  await expect(page.locator('.ws-table tbody tr')).toHaveCount(5,{timeout:60000});
  await page.locator('.ws-editor').first().fill(sql.solution);
  await page.getByRole('button',{name:'Check against the solution'}).click();
  await expect(page.locator('.ws-ok')).toContainText('Same rows as the supplied solution');
  await page.locator('.ws-editor').first().fill('select 1;\nselect nope from icc_world_cup;');
  await page.getByRole('button',{name:'Run ▶'}).click();
  await expect(page.locator('.ws-output .ws-error')).toContainText('column "nope" does not exist (line 2, column 8)');
  await page.reload();
  await expect(page.locator('.ws-editor').first()).toHaveValue(/select nope/);
});

online('NorthBank runs on the sample in a read-only nb schema, file by file like the grader',async({cdnPage:page})=>{
  await page.goto('/workspace.html?q=real%3Anorthbank-stage1%3AT4');
  await expect(page.getByRole('tab',{name:'task04.sql'})).toHaveAttribute('aria-selected','true');
  await page.locator('.ws-editor').first().fill(`select current_user, current_setting('search_path') as path, (select count(*) from nb.aml_alerts) as alerts;`);
  await page.getByRole('button',{name:'Run this file ▶'}).click();
  await expect(page.locator('.ws-table')).toContainText('intern',{timeout:60000});
  await expect(page.locator('.ws-table')).toContainText('work, nb, public');
  await page.locator('.ws-editor').first().fill('create index on nb.transactions (account_id);');
  await page.getByRole('button',{name:'Run this file ▶'}).click();
  await expect(page.locator('.ws-output .ws-error')).toContainText('must be owner of table transactions');
});

online('Python questions run in the browser with input() lines',async({cdnPage:page})=>{
  await page.goto('/workspace.html?q=real%3Atelegram-control-flow%3AQ1');
  await page.locator('.ws-editor').first().fill("n = int(input('Number: '))\nprint('positive' if n > 0 else 'not positive')\nn * 2");
  await page.locator('.ws-stdin-text').fill('5');
  await page.getByRole('button',{name:'Run ▶'}).click();
  await expect(page.locator('.ws-console')).toHaveText('Number: 5\npositive\n10\n',{timeout:60000});
});

online('a practical check runs the learner\'s Python in the browser and fills the answer',async({cdnPage:page,request})=>{
  const {expected}=require('../../lib/competence');const email=await currentEmail(request);
  await existingLearner(page);await seedEmail(page,email);await page.goto('/preparation.html#exercises');
  await page.locator('.evidence-section').filter({has:page.locator('summary').filter({hasText:'Practical output checks'})}).locator('summary').first().click();
  const pending=page.waitForResponse(r=>r.url().endsWith('/attempts')&&r.request().method()==='POST');
  await page.locator('#practical-checks .evidence-domain').first().getByRole('button',{name:'Open new variant'}).click();
  const attempt=await(await pending).json();expect(attempt.labId).toBe('python-batch');
  await expect(page.locator('#lab-code')).toHaveValue(/def solve_case/);
  await page.locator('#lab-code').fill(`import json, sys
from decimal import Decimal

def solve_case(case):
    latest = {}
    for e in case['events']:
        if e['event_id'] not in latest or e['ingested_at'] > latest[e['event_id']]['ingested_at']:
            latest[e['event_id']] = e
    totals = {}
    for e in latest.values():
        if e['status'] == 'completed':
            row = totals.setdefault(e['customer_id'], {'customer_id': e['customer_id'], 'count': 0, 'total_cents': 0})
            row['count'] += 1
            row['total_cents'] += int(Decimal(e['amount']) * 100)
    return sorted(totals.values(), key=lambda r: r['customer_id'])

print(json.dumps({'outputs': [solve_case(c) for c in json.load(sys.stdin)['cases']]}))`);
  await page.locator('#lab-run').click();
  await expect(page.locator('#lab-console')).toContainText('case outputs copied',{timeout:60000});
  expect(JSON.parse(await page.locator('#lab-output').inputValue())).toEqual({outputs:attempt.cases.map(c=>expected('python-batch',c))});
  await page.locator('#lab-next').click();await page.locator('#submit-evidence').click();
  await expect(page.locator('#session-body')).toContainText('check passed');
});

test('a PySpark notebook opens as editable cells with a Colab option, without downloading',async({page})=>{
  await existingLearner(page);
  await page.goto('/workspace.html?notebook=%2Fspark-lab%2Fnotebooks%2Fzillacode_prep_day12.ipynb');
  await expect(page.locator('textarea.ws-editor').first()).toBeEditable();
  expect(await page.locator('textarea.ws-editor').count()).toBeGreaterThan(20);
  await expect(page.getByRole('link',{name:/Google Colab/}).first()).toHaveAttribute('href',COLAB+'zillacode_prep_day12.ipynb');
  await expect(page.getByRole('button',{name:/Run all/}).first()).toBeVisible();
});
