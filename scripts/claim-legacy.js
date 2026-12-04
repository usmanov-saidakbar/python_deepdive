// Run only by the server owner, after the learner has registered their account.
require('dotenv').config();
const {createStorage}=require('../lib/storage');
function merge(old,current,key=''){
  if(Array.isArray(old)&&Array.isArray(current)){
    if(key==='attempts')return [...new Map([...old,...current].map(a=>[a.id,a])).values()];
    if([...old,...current].every(a=>Array.isArray(a)&&/^\d{4}-\d{2}-\d{2}$/.test(a[0])))return [...new Map([...old,...current].map(a=>[a[0],a])).values()].sort((a,b)=>a[0].localeCompare(b[0]));
    return current.length?current:old;
  }
  if(old&&current&&typeof old==='object'&&typeof current==='object'&&!Array.isArray(old)&&!Array.isArray(current)){
    const result={...old};for(const [k,v]of Object.entries(current)){if(['__proto__','constructor','prototype'].includes(k))continue;result[k]=k==='profile'&&!v.onboarding?old[k]||v:merge(old[k],v,k);}return result;
  }
  return current??old;
}
(async()=>{
 const email=String(process.argv[2]||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error('Usage: node scripts/claim-legacy.js email@example.com');
 const s=createStorage();if(!s)throw new Error('Database configuration required.');
 try{const user=await s.get('auth:user:'+email);if(!user)throw new Error('Create the password account first.');
  for(const prefix of ['progress','databricks','roadmap','russian','leetcode','interview','anki','competence']){
   const old=await s.get(prefix+':'+email);if(!old)continue;const dest=prefix+':account:'+user.id;
   await s.update(dest,current=>{const result=merge(old,current);if(prefix==='leetcode')for(const [date,routine]of Object.entries(old.routines||{})){if(Object.keys(old.checked||{}).some(k=>k.startsWith('routine:'+date+':')&&old.checked[k]))result.routines[date]=routine;}return result;});
   console.log(prefix+': legacy progress merged; original preserved.');
  }
 }finally{await s.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
