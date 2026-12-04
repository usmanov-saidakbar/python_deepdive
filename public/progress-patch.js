(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.ProgressPatch=factory();})(globalThis,function(){
  const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
  const safe=k=>!['__proto__','prototype','constructor'].includes(k);
  function diff(before={},after={},path=[]){
    if(JSON.stringify(before)===JSON.stringify(after))return [];
    if(path[0]==='log'&&path.length===2&&Array.isArray(after)){
      const a=new Map((Array.isArray(before)?before:[]).map(e=>[e[0],e])),b=new Map(after.map(e=>[e[0],e]));
      return [...new Set([...a.keys(),...b.keys()])].filter(day=>JSON.stringify(a.get(day))!==JSON.stringify(b.get(day))).map(day=>({path,day,value:b.get(day),remove:!b.has(day)}));
    }
    if(object(before)&&object(after))return [...new Set([...Object.keys(before),...Object.keys(after)])].filter(safe).flatMap(k=>!(k in after)?[{path:[...path,k],remove:true}]:diff(before[k],after[k],[...path,k]));
    return [{path,value:after}];
  }
  function apply(current,changes){
    let result=structuredClone(current||{});
    if(!Array.isArray(changes)||changes.length>10000)throw new Error('Invalid progress changes.');
    for(const change of changes){
      if(!Array.isArray(change.path)||change.path.length>20||change.path.some(k=>typeof k!=='string'||!safe(k)))throw new Error('Invalid progress path.');
      if(!change.path.length){result=change.remove?{}:structuredClone(change.value);continue;}
      let at=result;for(const k of change.path.slice(0,-1)){if(!object(at[k]))at[k]={};at=at[k];}
      const key=change.path.at(-1);
      if(change.day){if(change.path[0]!=='log'||typeof change.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(change.day))throw new Error('Invalid solve day.');const entries=new Map((Array.isArray(at[key])?at[key]:[]).map(e=>[e[0],e]));if(change.remove)entries.delete(change.day);else entries.set(change.day,change.value);at[key]=[...entries.values()].sort((a,b)=>a[0].localeCompare(b[0]));continue;}
      if(change.remove)delete at[key];else at[key]=structuredClone(change.value);
    }
    return result;
  }
  return {diff,apply};
});
