const {test,expect,currentEmail}=require('./account-fixture');
const {existingLearner}=require('./profile-fixture');
const catalog=require('../../data/preparation-catalog.json');
const leetcode=require('../../data/leetcode-plan.json');
const engine=require('../../public/prep-engine');
const today='2026-12-04';
// A saved checklist is kept only while it matches the plan version and settings
// (course-coach.js routineToday); a fresh profile has no level goal.
const stamp=JSON.stringify([3,2,'all',null]);

test('daily problems ask for feedback, persist review dates, allow edits and undo only today',async({page,request})=>{
  await page.clock.install({time:new Date(today+'T12:00:00+05:00')});
  const email=await currentEmail(request),url='/api/leetcode-progress/'+email;
  // LeetCode is for Python only: a saved SQL one would be swapped for another problem.
  const problems=[leetcode.problems.find(p=>p.track!=='sql'&&p.difficulty==='Easy'),catalog.problems.find(p=>p.platform==='DataLemur'),catalog.problems.find(p=>p.platform==='HackerRank')];
  const prior=[['2026-12-01','help']];
  await request.put(url,{data:{log:{[problems[2].id]:prior},routines:{[today]:{stamp,minutes:60,tasks:problems.map((p,i)=>({type:i===2?'review':'practice',problemId:p.id,minutes:15,reason:'Practise and review.'}))}}}});
  await page.goto('/preparation.html');
  const row=p=>page.locator(`#daily-plan .problem-row[data-problem-id="${p.id}"]`);
  const dialog=page.getByRole('dialog',{name:'How did it go?'});
  await expect(page.locator('#daily-plan .problem-row')).toHaveCount(3);
  await row(problems[0]).getByRole('button',{name:'Finish '+problems[0].title}).click();await expect(dialog).toBeVisible();
  // Nothing was attempted today, so there is nothing to remove yet.
  await expect(dialog.locator('#practice-feedback-undo')).toBeHidden();
  await dialog.getByRole('button',{name:'Cancel',exact:true}).click();await expect(row(problems[0])).not.toHaveClass(/done/);
  expect((await(await request.get(url)).json()).log[problems[0].id]).toBeUndefined();
  for(const [i,rating]of ['help','hard','ok'].entries()){
    const p=problems[i];await row(p).locator('.problem-check').click();await expect(dialog).toBeVisible();
    await expect(dialog.locator('#practice-feedback-problem')).toHaveText(p.title);
    const expected=engine.state([...(i===2?prior:[]),[today,rating]],p.difficulty,today).due;
    const option=dialog.locator(`[data-rating="${rating}"]`);const preview=await option.locator('span').textContent();
    await option.click();await expect(dialog).not.toBeVisible();await expect(row(p)).toHaveClass(/done/);
    await expect(row(p).locator('.problem-status')).toContainText(preview);
    await expect.poll(async()=>engine.state((await(await request.get(url)).json()).log[p.id],p.difficulty,today).due).toBe(expected);
  }
  // The fourth task is the day of the data engineering track, which joins every saved plan.
  await expect(page.locator('#today-progress .ring')).toHaveText('3/4');
  await page.reload();for(const p of problems)await expect(row(p)).toHaveClass(/done/);
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'dark'});
  await row(problems[0]).getByRole('button',{name:'Change rating for '+problems[0].title}).click();
  const bounds=await dialog.boundingBox();expect(bounds.x).toBeGreaterThanOrEqual(0);expect(bounds.x+bounds.width).toBeLessThanOrEqual(390);
  await expect(dialog.locator('[data-rating="help"]')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:'/tmp/lms-daily-feedback-dark.png'});
  await dialog.locator('[data-rating="easy"]').click();await expect(row(problems[0]).locator('.problem-status')).toContainText('Easy for me');
  await expect.poll(async()=>(await(await request.get(url)).json()).log[problems[0].id]).toEqual([[today,'easy']]);
  expect(engine.state([[today,'easy']],problems[0].difficulty,today).due>engine.state([[today,'help']],problems[0].difficulty,today).due).toBeTruthy();
  // "Remove today's attempt" restores the earlier log of a re-solve.
  await row(problems[2]).locator('.problem-check').click();
  await dialog.getByRole('button',{name:'Remove today’s attempt'}).click();await expect(dialog).not.toBeVisible();
  await expect(row(problems[2])).not.toHaveClass(/done/);
  await expect.poll(async()=>(await(await request.get(url)).json()).log[problems[2].id]).toEqual(prior);
  await page.reload();await expect(row(problems[2])).not.toHaveClass(/done/);
});

test('a beginner daily exercise is rated and returns with its instructions on the review day',async({page,request})=>{
  await page.clock.install({time:new Date(today+'T12:00:00+05:00')});await existingLearner(page);
  const email=await currentEmail(request),url='/api/leetcode-progress/'+email;
  const saved=await(await request.get(url)).json();
  // The learner's checklist for today holds one "Try it" exercise on python-core.
  const own=JSON.stringify([3,2,'all','data-engineering:strong-middle']);
  await request.put(url,{data:{...saved,routines:{[today]:{stamp:own,minutes:15,tasks:[{type:'apply',skillId:'python-core',minutes:15,reason:'Use the topic once.'}]}}}});
  await page.goto('/preparation.html');
  const exercise=page.locator('#daily-plan .problem-row').first();await expect(exercise).toBeVisible();
  const id=await exercise.getAttribute('data-problem-id');expect(id).toBe('daily:python-core:work');
  await expect(exercise.locator('.problem-meta')).toContainText('Exercise');
  const instructions=await exercise.locator('p.problem-exercise').textContent();expect(instructions.length).toBeGreaterThan(20);
  await exercise.locator('.problem-check').click();await page.locator('#practice-feedback [data-rating="help"]').click();
  await expect(exercise).toHaveClass(/done/);
  await expect.poll(async()=>(await(await request.get(url)).json()).log[id]).toEqual([[today,'help']]);
  await page.reload();await expect(exercise).toHaveClass(/done/);
  expect((await(await request.get(url)).json()).exercises[id].body).toBe(instructions);
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+05:00'));await page.reload();
  const review=page.locator('#daily-plan .problem-row').filter({has:page.getByText(instructions,{exact:true})});
  await expect(review).toHaveCount(1);await expect(review).not.toHaveClass(/done/);
  await expect(review.locator('.problem-meta')).toContainText('Re-solve');
  await review.locator('.problem-check').click();await page.locator('#practice-feedback [data-rating="hard"]').click();
  // A rated review remembers the review date it answered (index 3).
  await expect.poll(async()=>(await(await request.get(url)).json()).log[id]).toEqual([[today,'help'],['2026-12-05','hard',null,'2026-12-05']]);
});
