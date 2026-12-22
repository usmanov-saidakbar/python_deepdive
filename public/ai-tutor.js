// "Learn with ChatGPT / Claude": a prompt for one topic or exercise, opened in a
// new chat with the message box already filled in.
// ChatGPT pre-fills from ?q= on chatgpt.com (undocumented); Claude documents ?q=
// for claude://claude.ai/new links and the web app reads the same parameter.
// The caller also copies the prompt, so it can be pasted if a site ignores ?q=.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.AiTutor=factory();})(globalThis,function(){
  const LEVELS=['','Junior','Middle','Strong Middle'];
  const TOOLS={
    chatgpt:{name:'ChatGPT',url:q=>'https://chatgpt.com/?q='+encodeURIComponent(q)},
    claude:{name:'Claude',url:q=>'https://claude.ai/new?q='+encodeURIComponent(q)},
  };
  // Only public web pages: the course's own notebooks are not reachable from a chat.
  function docLinks(skill){return (skill.resources||[]).filter(r=>/^https:\/\//.test(r.url)).map(r=>r.url);}
  function docsLine(skill){
    const links=docLinks(skill);
    return links.length?`Base everything on the official documentation and link the exact sections you use: ${links.join(' , ')}`
      :'Base everything on the official documentation of the tools involved and link the exact sections you use.';
  }
  function level(skill){return LEVELS[skill.level]||'Junior';}
  // kind: learn (first study), build (apply it in code), explain (interview practice).
  function prompt(kind,{skill,lessons=[],exercise=''}){
    const title=skill.title,area=skill.area;
    if(kind==='build')return [
      `I'm a junior data engineer practising "${title}" (${area}, ${level(skill)} level).`,
      `My exercise: ${exercise||skill.exercise}`,
      `Don't write the full solution. First explain in short which concepts the exercise needs, with one small example each. Then give me a step-by-step plan and one hint per step, and wait for my code. When I paste it, review it like a senior data engineer: correctness, edge cases, readability and performance, and show the improved version only after my second try.`,
      docsLine(skill),
    ].join('\n\n');
    if(kind==='explain')return [
      `Act as an interviewer for a ${level(skill)} data engineer role and test me on "${title}" (${area}).`,
      `Start with this question: ${skill.interview}`,
      `Ask one question at a time and wait for my answer. After each answer: score it 1–5, say what was missing or wrong, and give a short model answer with a code example where it helps. Then ask a deeper follow-up. Stop after 4 questions and list what I should review.`,
      docsLine(skill),
    ].join('\n\n');
    const parts=lessons.length?lessons.map((l,i)=>`${i+1}. ${l.title}`).join('\n'):`1. What it is and why a data engineer needs it\n2. How it works under the hood\n3. How it is used at work: ${skill.work}`;
    return [
      `I'm a junior data engineer learning "${title}" (${area}, ${level(skill)} level). Explain it to me short but in depth.`,
      `Cover these parts:\n${parts}`,
      `For each part: the idea in 2–3 sentences, how it works under the hood, one small runnable example with its output, and one common mistake. Then show how it is used in real data engineering work, for example: ${skill.work}`,
      docsLine(skill),
      `Finish with 3 short questions that check I understood. Wait for my answers before you give yours.`,
    ].join('\n\n');
  }
  // A task of a graded assignment (DeadlinePlan): teach and hint, never solve,
  // because the learner must explain every line at the defense.
  function taskPrompt(kind,{project,task}){
    const where=`"${project.short}" task ${task.code}${task.module?` (${task.title} in ${task.module})`:`: ${task.title}`}`;
    const docs=`Use the official documentation and link the exact sections you use: ${task.docs.map(d=>d.url).join(' , ')}`;
    if(kind==='build')return [
      `I'm a junior data engineer solving ${where} of a graded assignment. The grader's rules:`,
      task.rules.replace(/\*\*/g,''),
      `Don't write the solution: I must be able to explain every line myself. Help me like a mentor: 1) list the edge cases these rules create, 2) help me turn them into pytest cases that I write, 3) give a step-by-step plan with one hint per step. When I paste my code, review it against the rules and name the case that fails, without rewriting it.`,
      docs,
    ].join('\n\n');
    return [
      `I'm a junior data engineer working on ${where} of a graded assignment. Don't solve the task or write its code. Teach me what I need for it, short but in depth:`,
      task.learn.map((x,i)=>`${i+1}. ${x}`).join('\n'),
      `For each: the idea in 2–3 sentences, how it works under the hood, one small runnable example on different data than the task, and one common mistake.`,
      docs,
      `Finish with 3 short questions that check I understood. Wait for my answers before you give yours.`,
    ].join('\n\n');
  }
  // A day-by-day roadmap (data/databricks-roadmap.json, data/apis-roadmap.json or data/block-m-roadmap.json): one prompt for a day.
  // The learner's plan for the day goes in as written and the chat becomes the instructor for that day.
  // The roadmap text is Markdown, so strip the marks; a chat shows them as stray asterisks.
  function plain(text){
    return String(text)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'$1 ($2)')
      .replace(/\[([^\]]+)\]\(#[\w-]+\)/g,'$1')
      .replace(/\*\*([^*]+)\*\*/g,'$1')
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;]|$)/g,'$1$2');
  }
  // The section a label opens: a main part (Learn, Build, ...), the start of an LMS checklist, or null for a
  // heading inside the current section (the numbered headings of an LMS checklist).
  const SECTION=/^(learn|build|check yourself|task|course|review|practice|optional|explain)\b/i;
  function sectionOf(label,checklist){
    const main=SECTION.exec(label);
    if(main)return main[1].toLowerCase();
    return checklist&&checklist.test(label.toLowerCase())?'checklist':null;
  }
  // skip: sections left out, because the other chat of the day (Learn or Do) covers them.
  function planText(entry,{skip=[],checklist=null}={}){
    const out=[];let started=false,section='';
    for(const b of entry.blocks){
      if(b.t==='label')section=sectionOf(b.text,checklist)||section;
      if(skip.includes(section))continue;
      if(b.t==='label'){out.push('',b.text+':');started=true;}
      else if(b.t==='list'){
        if(!started){out.push('','Tasks:');started=true;}
        b.items.forEach((item,i)=>out.push(b.ordered?`${i+1}. ${plain(item.text)}`:`- ${plain(item.text)}`));
      }
      else if(b.t==='p')out.push('',plain(b.text));
      else if(b.t==='quote')out.push('',...b.lines.map(line=>'> '+plain(line)));
    }
    return out.join('\n').trim();
  }
  // What each roadmap tells the chat about the learner, the project and where answers must come from.
  const ROADMAPS={
    databricks:{
      who:"I'm a trainee data engineer following a Databricks learning roadmap, and I use Databricks Free Edition (serverless compute only).",
      project:'The roadmap builds one project: bronze, silver and gold Delta tables from taxi, user and driver data, then a declarative pipeline, a job and a JSON report.',
      docs:'Base everything on the official Databricks documentation, and link the exact pages you use.',
    },
    apis:{
      who:"I'm a trainee data engineer following a hands-on roadmap on web APIs: official REST APIs, binary feeds, the hidden APIs behind websites, scraping and streams. I work in Python 3.12 on a Mac with curl, jq and Chrome DevTools.",
      project:'The roadmap builds one repository, api-ingestion-lab: an MBTA (Boston transit) client and a bus-position collector, a GitHub issues loader, hidden-API extractors and a Scrapy spider on practice sites, stream readers, a dlt pipeline, tests and alerts, and a capstone that collects Tashkent buses from the Yandex Maps web API, which Yandex gave me written permission to use.',
      rules:"Only help with official APIs within their terms, sites built for scraping practice, and the Yandex endpoints within my permission. Keep me polite (about 1 request per second to a website at most). If I hit a captcha or a block, tell me to stop instead of getting around it, and never let me put a key in code.",
      docs:'Base everything on official documentation (MDN, the API\'s own docs, the Python library docs), and link the exact pages you use.',
    },
    blockm:{
      who:"I'm a trainee data engineer on the Innowise Big Data DE Trainee course, doing its data warehouse module: databases (PostgreSQL), data modeling and Data Vault, MPP, Snowflake, dbt, Airflow and Airbyte. I work on a Mac with Docker, Python 3.12 and a Snowflake trial (Enterprise edition).",
      project:'The labs use Pagila in PostgreSQL 18 and the Airline Dataset (98,619 passenger rows). The graded tasks are a Snowflake DWH loaded by Airflow (task 1), a loop procedure in Postgres and Snowflake (task 2), a Streamlit database-clone tool with grants (task 3), and SADA: Airflow sets up Pagila and Sakila, Airbyte replicates them to Snowflake, and dbt builds staging, marts and analytics models.',
      rules:"The Checklist questions and the task texts are copied word for word from my course, so don't reword them. My mentor grades the tasks and I must defend every line, so never write a task's solution, code, SQL or GRANT list: give concepts, small examples on other data, hints and reviews.",
      docs:'Base everything on official documentation (PostgreSQL, Snowflake, dbt, Airflow, Airbyte, the Kimball Group), and link the exact pages you use.',
      // "Build — task work, ..." marks a day of graded work; red Checklist questions are quizzed on the other days.
      graded:/^build — task work/,
      quiz:/^(checklist|quick summary checklist|study note)\b/,
    },
  };
  // Two prompts per day, both asking for depth (the learner studies about 7 hours a day):
  //  - learn: the theory. Each Learn item is taught in depth (the problem it solves, how it works under the
  //    hood, a runnable example with output, trade-offs, mistakes, real use), then the Checklist questions
  //    are quizzed one at a time.
  //  - do: the hands-on part. The chat walks through the Build steps, explains each in depth, lets the
  //    learner write the code, reviews it, and ends with the Check yourself questions.
  // Each carries the part of the day's plan its chat needs: Learn leaves out Check yourself and, on a day that is
  // not graded, the Build steps; Do leaves out the theory Checklist (kept on graded days, where it lists what the
  // work must meet). On graded days Learn keeps the Build steps, so it can teach the ideas they need.
  const DEPTH="what it is and which problem it solves; how it works under the hood, step by step; a small runnable example with its real output; the trade-offs, limits and edge cases; the common mistakes and the follow-up questions an interviewer would ask; and how it is used in real data engineering work. Use a table or a text diagram when it makes the idea clearer.";
  const PACE="Take the space you need: long, detailed answers are fine, and don't skip the \"how it works\" part. Teach one item per message, and wait for me to say \"next\" before you move on.";
  const MODES={
    learn:{name:'Learn with ChatGPT',title:'theory'},
    do:{name:'Do with ChatGPT',title:'hands-on work'},
  };
  function roadmapPrompt(entry,roadmap='databricks',mode='learn'){
    const about=ROADMAPS[roadmap]||ROADMAPS.databricks;
    const doing=mode==='do';
    // A label such as "Learn — about 1 hour" or "Course 3, part 1 of 3 — ..." counts as "learn" / "course".
    const labels=entry.blocks.filter(b=>b.t==='label').map(b=>b.text.toLowerCase());
    const has=name=>labels.some(l=>l===name||l.startsWith(name+' '));
    const course=has('course'),learn=has('learn'),build=has('build'),check=has('check yourself');
    // A Build or Practice part written as a job ticket ("Build — job task, ...").
    const ticket=labels.some(l=>/^(build|practice) — (job task|on-call drill)/.test(l));
    // Data Warehouse roadmap: a graded task day gets hints only; on a theory day the LMS checklist questions are
    // quizzed, and on a graded day the checklist is what the work must meet.
    const graded=Boolean(about.graded)&&labels.some(l=>about.graded.test(l));
    const checklist=Boolean(about.quiz)&&labels.some(l=>about.quiz.test(l));
    const steps=build?'Build steps':'tasks';
    const how=[];
    if(!doing){
      if(course)how.push("Start with the Course part. Before it, tell me what it covers, why it matters and what to watch for. When I tell you which step I'm on, explain in depth the concepts it uses, with an example, and help me when I'm stuck: ask what I tried first instead of just giving me the answer. When I finish it, ask me 2–3 questions and tell me honestly what I missed.");
      // A Learn item that ends with "Answers checklist: 4.1.1, 4.2.1" names the red questions it answers. A mentor
      // checks the learner on exactly those questions, so the chat answers each one while it teaches the item, has
      // the learner say it back, and ends the day with a sheet of all the answers.
      const answers=checklist&&!graded&&entry.blocks.some(b=>b.t==='list'&&b.items.some(i=>/Answers checklist:/.test(i.text)));
      const answer='quote the question word for word, then give the answer I should give my mentor: first a clear spoken answer in 3–6 sentences, then the details behind it (how it works, a small example with its output, and the follow-up question a mentor is likely to ask, with its answer)';
      const sayBack='Then ask me to say each of those answers back in my own words, one at a time; score each 1–5, say what was missing or wrong, and correct it.';
      if(learn&&answers)how.push(`${course?'Then go':'Go'} through the Learn items one at a time, in order. Each Learn item ends with "Answers checklist: ...", the Checklist questions it answers; my mentor checks me on exactly these questions. For each item, first teach the topic in depth: ${DEPTH} While you teach it, answer each of its Checklist questions: ${answer}. ${sayBack} Then move on to the next Learn item. Teach an item with "No checklist question" the same way, without the answers.`);
      else if(learn)how.push(`${course?'Then go':'Go'} through the Learn items one at a time and teach each one in depth: ${DEPTH} Then ask me one or two questions that check real understanding (why, what if), wait for my answer, and correct it before we go on.`);
      else if(!course)how.push(`Teach me in depth the concepts behind today's ${steps}, one at a time: ${DEPTH} Then ask me one or two questions that check real understanding, wait for my answer, and correct it before we go on.`);
      if(checklist&&!graded&&!(learn&&answers))how.push(`Then answer the Checklist questions one at a time, because my mentor checks me on them: for each, ${answer}. ${sayBack}`);
      if(checklist&&!graded)how.push('When all items are done, give me a review sheet: every Checklist question of the day, word for word, with its short answer, so I can revise before my mentor checks me.');
      how.push(graded
        ?`Today's ${steps} are graded work that I do myself in a separate chat, so teach the ideas the task needs on other data, and never write the task's solution, even if I ask.`
        :`I do today's ${steps} in a separate chat, so stay on the theory here.`);
      how.push(PACE);
    }else{
      if(graded)how.push(`Guide me through the ${steps} in order. This is graded work: never give the solution, even if I ask. For each step, explain in depth what it needs and why: the concepts, commands and settings it uses, how they work under the hood, and what can go wrong. Show small examples on other data, give one hint at a time, ask for the proof the step names, and review what I paste like a pull request without rewriting it. When I'm stuck, ask what I tried first, then give a bigger hint.`);
      else how.push(`Guide me through the ${steps} in order. For each step, explain in depth what to do and why: the concepts, commands, settings or functions it uses, how they work under the hood, and what can go wrong. Then let me type the code myself. Give one hint at a time; when I'm stuck, ask what I tried first, then give a bigger hint. Show the full solution only if I ask for it, and then explain it line by line.`);
      if(!graded)how.push('When I paste code or output, review it like a senior data engineer: is it correct, which edge cases break it, how fast it is, and what would happen in production.');
      if(ticket)how.push("The Build part is a ticket from a real data team, so act as my team lead: \"it ran\" is not done. Ask me for the proof each step names (row counts, the exact error, before-and-after numbers), review my code like a pull request, and point out what would break in production.");
      if(checklist&&graded)how.push('The Checklist lines are what my work must meet: before I finish, go through them with me one by one and ask for the proof of each.');
      if(check)how.push('At the end, ask me the Check yourself questions one at a time. I answer first; then score my answer 1–5, say what I missed, and give a full model answer.');
      how.push("Take the space you need: explain every step fully before I start it, and wait for my code or output before you move on.");
    }
    if(about.rules)how.push(about.rules);
    how.push(about.docs);
    const start=doing
      ?(build?'Start with the first Build step: what it is for, the ideas behind it, and what I need to know before I begin.':'Start with the first task: what it is for and what I need to know before I begin.')
      :course?"Start with the Course part: ask me which step of the course I'm on, then begin."
      :learn?'Start with the first Learn item.':'Start with the first concept.';
    return [
      `You will be my instructor for today's ${MODES[doing?'do':'learn'].title}, and I want it explained in depth. ${about.who}`,
      about.project
        +(course?" Part of today is one of the five Databricks Academy courses; I take it on Databricks' own learning page, which shows its steps.":''),
      `Today's plan, ${entry.label}: ${plain(entry.title)}\n\n${planText(entry,{checklist:about.quiz,skip:doing?(graded?[]:['checklist']):(graded?['check yourself']:['check yourself','build','practice'])})}`,
      `How to ${doing?'work with me today':'teach me'}:\n`+how.map((line,i)=>`${i+1}. ${line}`).join('\n'),
      start,
    ].join('\n\n');
  }
  // A ChatGPT link for one day: mode "learn" (theory) or "do" (hands-on).
  function roadmapLink(entry,roadmap,mode='learn'){
    const prompt=roadmapPrompt(entry,roadmap,mode);
    return {id:'chatgpt',mode,name:MODES[mode].name,url:TOOLS.chatgpt.url(prompt),prompt};
  }
  // Both buttons of a day, Learn first.
  function roadmapLinks(entry,roadmap){return Object.keys(MODES).map(mode=>roadmapLink(entry,roadmap,mode));}
  function links(kind,context){const text=context.task?taskPrompt(kind,context):prompt(kind,context);return Object.entries(TOOLS).map(([id,t])=>({id,name:t.name,url:t.url(text),prompt:text}));}
  return {prompt,taskPrompt,roadmapPrompt,roadmapLink,roadmapLinks,links,docLinks,TOOLS};
});
