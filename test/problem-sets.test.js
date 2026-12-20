const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs');const path=require('path');const {spawnSync}=require('child_process');
const problemSets=require('../lib/problem-sets');const {extract}=require('../lib/zip-writer');
const {sets}=require('../data/interview-questions.json');
const ROOT=path.join(__dirname,'..');
const read=rel=>fs.readFileSync(path.join(ROOT,rel),'utf8');

test('every interview set and ShipFast is a problem set with its tasks in order',()=>{
 const list=problemSets.list();
 assert.deepEqual(list.map(s=>s.id),['shipfast-week2',...sets.map(s=>s.id)]);
 for(const set of sets){
  const ps=problemSets.get(set.id);
  assert.deepEqual(ps.tasks.map(t=>t.code),set.questions.map(q=>q.id),set.id);
  assert.ok(ps.docs.length>=2,set.id);
  assert.ok(ps.howItRuns.length>50,set.id);
 }
 assert.equal(problemSets.get('nope'),null);
});

test('ShipFast: README, DATASET.md and TASKS.md verbatim from the starter kit, and the original stubs',()=>{
 const sf=problemSets.get('shipfast-week2');
 const zip=extract(fs.readFileSync(path.join(ROOT,'public',sf.kit.zip)));
 const kit=name=>zip[`${sf.kit.folder}/${name}`].toString('utf8');
 assert.deepEqual(sf.docs.map(d=>d.title),['README.md','DATASET.md','TASKS.md']);
 for(const d of sf.docs)assert.equal(d.markdown,kit(d.title),d.title);
 assert.deepEqual(sf.tasks.map(t=>t.code),['T1','T2','T3','T4','T5','T6','T7','T8','T9','T10']);
 assert.equal(sf.tasks.reduce((n,t)=>n+t.points,0),100);
 for(const t of sf.tasks){assert.ok(t.parts.length,t.code);assert.ok(sf.files.some(f=>f.name===t.file),`${t.code}: ${t.file}`);}
 // The editor starts from the kit's own stubs: every function still raises NotImplementedError.
 for(const f of sf.files)assert.equal(f.starter,kit(f.name),f.name);
 for(const name of ['parsing','cleaning','events','api','report','load','main'])assert.match(sf.files.find(f=>f.name===`shipfast/${name}.py`).starter,/raise NotImplementedError/);
 assert.ok(fs.existsSync(path.join(ROOT,'public',sf.kit.harness)));
});

test('the ShipFast checks file holds checks only, no implementations, and compiles',()=>{
 const harness=read('public/problem-sets/shipfast-week2/harness.py');
 for(const fn of ['parse_amount','parse_datetime','parse_date','parse_weight','normalize_phone','clean_shipments','read_events','delivery_metrics','carrier_report','load_shipments','get_json','get_rates','get_all_customers'])  // get_rate: T8's test double, as TASKS.md says the tests pass their own
  assert.doesNotMatch(harness,new RegExp(`def ${fn}\\(`),fn);
 for(const task of ['t1','t2','t3','t4','t5','t6','t7','t8','t9','t10'])assert.match(harness,new RegExp(`"${task}": \\[`));
 const py=spawnSync('python3',['-c','import ast,sys; ast.parse(open(sys.argv[1]).read())',path.join(ROOT,'public/problem-sets/shipfast-week2/harness.py')],{encoding:'utf8'});
 if(py.error)return; // no Python on this machine
 assert.equal(py.status,0,py.stderr);
});

