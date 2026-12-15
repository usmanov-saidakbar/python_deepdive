const fs=require('fs');
const {test,expect}=require('./account-fixture');
const {extract}=require('../../lib/zip-writer');
const catalog=require('../../data/preparation-catalog.json');

test('every local exercise downloads as a ZIP to solve on your computer',async({page,request})=>{
  const index=await (await request.get('/downloads/kits/index.json')).json();
  await page.goto('/preparation.html#exercises');
  // Everything at once, from the top of the page.
  const all=page.locator('#kits-all');
  await expect(all).toHaveAttribute('href','/downloads/kits/all.zip');
  await expect(all).toContainText(/Download every exercise \(ZIP · \d+\.\d MB\)/);
  // One link per topic exercise; a download holds its task, starters and nothing else.
  await expect(page.locator('#topic-exercises .kit-link')).toHaveCount(catalog.skills.length);
  const link=page.getByRole('link',{name:'Download Python collections, mutability and functions as a ZIP'});
  await expect(link).toHaveAttribute('href','/downloads/kits/topic-python-core.zip');
  await expect(link).toContainText(/Download \(ZIP · \d+ KB\)/);
  const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
  expect(download.suggestedFilename()).toBe('topic-python-core.zip');
  const files=extract(fs.readFileSync(await download.path()));
  expect(Object.keys(files).sort()).toEqual(['README.md','topics/python-core/README.md','topics/python-core/exercise.py','topics/python-core/requirements.txt','topics/python-core/test_exercise.py'].map(f=>'local-exercises/'+f));
  expect(files['local-exercises/topics/python-core/README.md'].toString()).toContain(catalog.skills.find(s=>s.id==='python-core').exercise);
  expect(fs.statSync(await download.path()).size).toBe(index.kits.find(k=>k.id==='topic-python-core').bytes);
  // Interview task sets and reviewed projects have one too.
  await page.locator('#source-telegram-sql > summary').click();
  await expect(page.locator('#source-telegram-sql .kit-link')).toHaveAttribute('href','/downloads/kits/set-telegram-sql.zip');
  await expect(page.locator('#project-warehouse .kit-link')).toHaveAttribute('href','/downloads/kits/project-warehouse.zip');
  const sql=await request.get('/downloads/kits/set-telegram-sql.zip');
  expect(sql.headers()['content-type']).toBe('application/zip');
  expect(sql.headers()['content-disposition']).toBe('attachment; filename="set-telegram-sql.zip"');
  expect(Object.keys(extract(await sql.body()))).toContain('local-exercises/datasets/practice/load.sql');
  expect((await request.get('/downloads/kits/nope.zip')).status()).toBe(404);
});
