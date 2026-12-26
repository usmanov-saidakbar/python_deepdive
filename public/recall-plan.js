// Questions on what the learner has already learned, asked again on Today from memory, and as the warm-up of a
// roadmap day's "Learn with ChatGPT" prompt.
//
// Where they come from (nothing is written for this file, so a question is always one the roadmaps ask):
//  - the "Check yourself" lines of the AWS, Data Warehouse, Production, Databricks and Web APIs roadmaps;
//  - the red LMS Checklist questions of the Data Warehouse theory days, word for word (its task days list work to do,
//    not questions);
//  - the checklist questions behind the topics of the Spark course ("asks" in data/roadmap.json).
//
// Only what was learned: a question can be asked only while its own line is ticked on its page. Untick the line and it
// is gone. Today also leaves out the day it plans for today, because that lesson asks its own questions.
//
// ChatGPT checks the answers: Today's button opens it with the questions (AiTutor.recallPrompt), it scores each answer
// 1-5 and ends with a result block, which the learner pastes back (applyResult). The score decides when a question
// returns. Without ChatGPT the learner can rate alone: Forgot, Partly or Knew it.
//
// Saved in the main progress, as maps so that two devices merge well (ProgressPatch):
//  progress.recall = { days: { "2026-12-26": { "aws:d5-26": 0, ... } },  the day's questions, with their place
//                      answers: { "aws:d5-26": { "2026-12-26": 4 } },    ChatGPT's score, or "forgot", "partly", "knew"
//                      missed: { "aws:d5-26": "the price" } }            what ChatGPT said was missing last time
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.RecallPlan=factory();})(globalThis,function(){
  const PER_DAY=5,MINUTES=2,REVIEWS_FIRST=3,KEEP_DAYS=60;
  const RESULTS={forgot:'Forgot',partly:'Partly',knew:'Knew it'};
  // A 4 or 5 ("Knew it") brings a question back after 7 and then 21 days; the third time in a row ends it. A 3
  // ("Partly") brings it back after 3 days, a 1 or 2 ("Forgot") the next day.
  const levelOf=r=>Number.isInteger(r)&&r>=1&&r<=5?(r>=4?'knew':r===3?'partly':'forgot'):RESULTS[r]?r:null;
  const KNEW=[7,21],AFTER={forgot:1,partly:3};
  const TRACKS=['aws','blockm','production','databricks','apis'];
  const CHECK=/^check yourself\b/i,CHECKLIST=/^(checklist|quick summary checklist)\b/i,PLAN=/^(learn|build|practice|check yourself|task|review|course|explain|study note)\b/i,GRADED=/^build — task work/i;
  // Makes sense only on the day itself.
  const SKIP=/\bstill not know\b/i;

  // Every question of the roadmaps that loaded: sources = {aws, blockm, spark, production, databricks, apis}.
  function bank(sources={}){
    const out=[];
    for(const track of TRACKS)for(const day of sources[track]?.days||[]){
      const about={track,dayKey:track+':'+day.key,number:day.number,label:day.label,dayTitle:day.title};
      const graded=track==='blockm'&&day.blocks.some(b=>b.t==='label'&&GRADED.test(b.text));
      const check=[],checklist=[];let part='';
      for(const b of day.blocks){
        // Labels inside an LMS checklist ("1.1. Core Differences") belong to it until a label of the plan comes.
        if(b.t==='label')part=CHECK.test(b.text)?'check':CHECKLIST.test(b.text)?'checklist':PLAN.test(b.text)||part!=='checklist'?'':part;
        else if(b.t==='list'&&part)for(const i of b.items){
          if(!i.id||SKIP.test(i.text)||(part==='checklist'&&(graded||!i.text.includes('?'))))continue;
          (part==='check'?check:checklist).push({...about,id:track+':'+i.id,tick:i.id,kind:part,text:i.text,...(graded?{graded:true}:{})});
        }
      }
      out.push(...check,...checklist);
    }
    for(const day of Array.isArray(sources.spark)?sources.spark:[])
      for(const i of (day.parts||[]).flatMap(p=>(p.activities||[]).flatMap(a=>(a.blocks||[]).flatMap(b=>b.items||[]))))
        (i.id?i.asks||[]:[]).forEach((text,n)=>out.push({track:'spark',dayKey:'spark:d'+day.day,number:day.day,label:'Day '+day.day,dayTitle:day.title,id:`spark:${i.id}#${n}`,tick:i.id,kind:'checklist',text}));
    return out;
  }
  // The questions whose own line is ticked: ticks = {aws:{"d5-26":true}, ...}. skipDay leaves one day out.
  function learned(questions,ticks={},skipDay=''){
    return questions.filter(q=>q.dayKey!==skipDay&&!!ticks[q.track]?.[q.tick]);
  }

  function addDays(date,n){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
  // From the ratings of one question: when it comes back, or that it is finished.
  function state(ratings){
    const list=Object.entries(ratings||{}).filter(([d,r])=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&levelOf(r)).map(([d,r])=>[d,levelOf(r)]).sort(([a],[b])=>a.localeCompare(b));
    let knew=0,next=null;
    for(const [date,result]of list){
      knew=result==='knew'?knew+1:result==='forgot'?0:knew;
      next=result!=='knew'?addDays(date,AFTER[result]):knew>KNEW.length?null:addDays(date,KNEW[knew-1]);
    }
    return {asked:list.length,last:list.at(-1)||null,next,finished:list.length>0&&next===null};
  }

  // n more questions for a date: up to three that are due again, then new ones, then the rest of the due ones.
  // New ones: every learned day gets its first question before any day gets a second, mixing the roadmaps and
  // starting with the day finished last (marks = progress.checked, {"aws:d5":{on}}). `have` are ids already chosen.
  function pick(questions,answers={},date,{n=PER_DAY,have=[],marks={}}={}){
    const taken=new Set(have),st=new Map(questions.map(q=>[q.id,state(answers[q.id])]));
    const due=questions.filter(q=>!taken.has(q.id)&&st.get(q.id).next&&st.get(q.id).next<=date)
      .sort((a,b)=>st.get(a.id).next.localeCompare(st.get(b.id).next));
    const perDay={},perTrack={},count=(map,key)=>{map[key]=(map[key]||0)+1;};
    for(const q of questions){
      if(st.get(q.id).asked||taken.has(q.id))count(perDay,q.dayKey);
      if(taken.has(q.id))count(perTrack,q.track);
    }
    const fresh=questions.filter(q=>!st.get(q.id).asked&&!taken.has(q.id)),out=[];
    const take=q=>{out.push(q);count(perTrack,q.track);};
    due.splice(0,Math.min(n,REVIEWS_FIRST)).forEach(take);
    while(out.length<n&&fresh.length){
      const on=q=>marks[q.dayKey]?.on||'';
      // A stable sort: inside a day the questions keep their order, "Check yourself" first.
      const best=fresh.map((q,i)=>[q,i]).sort(([a,i],[b,j])=>(perDay[a.dayKey]||0)-(perDay[b.dayKey]||0)||(perTrack[a.track]||0)-(perTrack[b.track]||0)||on(b).localeCompare(on(a))||(a.dayKey===b.dayKey?i-j:b.number-a.number||i-j))[0][1];
      const [q]=fresh.splice(best,1);count(perDay,q.dayKey);take(q);
    }
    while(out.length<n&&due.length)take(due.shift());
    return out;
  }

  // The questions of one date, saved once so that they stay the same all day and on every device. Fills the list up
  // to five, or adds `more`. Returns {questions, changed}; an unticked line's question leaves unless it was answered.
  function forDay(recall,questions,ticks,date,{marks={},skipDay='',more=0}={}){
    recall.days||={};recall.answers||={};
    const byId=new Map(questions.map(q=>[q.id,q])),open=new Set(learned(questions,ticks,skipDay).map(q=>q.id));
    const answered=id=>!!recall.answers[id]?.[date];
    const saved=Object.entries(recall.days[date]||{}).sort((a,b)=>a[1]-b[1]).map(([id])=>id);
    const kept=saved.filter(id=>byId.has(id)&&(open.has(id)||answered(id)));
    const want=Math.max(0,PER_DAY-kept.length)+more;
    const added=want?pick([...open].map(id=>byId.get(id)),recall.answers,date,{n:want,have:kept,marks}):[];
    const ids=[...kept,...added.map(q=>q.id)],changed=ids.join()!==saved.join();
    if(changed){
      if(ids.length)recall.days[date]=Object.fromEntries(ids.map((id,i)=>[id,i]));else delete recall.days[date];
      for(const old of Object.keys(recall.days).sort().slice(0,-KEEP_DAYS))delete recall.days[old];
    }
    return {questions:ids.map(id=>byId.get(id)),changed};
  }

  // The result block of ChatGPT: "LMS result 2026-12-26", then lines "aws:d5-26 = 4 | what was missed". Reads it
  // also from a longer text and with small changes of form; a line without a score from 1 to 5 is not a result.
  const RESULT_LINE=/^[\s>*`[-]*((?:aws|blockm|spark|production|databricks|apis):[\w-]+(?:#\d+)?)[\]`*]*\s*[=:]\s*\**([1-5])\**(?:\s*\/\s*5)?\s*(?:[|–—-]\s*(.*?))?[\s`*]*$/;
  function parseResult(text){
    const scores={};
    for(const line of String(text||'').split(/\r?\n/)){
      const m=RESULT_LINE.exec(line);if(!m)continue;
      const missed=(m[3]||'').trim();
      scores[m[1]]={score:Number(m[2]),missed:/^(nothing|none|n\/a)?[.!]?$/i.test(missed)?'':missed.slice(0,200)};
    }
    return {date:(/LMS result\W+(\d{4}-\d{2}-\d{2})/i.exec(text)||[])[1]||null,scores};
  }
  // Saves a pasted result under the day it was asked for (a result may be pasted after midnight), only for that
  // day's questions. Returns how many scores were found and how many of them were saved.
  function applyResult(recall,text,today){
    const {date,scores}=parseResult(text),on=date&&date<=today&&recall.days?.[date]?date:today,asked=recall.days?.[on]||{};
    recall.answers||={};recall.missed||={};let saved=0;
    for(const [id,{score,missed}]of Object.entries(scores)){
      if(!(id in asked))continue;
      (recall.answers[id]||={})[on]=score;saved++;
      if(missed)recall.missed[id]=missed;else delete recall.missed[id];
    }
    return {found:Object.keys(scores).length,saved};
  }

  // Up to three questions to open a roadmap day with, each from another day: one, three and seven days back, or the
  // nearest earlier day with a ticked question. "Check yourself" questions first: they are short, and the prompt
  // is long already. `have` are ids to leave out (Today's own questions).
  function warmup(questions,ticks,track,number,have=[]){
    const skip=new Set(have),before=learned(questions,ticks).filter(q=>q.track===track&&q.number<number&&!skip.has(q.id)),used=new Set(),out=[];
    for(const back of [1,3,7]){
      const days=[...new Set(before.map(q=>q.number))].filter(d=>!used.has(d)).sort((a,b)=>b-a);
      const day=days.find(d=>d<=number-back)??days.at(-1);if(day===undefined)break;
      const all=before.filter(q=>q.number===day),check=all.filter(q=>q.kind==='check'),list=check.length?check:all;used.add(day);
      // A different question of the same day each time it comes up.
      out.push(list[(number+back)%list.length]);
    }
    return out;
  }
  return {PER_DAY,MINUTES,RESULTS,bank,learned,levelOf,state,pick,forDay,parseResult,applyResult,warmup};
});
