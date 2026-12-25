(function(){
  const nativeFetch=window.fetch.bind(window);let user=null;
  const snapshots=new Map(),chains=new Map();
  const progressRoute=/^\/api\/(progress|databricks-progress|databricks-roadmap-progress|apis-roadmap-progress|aws-roadmap-progress|production-roadmap-progress|block-m-roadmap-progress|roadmap-progress|russian-progress|leetcode-progress|interview-progress|anki)\//;
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
  const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));}catch{}};
  const outbox=url=>'lms-outbox:'+user.id+':'+url;
  function headers(init={}){const h=new Headers(init.headers);h.set('X-LMS-Request','1');return h;}
  async function sendChanges(url,entry){
    const response=await nativeFetch(url,{method:'PUT',headers:{'Content-Type':'application/json','X-LMS-Request':'1','X-LMS-Patch':'1'},body:JSON.stringify({changes:entry.changes}),keepalive:JSON.stringify(entry).length<60000});
    // The snapshot represents the page's last local state. A merged server
    // response can contain another device's work that this page has not loaded;
    // using it as the diff baseline would delete that work on the next save.
    if(response.ok){const current=read(outbox(url),null);if(current?.id===entry.id)localStorage.removeItem(outbox(url));}
    return response;
  }
  window.fetch=async(input,init={})=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href),method=(init.method||input.method||'GET').toUpperCase();
    if(url.origin!==location.origin)return nativeFetch(input,init);
    if(method!=='GET'&&method!=='HEAD')init={...init,headers:headers(init)};
    if(!user||!progressRoute.test(url.pathname))return nativeFetch(input,init);
    const key=url.pathname;
    if(method==='GET'){
      const pending=read(outbox(key),null);if(pending)await sendChanges(key,pending).catch(()=>{});
      const response=await nativeFetch(input,init);
      if(response.ok){let data=await response.clone().json();const unsaved=read(outbox(key),null);if(unsaved)data=ProgressPatch.apply(data,unsaved.changes);snapshots.set(key,data);return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});}
      return response;
    }
    if(method==='PUT'){
      const after=JSON.parse(init.body);const before=snapshots.get(key)||{};
      const prior=read(outbox(key),null);const changes=ProgressPatch.compact([...(prior?.changes||[]),...ProgressPatch.diff(before,after)]);
      const entry={id:Date.now()+':'+Math.random(),changes};write(outbox(key),entry);snapshots.set(key,after);
      const run=(chains.get(key)||Promise.resolve()).catch(()=>{}).then(()=>sendChanges(key,entry));chains.set(key,run);return run;
    }
    return nativeFetch(input,init);
  };
  const api=async(path,data)=>{const response=await fetch('/api/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const body=await response.json();if(!response.ok)throw new Error(body.error);return body;};
  window.LMSAuth={
    get user(){return user;},
    key(key){return 'lms:'+user.id+':'+key;},
    async init(){
      const response=await fetch('/api/auth/me');if(!response.ok){location.replace('/login.html');return null;}
      user=await response.json();localStorage.setItem('course-tracker-email',user.email);return user;
    },
    render(holder){holder.innerHTML='';const text=document.createElement('span');text.textContent='Signed in as '+user.email;const button=document.createElement('button');button.type='button';button.className='link-btn';button.textContent='Log out';button.onclick=async()=>{button.disabled=true;try{if(typeof flushSave==='function')flushSave();await Promise.allSettled([...chains.values()]);await api('logout',{});localStorage.removeItem('course-tracker-email');location.replace('/login.html');}catch(e){button.disabled=false;text.textContent=e.message;}};holder.append(text,button);},
    async login(mode,email,password){user=await api(mode,{email,password});return user;},
    async importDevice(){
      for(const [local,prefix]of [['leetcode-progress','leetcode-progress'],['spark-roadmap-progress','roadmap-progress'],['russian-roadmap-progress','russian-progress'],['interview-progress','interview-progress']]){
        const saved=read(local,null);if(!saved)continue;
        const url='/api/'+prefix+'/'+encodeURIComponent(user.email);const response=await fetch(url);const current=await response.json();
        if(Object.keys(current).length===0){const put=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(saved)});if(!put.ok)throw new Error('Could not import saved progress. Retry after signing in.');}
      }
    },
  };
  window.addEventListener('online',()=>{if(user)for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i),prefix='lms-outbox:'+user.id+':';if(key.startsWith(prefix)){const value=read(key,null);if(value)sendChanges(key.slice(prefix.length),value).catch(()=>{});}}});
})();
