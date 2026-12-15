const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('fs');const path=require('path');const {spawnSync}=require('child_process');
const kits=require('../lib/local-kits');const {entry,archive,extract}=require('../lib/zip-writer');
const catalog=require('../data/preparation-catalog.json');const {sets}=require('../data/interview-questions.json');
const {projects}=require('../lib/competence-bank');
const TOP='local-exercises/';
const unzip=id=>extract(kits.zip(id));
const str=(files,name)=>{assert.ok(files[TOP+name],`missing ${name}`);return files[TOP+name].toString('utf8');};

test('the zip writer round-trips text, binary and empty files with their modes, byte for byte',()=>{
 const bin=Buffer.from(Array.from({length:5000},(_,i)=>(i*7919)%256));
 const zip=archive([entry('a/readme.md','héllo '.repeat(500)),entry('a/data.csv.gz',bin),entry('a/run.sh','#!/bin/sh\n',0o755),entry('a/empty.txt','')]);
 const files=extract(zip);
 assert.deepEqual(Object.keys(files),['a/readme.md','a/data.csv.gz','a/run.sh','a/empty.txt']);
 assert.equal(files['a/readme.md'].toString(),'héllo '.repeat(500));
 assert.ok(files['a/data.csv.gz'].equals(bin));
 assert.equal(files['a/run.sh'].mode,0o755);assert.equal(files['a/readme.md'].mode,0o644);
 assert.equal(files['a/empty.txt'].length,0);
 // The same files give the same bytes, so downloads are reproducible.
 assert.ok(zip.equals(archive([entry('a/readme.md','héllo '.repeat(500)),entry('a/data.csv.gz',bin),entry('a/run.sh','#!/bin/sh\n',0o755),entry('a/empty.txt','')])));
 const unzipCmd=spawnSync('unzip',['-v'],{encoding:'utf8'});
 if(unzipCmd.status===0){
  const tmp=fs.mkdtempSync(path.join(require('os').tmpdir(),'kit-'));
  fs.writeFileSync(path.join(tmp,'t.zip'),zip);
  const t=spawnSync('unzip',['-t',path.join(tmp,'t.zip')],{encoding:'utf8'});
  fs.rmSync(tmp,{recursive:true,force:true});
  assert.equal(t.status,0,t.stdout+t.stderr);
 }
});

test('every local exercise has a kit: 39 topic exercises, 4 reviewed projects and 7 interview task sets',()=>{
 const {kits:list,all}=kits.index();
 assert.deepEqual(list.map(k=>k.id).sort(),[...catalog.skills.map(s=>'topic-'+s.id),...projects.map(p=>'project-'+p.id),...sets.map(s=>'set-'+s.id)].sort());
 assert.equal(new Set(list.map(k=>k.folder)).size,list.length);
 for(const k of list){assert.equal(k.url,`/downloads/kits/${k.id}.zip`);assert.ok(k.bytes>500,k.id);}
 assert.equal(all.url,'/downloads/kits/all.zip');
 assert.ok(all.bytes>5e6&&all.bytes<15e6,`all.zip is ${all.bytes} bytes`);
 assert.equal(kits.zip('nope'),null);
 assert.equal(kits.fileName('all'),'local-exercises.zip');assert.equal(kits.fileName('topic-python-core'),'topic-python-core.zip');
});

test('a topic kit has the full task, a checklist, starter files, its data and what to read',()=>{
 for(const skill of catalog.skills){
  const files=unzip('topic-'+skill.id),dir=`topics/${skill.id}/`,readme=str(files,dir+'README.md');
  for(const part of [skill.title,skill.exercise,skill.work,skill.interview])assert.ok(readme.includes(part),`${skill.id}: ${part}`);
  for(const r of skill.resources.filter(r=>/^https?:/.test(r.url)))assert.ok(readme.includes(r.url),skill.id);
  assert.ok(Object.keys(files).every(n=>n.startsWith(TOP)),skill.id);
  const own=Object.keys(files).filter(n=>n.startsWith(TOP+dir)).map(n=>n.slice((TOP+dir).length));
  assert.ok(own.some(n=>/^(exercise\.py|answer\.sql|ANSWER\.md|check_csv\.sh)$/.test(n)),`${skill.id} has no starter: ${own}`);
  for(const nb of skill.resources.filter(r=>r.url.startsWith('/spark-lab/notebooks/')))assert.ok(own.includes(path.basename(nb.url)),skill.id);
  // A kit that runs SQL ships the data and the database to run it on.
  if(own.includes('answer.sql')){assert.ok(files[TOP+'docker-compose.yml'],skill.id);assert.ok(Object.keys(files).some(n=>/datasets\/\w+\/load\.sql$/.test(n)),skill.id);}
  if(own.includes('exercise.py'))assert.ok(own.includes('requirements.txt'),skill.id);
 }
 const sql=unzip('topic-sql-temporal');
 assert.match(str(sql,'topics/sql-temporal/answer.sql'),/SET search_path = work, nb, public;/);
 assert.ok(sql[TOP+'datasets/northbank/transactions.csv.gz']);assert.ok(!sql[TOP+'datasets/practice/load.sql']);
 assert.equal(unzip('topic-shell-git')[TOP+'topics/shell-git/check_csv.sh'].mode,0o755);
 assert.ok(unzip('topic-python-iterators')[TOP+'topics/python-iterators/make_events.py']);
 assert.deepEqual(kits.checklist('Do A. Test B; record C.'),['Do A.','Test B.','Record C.']);
});

