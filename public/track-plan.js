// The data engineering track of the daily plan, in this order: setup and Days 1-8 of the AWS roadmap
// (data/aws-roadmap.json, the aws.html page: the basics of every AWS tool), then the Data Warehouse roadmap
// (data/block-m-roadmap.json, the data-warehouse.html page: a graded module of the Innowise course), then the rest of
// the AWS roadmap, in depth, then the Spark course (data/roadmap.json, the Spark roadmap page), then Zillacode's 52 problems
// (data/zillacode-problems.json, four a day, easiest first), then the Production roadmap (data/production-roadmap.json, the
// production.html page: what job posts ask of a strong middle engineer and no other roadmap teaches), then the Databricks roadmap
// (data/databricks-roadmap.json), then the Web APIs roadmap (data/apis-roadmap.json, the apis.html page). While the track has
// unfinished days, every study day gets its next one as one more task after the topic and the four
// problems (CareerPlan.dayPlan), so Today and the career forecast both count it.
//
// The AWS roadmap is one track in two parts: its days share the page and the "aws:" keys, and PARTS puts the
// basics before the Data Warehouse roadmap and the rest after it. Days left and end dates are counted per part.
//
// What marks a track day done, in progress.checked:
//  - an AWS roadmap day: "aws:d3", mirrored from aws.html like the other roadmap days below;
//  - a Data Warehouse roadmap day: "blockm:d3", mirrored from data-warehouse.html like the other roadmap days below
//    ("blockm" is its internal key: the module is Block M in the course LMS, and saved marks use it);
//  - a Spark course day: "spark:d3", mirrored by syncMarks() when every required item of the day is
//    ticked on the Spark roadmap page (items titled "optional" are not required);
//  - a Databricks roadmap day: "databricks:d3", mirrored the same way from the Databricks page;
//  - a Production roadmap day: "production:d3", mirrored the same way from production.html;
//  - a Web APIs roadmap day: "apis:d3", mirrored the same way from apis.html;
//  - a set of Zillacode problems: each of its problems, "zillacode:12", ticked on Today.
// A mark made by syncMarks carries src "roadmap", so unticking a line on its page takes it away again.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.TrackPlan=factory();})(globalThis,function(){
  const ZILLACODE_PER_DAY=4;
  const AWS_BASICS_LAST_DAY=8;
  // The parts of the track, in the order they are planned. A part is a whole track, except for AWS.
  const PARTS=['awsBasics','blockm','aws','spark','zillacode','production','databricks','apis'];
  const NAMES={aws:'AWS roadmap',blockm:'Data Warehouse roadmap',spark:'Spark course',zillacode:'Zillacode',production:'Production roadmap',databricks:'Databricks roadmap',apis:'Web APIs roadmap'};
  // Tracks whose days come from a day-by-day roadmap JSON (scripts/build_databricks_roadmap.py).
  const ROADMAP_TRACKS=['aws','blockm','production','databricks','apis'];
  const problemKey=number=>'zillacode:'+number;
  // "≈ 1 h 25 min", "≈ 3 h", "≈ 45 min" → minutes.
  function minutesOf(text){
    const s=String(text||''),h=/(\d+)\s*h\b/.exec(s),m=/(\d+)\s*min/.exec(s);
    return (h?Number(h[1])*60:0)+(m?Number(m[1]):0);
  }

  // What the planner needs of each source: its days in order, without the text.
  function sparkDays(roadmap){
    return (Array.isArray(roadmap)?roadmap:[]).map(d=>({key:'spark:d'+d.day,track:'spark',number:d.day,label:'Day '+d.day,title:d.title,minutes:minutesOf(d.time)})).filter(d=>d.minutes>0);
  }
  function zillacodeDays(list){
    const problems=list?.problems||[],days=[];
    for(let i=0;i<problems.length;i+=ZILLACODE_PER_DAY){
      const set=problems.slice(i,i+ZILLACODE_PER_DAY),number=days.length+1;
      const levels=['Easy','Medium','Hard'].map(d=>[d,set.filter(p=>p.difficulty===d).length]).filter(([,n])=>n);
      days.push({key:'zillacode:set'+number,track:'zillacode',number,label:'Set '+number,
        title:`${levels.map(([d,n])=>`${n} ${d}`).join(' and ')} problem${set.length===1?'':'s'}`,
        minutes:set.reduce((n,p)=>n+(Number(p.minutes)||0),0),problems:set.map(p=>p.number)});
    }
    return days;
  }
  function roadmapDays(track,roadmap){
    return (roadmap?.days||[]).filter(d=>Number(d.minutes)>0).map(d=>({key:track+':'+d.key,track,number:d.number,label:d.label,title:d.title,minutes:Number(d.minutes)}));
  }
  // The whole track, or null when there is nothing to plan.
  function build({aws,blockm,spark,zillacode,production,databricks,apis}={}){
    const all=[...roadmapDays('aws',aws),...roadmapDays('blockm',blockm),...sparkDays(spark),...zillacodeDays(zillacode),...roadmapDays('production',production),...roadmapDays('databricks',databricks),...roadmapDays('apis',apis)];
    const days=PARTS.flatMap(part=>all.filter(d=>partOf(d)===part));
    return days.length?{days}:null;
  }

  // A day of the plan ({key}) or a planned task ({dayKey}).
  const keyOf=day=>day.key||day.dayKey;
  // The part it belongs to, from its key, so that saved tasks know it too: "aws:d8" is the basics, "aws:d9" is not.
  const partOf=day=>day.track!=='aws'?day.track:Number(keyOf(day).slice('aws:d'.length))<=AWS_BASICS_LAST_DAY?'awsBasics':'aws';
  const isDone=(checked,day)=>day.problems?day.problems.every(n=>!!checked?.[problemKey(n)]):!!checked?.[keyOf(day)];
  const nextDay=(plan,checked)=>plan?.days.find(d=>!isDone(checked,d))||null;
  // Unfinished days, of the whole track or of one part of it.
  const left=(plan,checked,part)=>plan?plan.days.filter(d=>(!part||partOf(d)===part)&&!isDone(checked,d)).length:0;
  const total=(plan,part)=>plan?plan.days.filter(d=>partOf(d)===part).length:0;
  // Record a day as done (the forecast and tomorrow's preview do this for the days they plan).
  function markDone(checked,day,mark){
    if(day.problems){for(const n of day.problems)if(!checked[problemKey(n)])checked[problemKey(n)]=mark;}
    else checked[keyOf(day)]=mark;
  }
  // Saved plans from before the Spark course and Zillacode joined have type "databricks" tasks.
  function fromLegacy(t){
    if(t?.type!=='databricks')return t;
    const key=String(t.dayKey||'');
    return {...t,type:'track',track:'databricks',dayKey:key.startsWith('databricks:')?key:'databricks:'+key};
  }

  // The lines a day needs ticked on its own page, by the track day's key.
  const OPTIONAL=/\boptional\b/i;
  function pageDays(track,source){
    if(track==='spark')return (Array.isArray(source)?source:[]).map(d=>['spark:d'+d.day,
      (d.parts||[]).flatMap(p=>(p.activities||[]).flatMap(a=>(a.blocks||[]).flatMap(b=>b.items||[]))).filter(i=>i.id&&!OPTIONAL.test(i.title||'')).map(i=>i.id)]);
    if(ROADMAP_TRACKS.includes(track))return (source?.days||[]).map(d=>[track+':'+d.key,
      d.blocks.flatMap(b=>b.t==='list'?b.items.map(i=>i.id):b.id?[b.id]:[])]);
    return [];
  }
  // Ticked lines per day, from a page's own progress ({checked:{id:true}}).
  function tally(track,source,ticks){
    return Object.fromEntries(pageDays(track,source).map(([key,ids])=>{
      const ticked=ids.filter(id=>ticks?.[id]).length;
      return [key,{total:ids.length,ticked,complete:ids.length>0&&ticked===ids.length}];
    }));
  }
  // Mirror a page's finished days into the main progress. Returns true if anything changed.
  function syncMarks(track,source,ticks,checked,date){
    let changed=false;
    for(const [key,c] of Object.entries(tally(track,source,ticks))){
      const mark=checked[key];
      if(c.complete&&!mark){checked[key]={done:true,on:date,src:'roadmap'};changed=true;}
      else if(!c.complete&&mark?.src==='roadmap'){delete checked[key];changed=true;}
    }
    return changed;
  }
  return {ZILLACODE_PER_DAY,PARTS,NAMES,ROADMAP_TRACKS,partOf,problemKey,minutesOf,sparkDays,zillacodeDays,roadmapDays,build,isDone,nextDay,left,total,markDone,fromLegacy,tally,syncMarks};
});
