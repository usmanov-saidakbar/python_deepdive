const {test,expect,currentEmail}=require('./account-fixture');
const {existingLearner}=require('./profile-fixture');
const at=date=>new Date(date+'T10:00:00+05:00');
const cards=page=>page.locator('#daily-plan .deadline-card').evaluateAll(els=>els.map(e=>e.dataset.taskId+(e.classList.contains('done')?' done':'')));
const record=async request=>(await(await request.get(`/api/leetcode-progress/${await currentEmail(request)}`)).json());

test.describe('ShipFast Week 2 comes first',()=>{
  test.use({deadlines:true});
  test('the project replaces the regular day, can be ticked and undone, and tomorrow can be done early',async({page,request})=>{
    await page.clock.install({time:at('2026-12-15')});
    await page.goto('/preparation.html');
    await expect(page.locator('#daily-plan .deadline-card')).toHaveCount(4);
    expect(await cards(page)).toEqual(['setup','t1','t2','t3']);
    await expect(page.locator('#daily-plan .problem-row')).toHaveCount(0);
    await expect(page.locator('#daily-plan .deadline-score')).toContainText('0 / 100');
    // The study buttons teach and hint; they never ask for the graded solution.
    const build=await page.locator('#deadline-t1').getByRole('link',{name:'Build with ChatGPT'}).getAttribute('href');
    expect(build.startsWith('https://chatgpt.com/?q=')).toBeTruthy();
    expect(new URL(build).searchParams.get('q')).toContain("Don't write the solution");
    await page.locator('#deadline-t1').getByRole('button',{name:'Mark T1 done'}).click();
    await expect(page.locator('#deadline-t1')).toHaveClass(/done/);
    await expect(page.locator('#daily-plan .deadline-score')).toContainText('8 / 100');
    await expect.poll(async()=>(await record(request)).checked?.['deadline:shipfast-week2:t1']).toEqual({done:true,on:'2026-12-15'});
    await page.locator('#deadline-t1').getByRole('button',{name:'Undo'}).click();
    await expect(page.locator('#deadline-t1')).not.toHaveClass(/done/);
    await expect.poll(async()=>(await record(request)).checked?.['deadline:shipfast-week2:t1']).toBeUndefined();
    // Tomorrow is a preview until you work on it; then it is saved as it is.
    await page.locator('#day-switch').getByRole('button',{name:'Tomorrow'}).click();
    await expect(page.locator('#today-title')).toHaveText('Tomorrow');await expect(page.locator('#today-sub')).toContainText('preview');
    expect(await cards(page)).toEqual(['t4']);
    await page.locator('#deadline-t4').getByRole('button',{name:'Mark T4 done'}).click();
    await expect(page.locator('#deadline-t4')).toHaveClass(/done/);
    await expect.poll(async()=>{const r=(await record(request)).routines?.['2026-12-16'];return r&&!r.preview&&r.tasks.map(t=>t.taskId).join();}).toBe('t4');
    await page.locator('#day-switch').getByRole('button',{name:'Today'}).click();
    expect(await cards(page)).toEqual(['setup','t1','t2','t3']);
    // Next day: today's unfinished tasks carry over, and the early work shows as done.
    await page.clock.setFixedTime(at('2026-12-16'));await page.reload();
    await expect(page.locator('#daily-plan .deadline-card')).toHaveCount(5);
    expect(await cards(page)).toEqual(['setup','t1','t2','t3','t4 done']);
    await expect(page.locator('#today-progress')).toContainText('1/5');
    await page.goto('/preparation.html#exercises');
    await expect(page.locator('#deadline-exercises .deadline-card')).toHaveCount(12);
    await expect(page.locator('#deadline-task-t4')).toHaveClass(/done/);
  });
  test('anyone can download the starter kit, and each task shows its full description',async({page})=>{
    await page.clock.install({time:at('2026-12-15')});
    await page.goto('/preparation.html');
    // The day's tasks open with the assignment's own text and the stub to fill in.
    const t1=page.locator('#deadline-t1 .deadline-full');
    await expect(t1).toHaveAttribute('open','');
    await expect(t1.locator('.deadline-part h4')).toContainText(['T1–T3 · Parsing (22 points)','ShipFast dataset and business rules','Money (cost)','The stub you fill in']);
    await expect(t1).toContainText('Only one kind, followed by exactly 3 digits');
    await expect(t1.locator('pre')).toContainText('def parse_amount(value)');
    // The kit: one ZIP with the docs, stubs, tests, mock API and data.
    const link=page.locator('#daily-plan .deadline-strip .deadline-download');
    await expect(link).toContainText(/Download the starter kit \(ZIP · \d+\.\d MB\)/);
    const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
    expect(download.suggestedFilename()).toBe('shipfast-week2.zip');
    const size=require('fs').statSync(await download.path()).size;
    expect(size).toBe(require('../../public/projects/shipfast-week2.json').zip.bytes);
    await expect(page.locator('#deadline-setup .deadline-download')).toHaveAttribute('href','/downloads/shipfast-week2.zip');
    // Or solve it in the site: the brief first, then each task with checks.
    await expect(page.locator('#daily-plan .deadline-strip .player-link')).toHaveAttribute('href','/workspace.html?set=shipfast-week2');
    await expect(page.locator('#deadline-t2').getByRole('link',{name:'Solve in the browser'})).toHaveAttribute('href','/workspace.html?set=shipfast-week2&task=t2');
    const about=page.locator('#daily-plan .deadline-about');
    await about.locator('summary').click();
    await expect(about.locator('.deadline-part h4').first()).toHaveText('The story');
    // Local exercises: every task with its description, closed until opened.
    await page.goto('/preparation.html#exercises');
    const t4=page.locator('#deadline-task-t4');
    await t4.locator('.deadline-more > summary').click();await t4.locator('.deadline-full > summary').click();
    await expect(t4.locator('.deadline-full')).toContainText('UNKNOWN_CARRIER');
    await expect(t4.locator('.deadline-full pre')).toContainText('def clean_shipments(');
  });
  test('after the deadline the regular topic and four problems come back',async({page})=>{
    await page.clock.install({time:at('2026-12-21')});
    await page.goto('/preparation.html');
    await expect(page.locator('#daily-plan .problem-row')).toHaveCount(4);
    await expect(page.locator('#daily-plan .deadline-card')).toHaveCount(0);
    await page.goto('/preparation.html#exercises');
    await expect(page.locator('#deadline-section')).toBeHidden();
  });
});

