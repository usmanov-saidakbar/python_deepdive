const {test,expect,currentEmail}=require('./account-fixture');
const {existingLearner}=require('./profile-fixture');
const catalog=require('../../data/preparation-catalog.json');
const leetcode=require('../../data/leetcode-plan.json');
const engine=require('../../public/prep-engine');
const today='2026-12-04';

test('daily problems ask for feedback, persist review dates, allow edits and undo only today',async({page,request})=>{
  await page.clock.install({time:new Date(today+'T12:00:00+05:00')});
  const email=await currentEmail(request),url='/api/leetcode-progress/'+email;
  const problems=[leetcode.problems[0],catalog.problems.find(p=>p.platform==='DataLemur'),catalog.problems.find(p=>p.platform==='HackerRank')];
  const prior=[['2026-12-01','help']];
  await request.put(url,{data:{profile:{onboarding:{version:1,answers:{}}},log:{[problems[2].id]:prior},routines:{[today]:{budget:60,tasks:problems.map((p,i)=>({type:i===2?'review':'practice',problemId:p.id,minutes:15,reason:'Practise and review.'}))}}}});
  await page.goto('/preparation.html');
  const card=p=>page.locator('#daily-plan [data-problem-id]').filter({has:page.getByRole('heading',{name:p.title,exact:true})});
  const dialog=page.getByRole('dialog',{name:'How was it?'});
  await card(problems[0]).getByRole('checkbox').click();await expect(dialog).toBeVisible();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(card(problems[0]).getByRole('checkbox')).not.toBeChecked();
  expect((await(await request.get(url)).json()).log[problems[0].id]).toBeUndefined();
  for(const [i,rating]of ['help','hard','ok'].entries()){
    const p=problems[i];await card(p).getByRole('checkbox').click();await expect(dialog).toBeVisible();
    await expect(dialog.locator('#practice-feedback-problem')).toHaveText(p.title);
    const expected=engine.state([...(i===2?prior:[]),[today,rating]],p.difficulty,today).due;
    const option=dialog.locator(`[data-rating="${rating}"]`);const preview=await option.locator('span').textContent();
    await option.click();await expect(dialog).not.toBeVisible();await expect(card(p).getByRole('checkbox')).toBeChecked();
    await expect(card(p).locator('.daily-practice-feedback')).toContainText(preview);
    await expect.poll(async()=>engine.state((await(await request.get(url)).json()).log[p.id],p.difficulty,today).due).toBe(expected);
  }
  await page.reload();for(const p of problems)await expect(card(p).getByRole('checkbox')).toBeChecked();
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'dark'});
  await card(problems[0]).getByRole('button',{name:'Change rating'}).click();
  const bounds=await dialog.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(390);
  await expect(dialog.locator('[data-rating="help"]')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:'/tmp/lms-daily-feedback-dark.png'});
  await dialog.locator('[data-rating="easy"]').click();await expect(card(problems[0]).locator('.daily-practice-feedback')).toContainText('Easy for me');
  await expect.poll(async()=>(await(await request.get(url)).json()).log[problems[0].id]).toEqual([[today,'easy']]);
  expect(engine.state([[today,'easy']],problems[0].difficulty,today).due>engine.state([[today,'help']],problems[0].difficulty,today).due).toBeTruthy();
  await card(problems[2]).getByRole('checkbox').uncheck();await expect(card(problems[2]).getByRole('checkbox')).not.toBeChecked();
  await expect.poll(async()=>(await(await request.get(url)).json()).log[problems[2].id]).toEqual(prior);
  await page.reload();await expect(card(problems[2]).getByRole('checkbox')).not.toBeChecked();
});

test('a beginner daily exercise is rated and returns with its instructions on the review day',async({page,request})=>{
  await page.clock.install({time:new Date(today+'T12:00:00+05:00')});await existingLearner(page);
  const email=await currentEmail(request),url='/api/leetcode-progress/'+email;
  await page.goto('/preparation.html');
  const exercise=page.locator('#daily-plan [data-problem-id]').first();await expect(exercise).toBeVisible();
  const id=await exercise.getAttribute('data-problem-id');expect(id).toMatch(/^daily:/);
  const instructions=await exercise.locator('p.activity-note').textContent();
  await exercise.getByRole('checkbox').click();await page.locator('#practice-feedback [data-rating="help"]').click();
  await expect(exercise.getByRole('checkbox')).toBeChecked();
  await expect.poll(async()=>(await(await request.get(url)).json()).log[id]).toEqual([[today,'help']]);
  await page.reload();await expect(exercise.getByRole('checkbox')).toBeChecked();
  const saved=await(await request.get(url)).json();expect(saved.exercises[id].body).toBe(instructions);
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+05:00'));await page.reload();
  const review=page.locator('#daily-plan [data-problem-id]').filter({has:page.getByText(instructions,{exact:true})});
  await expect(review).toHaveCount(1);await expect(review.getByRole('checkbox')).not.toBeChecked();
  await review.getByRole('checkbox').click();await page.locator('#practice-feedback [data-rating="hard"]').click();
  // A rated review remembers the review date it answered (index 3).
  await expect.poll(async()=>(await(await request.get(url)).json()).log[id]).toEqual([[today,'help'],['2026-12-05','hard',null,'2026-12-05']]);
});