test('NorthBank: the three documents verbatim, 11 task files from the templates, and the expected output of each',()=>{
 const nb=problemSets.get('northbank-stage1');
 assert.deepEqual(nb.docs.map(d=>d.title),['README.md','DATASET.md','TASKS.md']);
 for(const d of nb.docs)assert.equal(d.markdown,read(`interview/northbank-stage1/${d.title}`));
 const files=nb.tasks.flatMap(t=>t.files);
 assert.deepEqual(files.map(f=>f.name),['task01','task02','task03','task04','task05','task06','task07a','task07b','task08','task09','task10']);
 const types=new Set(['text','bigint','integer','numeric','date','timestamptz','char(2)','bigint[]']);
 for(const f of files){
  assert.equal(f.starter,read(`interview/northbank-stage1/submission/${f.name}.sql`),f.name);
  assert.ok(f.expected&&f.expected.columns.length>=2,`${f.name}: expected columns`);
  for(const c of f.expected.columns)assert.ok(types.has(c.sqlType),`${f.name}.${c.name}: ${c.sqlType}`);
  assert.ok(f.expected.order.length,`${f.name}: row order`);
  for(const o of f.expected.order)assert.ok(f.expected.columns.some(c=>c.name===o.column),`${f.name}: order by ${o.column}`);
 }
 const by=name=>files.find(f=>f.name===name);
 assert.deepEqual(by('task01').expected.columns.map(c=>[c.name,c.sqlType]),[['issue','text'],['row_count','bigint']]);
 assert.deepEqual(by('task07a').expected.columns.map(c=>c.name),['merchant_id','root_merchant_id','depth','own_net_usd','subtree_net_usd']);
 assert.deepEqual(by('task07b').expected.columns.map(c=>c.name),['merchant_id','reason']);
 assert.deepEqual(by('task08').expected.columns.find(c=>c.name==='path').sqlType,'bigint[]');
 assert.deepEqual(by('task10').expected.order,[{column:'streak_length',desc:true},{column:'customer_id',desc:false}]);
 const manifest=JSON.parse(read('public/datasets/northbank-sample/manifest.json'));
 assert.deepEqual(by('task01').facts.counts,manifest.t1_issue_rows_in_sample);
 assert.equal(Object.keys(by('task01').facts.counts).length,6);
 assert.equal(by('task04').facts.rows,manifest.t4_breaks_in_sample);
 assert.equal(by('task10').facts.rows,100);
});

test('no answers: only the Telegram SQL questions carry their supplied solutions, used for the check',()=>{
 for(const ps of problemSets.all()){
  for(const t of ps.tasks){
   if(ps.id==='telegram-sql'){assert.equal(t.solution,sets.find(s=>s.id==='telegram-sql').questions.find(q=>q.id===t.code).solution);continue;}
   assert.ok(!t.solution,`${ps.id} ${t.code}`);
  }
  assert.doesNotMatch(JSON.stringify(ps),/\/interview-assets\/[^"]*solution/i,ps.id); // no link to a solution notebook
 }
});

// The Docker image is built from the Dockerfile, not from this folder. A file that lib/ reads at run time
// but the image lacks makes every /api/problem-sets request fail with HTTP 500 (it did on the live site,
// where interview/ was excluded), so the files the server reads must be copied and not ignored.
test('the Docker image carries the interview files that problem sets and local kits read', () => {
  const fs = require('fs'), path = require('path');
  const root = path.join(__dirname, '..');
  const ignored = fs.readFileSync(path.join(root, '.dockerignore'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const isIgnored = file => ignored.some(p => file === p || file.startsWith(p.replace(/\/$/, '') + '/'));
  const needed = ['interview/northbank-stage1/README.md', 'interview/northbank-stage1/DATASET.md', 'interview/northbank-stage1/TASKS.md',
    'interview/northbank-stage1/submission/task01.sql', 'interview/northbank-stage1/submission/task07a.sql', 'interview/telegram/card_info.csv'];
  for (const file of needed) {
    assert.ok(fs.existsSync(path.join(root, file)), `${file} exists`);
    assert.ok(!isIgnored(file), `${file} is not in .dockerignore`);
  }
  assert.ok(isIgnored('interview/northbank-stage1/dataset/northbank_public.tar.gz.part-aa'), 'the 107 MB dataset stays out of the image');
  assert.match(fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8'), /^COPY interview \.\/interview$/m);
});