test('a problem from tomorrow\'s plan can be finished today and stays done tomorrow',async({page,request})=>{
  await page.clock.install({time:at('2026-12-04')});await existingLearner(page);
  await page.goto('/preparation.html');await expect(page.locator('#daily-plan .problem-row')).toHaveCount(4);
  const today=await page.locator('#daily-plan .problem-row').evaluateAll(els=>els.map(e=>e.dataset.problemId));
  await page.locator('#day-switch').getByRole('button',{name:'Tomorrow'}).click();
  await expect(page.locator('#day-switch [aria-pressed="true"]')).toHaveText('Tomorrow');
  const row=page.locator('#daily-plan .problem-row').first(),id=await row.getAttribute('data-problem-id');
  await row.locator('.problem-check').click();
  await page.locator('#practice-feedback-options [data-rating="ok"]').click();
  await expect(row).toHaveClass(/done/);await expect(page.locator('#today-title')).toHaveText('Tomorrow');
  await expect.poll(async()=>{const r=await record(request);return [r.routines?.['2026-12-05']?.preview,Object.entries(r.checked||{}).find(([k])=>k.startsWith('routine:2026-12-05:')&&k.endsWith(':'+id))?.[1],r.log?.[id]];})
    .toEqual([undefined,{done:true,on:'2026-12-04'},[['2026-12-04','ok']]]);
  await page.locator('#day-switch').getByRole('button',{name:'Today'}).click();
  expect(await page.locator('#daily-plan .problem-row').evaluateAll(els=>els.map(e=>e.dataset.problemId))).toEqual(today);
  await page.clock.setFixedTime(at('2026-12-05'));await page.reload();
  await expect(page.locator(`#daily-plan .problem-row[data-problem-id="${id}"]`)).toHaveClass(/done/);
});
