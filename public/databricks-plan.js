// The Databricks roadmap (data/databricks-roadmap.json) as part of the daily plan. While it has
// unfinished days, every study day gets the next roadmap day as one more task after the topic and
// the four problems (CareerPlan.dayPlan), so Today and the career forecast both count it.
//
// A roadmap day is finished when every one of its checklist lines is ticked on the Databricks page.
// Those ticks live in their own store (/api/databricks-roadmap-progress); the planner reads a mark
// in the main progress instead, progress.checked["databricks:d3"], that syncMarks() keeps in step
// with them. A mark made by syncMarks carries src "roadmap", so unticking a line takes it away again.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DatabricksPlan=factory();})(globalThis,function(){
  const markKey=key=>'databricks:'+key;
  const isDone=(checked,key)=>!!checked?.[markKey(key)];

  // What the planner needs of the roadmap: its days in order, without the text.
  function fromRoadmap(roadmap){
    const days=(roadmap?.days||[]).filter(d=>Number(d.minutes)>0).map(d=>({key:d.key,number:d.number,label:d.label,title:d.title,minutes:Number(d.minutes)}));
    return days.length?{days}:null;
  }
  const nextDay=(plan,checked)=>plan?.days.find(d=>!isDone(checked,d.key))||null;
  const left=(plan,checked)=>plan?plan.days.filter(d=>!isDone(checked,d.key)).length:0;

  // The checklist lines of a day: list items and labelled paragraphs that have an id.
  const taskIds=day=>day.blocks.flatMap(b=>b.t==='list'?b.items.map(i=>i.id):b.id?[b.id]:[]);
  // Ticked lines per day, from the roadmap's own progress ({checked:{id:true}}).
  function tally(roadmap,roadmapChecked){
    return Object.fromEntries((roadmap?.days||[]).map(d=>{
      const ids=taskIds(d),ticked=ids.filter(id=>roadmapChecked?.[id]).length;
      return [d.key,{total:ids.length,ticked,complete:ids.length>0&&ticked===ids.length}];
    }));
  }
  // Mirror finished roadmap days into the main progress. Returns true if anything changed.
  function syncMarks(roadmap,roadmapChecked,checked,date){
    let changed=false;
    const counts=tally(roadmap,roadmapChecked);
    for(const [key,c] of Object.entries(counts)){
      const mark=checked[markKey(key)];
      if(c.complete&&!mark){checked[markKey(key)]={done:true,on:date,src:'roadmap'};changed=true;}
      else if(!c.complete&&mark?.src==='roadmap'){delete checked[markKey(key)];changed=true;}
    }
    return changed;
  }
  return {markKey,isDone,fromRoadmap,nextDay,left,taskIds,tally,syncMarks};
});