test('the load scripts point only at files inside the ZIP',()=>{
 const files=unzip('all');
 for(const d of ['practice','northbank']){
  const load=str(files,`datasets/${d}/load.sql`);
  const paths=[...load.matchAll(/'(?:gzip -dc )?(datasets\/[\w./-]+)'/g)].map(m=>m[1]);
  assert.ok(paths.length>=5,d);
  for(const p of paths)assert.ok(files[TOP+p],`${d}/load.sql reads ${p}, which is not in the ZIP`);
  for(const m of load.matchAll(/^\\ir (\S+)$/gm))assert.ok(files[TOP+`datasets/${d}/`+m[1]],m[1]);
  assert.match(load,/^\\set ON_ERROR_STOP on$/m);
 }
 // The practice seed is the site's own, with its five COPY lines turned into \copy.
 assert.equal((str(files,'datasets/practice/load.sql').match(/^\\copy /gm)||[]).length,5);
 assert.ok(files[TOP+'datasets/practice/customer_orders.csv']===undefined);
 assert.match(str(files,'datasets/practice/load.sql'),/create table customer_orders/);
});

test('interview sets and projects carry every question and deliverable, and no answers',()=>{
 const solutions=fs.readdirSync('public/interview-assets/telegram').filter(f=>/solution/i.test(f)).map(f=>fs.readFileSync(path.join('public/interview-assets/telegram',f)));
 const files=unzip('all');
 for(const [name,data] of Object.entries(files)){
  assert.doesNotMatch(name,/solution/i,name);
  assert.ok(!solutions.some(s=>s.equals(data)),`${name} is a solution file`);
 }
 for(const set of sets){
  const readme=str(files,`interview/${set.id}/README.md`);
  for(const q of set.questions){
   assert.ok(readme.includes(q.title),`${set.id} ${q.id}`);
   if(set.id!=='northbank-stage1')assert.ok(readme.includes(q.body.trim()),`${set.id} ${q.id} body`);
   if(q.solution)assert.ok(!Object.values(files).some(d=>d.toString('utf8').includes(q.solution.trim())),`${set.id} ${q.id} solution leaked`);
  }
 }
 const nb=unzip('set-northbank-stage1'),base='interview/northbank-stage1/';
 for(const f of ['TASKS.md','DATASET.md','sql/00_schema.sql','submission/task01.sql','submission/task07b.sql','docker-compose.yml'])assert.ok(nb[TOP+base+f],f);
 assert.ok(nb[TOP+base+'TASKS.md'].equals(fs.readFileSync('interview/northbank-stage1/TASKS.md')));
 assert.equal(nb[TOP+base+'restore_data.sh'].mode,0o755);
 for(const [i,p] of projects.entries()){
  const readme=str(files,`projects/${i+1}-${p.id}/README.md`);
  for(const part of [p.title,p.drill,...p.deliverables])assert.ok(readme.includes(part),`${p.id}: ${part}`);
  for(const f of ['test-report','failure-drill','performance-report','review-notes'])assert.ok(files[TOP+`projects/${i+1}-${p.id}/docs/${f}.md`],f);
 }
});

test('the all-in-one ZIP holds every kit and each dataset once, identical to the single downloads',()=>{
 const all=unzip('all');
 for(const {id} of kits.index().kits){
  for(const [name,data] of Object.entries(unzip(id))){
   if(name===TOP+'README.md')continue; // lists what that download contains
   assert.ok(all[name]&&all[name].equals(data),`${id}: ${name}`);
  }
 }
 assert.equal(Object.keys(all).filter(n=>n.endsWith('transactions.csv.gz')).length,1);
 assert.ok(kits.zip('topic-sql-plans').equals(kits.zip('topic-sql-plans')));
 const readme=str(all,'README.md');
 for(const k of kits.index().kits)assert.ok(readme.includes('`'+k.folder+'/`'),k.id);
});

test('the Python starters compile',{skip:spawnSync('python3',['--version']).status!==0&&'python3 is not installed'},()=>{
 const files=unzip('all'),tmp=fs.mkdtempSync(path.join(require('os').tmpdir(),'kit-'));
 try{
  const py=Object.keys(files).filter(n=>n.endsWith('.py'));
  assert.ok(py.length>=30);
  for(const n of py){const f=path.join(tmp,n);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,files[n]);}
  const r=spawnSync('python3',['-c','import ast,sys\nfor f in sys.argv[1:]: ast.parse(open(f).read(), f)',...py.map(n=>path.join(tmp,n))],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
