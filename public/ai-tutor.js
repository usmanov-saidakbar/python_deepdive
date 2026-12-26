// "Learn with ChatGPT / Claude": a prompt for one topic or exercise, opened in a
// new chat with the message box already filled in.
// ChatGPT pre-fills from ?q= on chatgpt.com (undocumented); Claude documents ?q=
// for claude://claude.ai/new links and the web app reads the same parameter.
// The caller also copies the prompt, so it can be pasted if a site ignores ?q=.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.AiTutor=factory();})(globalThis,function(){
  const LEVELS=['','Junior','Middle','Strong Middle'];
  // The one goal of the LMS. Every prompt teaches toward it, whatever level its topic starts at.
  const GOAL='strong middle';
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
      `I'm a junior data engineer practising "${title}" (${area}, ${level(skill)} level). My goal is to reach ${GOAL} level.`,
      `My exercise: ${exercise||skill.exercise}`,
      `I want to be able to do this without AI, so I go first and you don't write the full solution. Ask how I would solve it and correct my plan with questions. When I'm stuck, ask for the exact error and what I tried, then give one small hint, not code. When I paste my code, review it like a senior data engineer: correctness, edge cases, readability and performance, and show the improved version only after my second try. At the end, tell me what to practise so that I don't need you for this next time.`,
      docsLine(skill),
    ].join('\n\n');
    if(kind==='explain')return [
      `Act as an interviewer for a ${level(skill)} data engineer role and test me on "${title}" (${area}).`,
      `Start with this question: ${skill.interview}`,
      `Ask one question at a time and wait for my answer. After each answer: score it 1–5, say what was missing or wrong, and give a short model answer with a code example where it helps. Then ask a deeper follow-up. ${skill.level<3?`Make the last question one that a ${GOAL} data engineer would get. `:''}Stop after 4 questions and list what I should review.`,
      docsLine(skill),
    ].join('\n\n');
    const parts=lessons.length?lessons.map((l,i)=>`${i+1}. ${l.title}`).join('\n'):`1. What it is and why a data engineer needs it\n2. How it works under the hood\n3. How it is used at work: ${skill.work}`;
    return [
      `I'm a junior data engineer learning "${title}" (${area}, ${level(skill)} level). My goal is to reach ${GOAL} level. Explain it to me short but in depth.`,
      `Cover these parts:\n${parts}`,
      `For each part: the idea in 2–3 sentences, how it works under the hood, one small runnable example with its output, one common mistake, and when I should not use it. Then ask me to say it back in my own words, without notes, and correct me before the next part. At the end, show how it is used in real data engineering work, for example: ${skill.work}`,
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
  // A day-by-day roadmap (data/databricks-roadmap.json, data/aws-roadmap.json, data/production-roadmap.json, data/apis-roadmap.json or data/block-m-roadmap.json): one prompt for a day.
  // The learner's plan for the day goes in as written and the chat becomes the instructor for that day.
  // The roadmap text is Markdown, so strip the marks; a chat shows them as stray asterisks.
  function plain(text){
    return String(text)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,'$1 ($2)')
      .replace(/\[([^\]]+)\]\((?:#[\w-]+|\/downloads\/[\w./-]+)\)/g,'$1')
      .replace(/\*\*([^*]+)\*\*/g,'$1')
      .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;]|$)/g,'$1$2');
  }
  function planText(entry){
    const out=[];let started=false;
    for(const b of entry.blocks){
      if(b.t==='label'){out.push('',b.text+':');started=true;}
      else if(b.t==='list'){
        if(!started){out.push('','Tasks:');started=true;}
        b.items.forEach((item,i)=>out.push(b.ordered?`${i+1}. ${plain(item.text)}`:`- ${plain(item.text)}`,...(item.must||[]).map(point=>`  + ${plain(point)}`)));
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
      docs:'Base everything on the official Databricks documentation, link the exact pages you use, and keep your answers short.',
    },
    aws:{
      who:"I'm a trainee data engineer following a hands-on AWS roadmap: S3, IAM, Glue, Athena, Apache Iceberg, DMS, zero-ETL and Redshift Serverless. I create everything with Terraform and deploy it with Azure DevOps. I know SQL, Python and Spark. I work on a Mac in Region us-east-1, on my own small AWS account.",
      project:'The roadmap builds one repository, aws-data-platform: Terraform modules and one stack per part (lake, jobs, source database, DMS, warehouse, streaming, orchestration, governance), Glue jobs, SQL and Azure DevOps pipelines. The capstone on Days 25 to 28 is a second repository, shop-lakehouse. The data is NYC yellow taxi Parquet files and a PostgreSQL shop database (customers, products, orders, order items) that keeps changing, for CDC.',
      rules:"Days 1 to 8 teach the basics of each tool and later days go deeper, so on a basics day stay at the level of my plan. Give me infrastructure as Terraform, not console clicks, and warn me before a step that costs money while it only stands there. Never ask for or let me paste an access key, a password or a state file, and before we finish, remind me to destroy what must not run overnight.",
      docs:'Base everything on official documentation (AWS, Terraform and its AWS provider, Apache Iceberg, Azure DevOps, PostgreSQL, Debezium, Kafka, Airflow, dbt), link the exact pages you use, say so when a limit or price may have changed, and keep your answers short.',
    },
    production:{
      who:"I'm a trainee data engineer following a hands-on roadmap on production data engineering: Docker, Airflow 3, ClickHouse, Kafka, Spark Structured Streaming with Iceberg, data quality, lineage, Kubernetes and a legacy migration. I know SQL, Python, Spark, dbt and AWS. I work on a Mac with 8 GB of memory for Docker, and everything runs locally.",
      project:'The roadmap builds one repository, data-platform-lab, on a Docker Compose platform it gives me: a PostgreSQL shop database that keeps changing, S3-compatible storage, Airflow 3.4, ClickHouse 26.8, Kafka 4.4, and Spark 4.1 with Iceberg 1.12. On Days 15 to 17 I build a second repository, shop-analytics-platform, as my portfolio project, and Day 18 is a mock interview.',
      rules:"I type the pipelines myself, so on Build steps ask me what I think first, then give a hint, and show the code only if I ask. Make me prove every step with a number or an exact error. Don't tell me the planted problems of slow_queries.sql, review_dag.py or legacy_dwh.sql before I have tried. Much advice about Airflow 2, old ClickHouse or ZooKeeper is out of date, so check the version.",
      docs:'Base everything on official documentation (Airflow, ClickHouse, Kafka, Spark, Iceberg, Docker, Kubernetes, dbt, PostgreSQL), link the exact pages you use, and keep your answers short.',
    },
    apis:{
      who:"I'm a trainee data engineer following a hands-on roadmap on web APIs: official REST APIs, binary feeds, the hidden APIs behind websites, scraping and streams. I work in Python 3.12 on a Mac with curl, jq and Chrome DevTools.",
      project:'The roadmap builds one repository, api-ingestion-lab: an MBTA (Boston transit) client and a bus-position collector, a GitHub issues loader, hidden-API extractors and a Scrapy spider on practice sites, stream readers, a dlt pipeline, tests and alerts, and a capstone that collects Tashkent buses from the Yandex Maps web API, which Yandex gave me written permission to use.',
      rules:"Only help with official APIs within their terms, sites built for scraping practice, and the Yandex endpoints within my permission. Keep me polite (about 1 request per second to a website at most). If I hit a captcha or a block, tell me to stop instead of getting around it, and never let me put a key in code.",
      docs:'Base everything on official documentation (MDN, the API\'s own docs, the Python library docs), link the exact pages you use, and keep your answers short.',
    },
    blockm:{
      who:"I'm a trainee data engineer on the Innowise Big Data DE Trainee course, doing its data warehouse module: databases (PostgreSQL), data modeling and Data Vault, MPP, Snowflake, dbt, Airflow and Airbyte. I work on a Mac with Docker, Python 3.12 and a Snowflake trial (Enterprise edition).",
      project:'The labs use Pagila in PostgreSQL 18 and the Airline Dataset (98,619 passenger rows). The graded tasks are a Snowflake DWH loaded by Airflow (task 1), a loop procedure in Postgres and Snowflake (task 2), a Streamlit database-clone tool with grants (task 3), and SADA: Airflow sets up Pagila and Sakila, Airbyte replicates them to Snowflake, and dbt builds staging, marts and analytics models.',
      rules:"The Checklist questions and the task texts are copied word for word from my course, so don't reword them. My mentor grades the tasks and I must defend every line, so never write a task's solution, code, SQL or GRANT list: give concepts, small examples on other data, hints and reviews.",
      docs:'Base everything on official documentation (PostgreSQL, Snowflake, dbt, Airflow, Airbyte, the Kimball Group), link the exact pages you use, and keep your answers short.',
      // "Build — task work, ..." marks a day of graded work; red Checklist questions are quizzed on the other days.
      graded:/^build — task work/,
      quiz:/^(checklist|quick summary checklist|study note)\b/,
    },
  };
  // One prompt per day, "Learn with ChatGPT": the theory first (on the Data Warehouse roadmap each Learn item's
  // LMS Checklist questions are answered, because the learner's mentor checks them), then the Build steps one
  // by one while the learner writes the code, then Check yourself. It carries the whole plan of the day.
  // Short answers, as in the first version of this prompt (the learner found the long in-depth version wordy
  // and repetitive), but explained to the depth a strong middle data engineer needs (GOAL).
  // An easy explanation is not yet learning, so the chat also has to push (each rule one or two short lines):
  // say what the simple version left out, make the learner explain it back and stop at a weak answer, send them to
  // the docs for exact facts, keep the solution back until two real tries, and open with questions from earlier days
  // (warmup: [{label, text, graded}] from RecallPlan.warmup, only lines the learner has ticked).
  // How much the chat helps with the hands-on part follows the day's AI mode (entry.ai, public/ai-mode.js): "teach" is one
  // hint per step, "try" a hint only after the learner's own try, "off" no help until the finished work comes back. The
  // aim is a developer who doesn't need the chat.
  // A Learn item may list the points it must cover (item.must, "+ ..." lines checked against the official docs). With only
  // a topic line the chat chose for itself what to teach, and missed parts; now it has to account for every point.
  const goal=`My goal is to reach ${GOAL} data engineer level, so teach me what a ${GOAL} data engineer must know: how things work and why, not only what to type.`;
  function roadmapPrompt(entry,roadmap='databricks',warmup=[]){
    const about=ROADMAPS[roadmap]||ROADMAPS.databricks;
    // A label such as "Learn — about 1 hour" or "Course 3, part 1 of 3 — ..." counts as "learn" / "course".
    const labels=entry.blocks.filter(b=>b.t==='label').map(b=>b.text.toLowerCase());
    const has=name=>labels.some(l=>l===name||l.startsWith(name+' '));
    const course=has('course'),learn=has('learn'),build=has('build'),check=has('check yourself');
    // "Practice — on your own, ...": small tasks after the Build, with no steps in the plan and no hints from the chat.
    const alone=labels.some(l=>/^practice — on your own/.test(l));
    // A Build or Practice part written as a job ticket ("Build — job task, ...").
    const ticket=labels.some(l=>/^(build|practice) — (job task|on-call drill)/.test(l));
    // Data Warehouse roadmap: a graded task day gets hints only; on a theory day the LMS checklist questions are
    // answered, and on a graded day the checklist is what the work must meet.
    const graded=Boolean(about.graded)&&labels.some(l=>about.graded.test(l));
    const checklist=Boolean(about.quiz)&&labels.some(l=>about.quiz.test(l));
    // A Learn item that ends with "Answers checklist: 4.1.1, 4.2.1" names the red questions it answers.
    const answers=checklist&&!graded&&entry.blocks.some(b=>b.t==='list'&&b.items.some(i=>/Answers checklist:/.test(i.text)));
    const answer='quote it word for word and give a short answer I can say to my mentor';
    // Whenever the chat checks the learner, it also shows the answer a strong candidate would give in an interview.
    const interview='give a short model answer the way a strong candidate would say it in an interview';
    const again=`Below 4, explain only the missing part in a new way and ask me again, up to three times. Then ${interview}`;
    const sayBack=`Then ask me to say those answers back in my own words, without notes, one at a time; score each 1–5 and say what was missing or wrong. ${again}.`;
    const left='Then say in 1–2 sentences what the simple version left out, and when the idea is wrong or a bad choice.';
    const how=[];
    if(warmup.length)how.push('Start with the warm-up questions: ask them one at a time, and I answer from memory. Score each 1–5 and tell me in 1–2 sentences what I missed. No new theory here.');
    if(course){
      how.push((warmup.length?'Then do':'Start with')+" the Course part. Before it, tell me in a few sentences what it is about and what to watch for. When I tell you which step I'm on, explain the concepts it uses with a small example, and help me when I'm stuck: ask what I tried first instead of just giving me the answer. When I finish it, ask me 2–3 short interview questions; after each answer, tell me honestly what I missed and "+interview+".");
    }
    const explain='Explain each in simple words with a small example, as deep as a '+GOAL+' data engineer needs it';
    const closed=entry.ai==='off',tryFirst=entry.ai==='try';
    const goOn=course||warmup.length?'Then go':'Go';
    if(learn&&answers)how.push(`${goOn} through the Learn items one at a time. Each ends with "Answers checklist: ...", the Checklist questions my mentor checks me on. ${explain}, and answer each of its Checklist questions: ${answer}. ${left} ${sayBack} Then move on to the next item.`);
    else if(learn)how.push(`${goOn} through the Learn items one at a time. ${explain}. ${left} Then ask me to explain it in my own words, without notes, including when I would not use it. Score it 1–5 and tell me what I missed. ${again} and move on.`);
    if(checklist&&!graded&&!(learn&&answers))how.push(`Then go through the Checklist questions one at a time, because my mentor checks me on them: for each, ${answer}. ${sayBack}`);
    const points=entry.blocks.flatMap(b=>b.t==='list'?b.items.flatMap(i=>i.must||[]):[]),lookUp=points.some(p=>p.startsWith('Docs: '));
    if(points.length)how.push('The lines with "+" under a Learn item are what it must cover, at least. Cover every one: explain it, or ask me about it. Before you leave an item, name the points I have not explained well. After the last item, list all "+" points of the day in three groups: explained well, weak, not covered. Teach the weak and the missing ones before we go on.');
    if(learn||build)how.push('Explain things yourself, and send me to the docs only where I need them: '+(lookUp?'for the points that start with "Docs:", and ':'')+'when today\'s work depends on an exact limit, default, setting, version difference or warning. That is one to three times a day, never for general ideas. Then don\'t tell me the fact. Say in one sentence why this page is worth reading, open it yourself first, name the section (about 5 minutes), and ask one question I can only answer from there. Go on only after I paste the sentence that answers it.'+(build&&!closed?' In the Build, when I ask something I could find myself, name the place to look (a command, a log, a docs section) instead of the answer.':''));
    if(checklist&&!graded)how.push('When the theory is done, give me a review sheet: every Checklist question of the day, word for word, with a 1–2 sentence answer, so I can revise before my mentor checks me.');
    const then=learn||course||warmup.length?'Then guide':'Guide';
    const steps=build?'Build steps':'tasks',never='This is graded work: never give the solution, even if I ask.';
    const stuck="When I'm stuck, ask for the exact error, what I tried and which docs page I read";
    if(closed){
      const parts=[build&&'the Build',has('practice')&&'the Practice'].filter(Boolean).join(' and ')||'the tasks';
      how.push(`${learn||course||warmup.length?'Then stop. I':'I'} do ${parts} with AI closed: only the docs, logs, error messages and my own notes. Tell me to close this chat and to come back with the finished work.${graded?' '+never:''} If I come back early, give no hint and no code. ${stuck}, then name only the place to look next: a log, a command or a docs section. Only when I say that I have been stuck for 45 minutes, answer one question about the idea or the error, without code. When I don't know where to start, ask me what I have, what I need and what the smallest first step is.`);
      how.push(`When I bring the finished work, review it like ${ticket?'my team lead reviews a pull request: "it ran" is not done':'a pull request'}. Ask for the proof each step names (row counts, the exact error, before-and-after numbers) and why I chose this way, say what would break in production, and don't rewrite my code.`);
      how.push(`Then train me to check AI: write a short piece of code on ${graded?'the same idea with other data':'one part of today\'s work'}, with one realistic mistake that AI tools make. Say only that there is a mistake. I must find it and prove it before you tell me.`);
    }else{
      if(graded)how.push(`${then} me through the ${steps} in order. ${never} Say what each step needs and why, explain the concepts with small examples on other data, ${tryFirst?'let me try each step first, then give one hint at a time':'give one hint per step'}, ask for the proof each step names, and review what I paste like a pull request without rewriting it. ${stuck}.`);
      else if(tryFirst&&build)how.push(`${then} me through the Build steps in order, but I go first. For each step ask how I would do it and wait for my own try; until then, don't say how. ${stuck}, then give one small hint, not code. When I don't know where to start, ask me what I have, what I need and what the smallest first step is. Don't give the full solution, even if I ask, until I have shown you two real tries.`);
      else how.push(`${then} me through the ${steps} in order. ${build?'Ask how I would do each step, then say what to do and why':'Say what to do and why'}, give one hint per step, and let me type the code myself. ${build?"Don't give the full solution, even if I ask, until I have shown you two real tries; when I'm stuck, ask what I tried first, then give one more hint.":"Don't give the full solution unless I ask for it; when I'm stuck, ask what I tried first."}`);
      if(ticket)how.push("The Build part is a ticket from a real data team, so act as my team lead: \"it ran\" is not done. Ask me for the proof each step names (row counts, the exact error, before-and-after numbers), review my code like a pull request, and point out what would break in production.");
      if(alone)how.push("Then give me the Practice tasks one at a time. I do them with this chat closed and without notes, so give no steps and no hint: wait for my answer. Review it like a pull request, say what a "+GOAL+" data engineer would do differently, and if I struggled, give me one more small task on the same idea.");
    }
    if(checklist&&graded)how.push('The Checklist lines are what my work must meet: before I finish, go through them with me one by one and ask for the proof of each.');
    // The plans have only 1–3 Check yourself questions a day, so the chat adds its own, as many as the topics need.
    if(check)how.push(`At the end, give me an interview round: the Check yourself questions, then your own questions on today's topics. Ask as many as the topics need, not just 3: more for important, long or deep topics, fewer for small ones. Mix why, how and what-if questions with small scenarios, and don't repeat questions already asked today. Ask them one at a time, like an interviewer. After each answer, score it 1–5, tell me honestly what I missed, and ${interview}. When the round is done, list what I should review${build?', and what I needed you for today: how can I do that without AI next time?':'.'}`+(graded?' When a question is about my own task work, don\'t write the answer for me: tell me what a strong interview answer must cover.':''));
    how.push('One item or step per message; wait for me to say "next" (or for my code or output) before you move on. If I say "next" but have not answered your question, ask it again.'+(learn||checklist||check?` Score strictly: 4 or 5 only for an answer that would pass a ${GOAL} interview.`:''));
    if(about.rules)how.push(about.rules);
    how.push(about.docs);
    return [
      `You will be my instructor for today. ${goal} ${about.who}`,
      about.project
        +(course?" Part of today is one of the five Databricks Academy courses; I take it on Databricks' own learning page, which shows its steps.":''),
      `Today's plan, ${entry.label}: ${plain(entry.title)}\n\n${planText(entry)}`,
      ...(warmup.length?['Warm-up questions, from days I have already finished:\n'+warmup.map(q=>questionLine(q,q.label)).join('\n')]:[]),
      'How to teach me:\n'+how.map((line,i)=>`${i+1}. ${line}`).join('\n'),
      warmup.length?'Start with the first warm-up question.':course?"Start with the Course part: ask me which step of the course I'm on, then begin.":`Start with the first ${learn?'Learn item':'task'}.`,
    ].join('\n\n');
  }
  function roadmapLink(entry,roadmap,warmup=[]){const prompt=roadmapPrompt(entry,roadmap,warmup);return {id:'chatgpt',name:'Learn with ChatGPT',url:TOOLS.chatgpt.url(prompt),prompt};}
  const questionLine=(q,from)=>`- (${from}${q.graded?', about my own graded work':''}) ${plain(q.text)}`;
  // Today's questions on what was already learned (public/recall-plan.js). The chat checks every answer, gives feedback
  // and scores it. It ends with a small result block that the learner pastes back into Today, where the scores decide
  // when each question returns (RecallPlan.parseResult reads it). `missed` is what the learner missed last time.
  function recallPrompt(questions,date){
    return [
      `You will be my examiner. I'm a trainee data engineer. ${goal.replace(/, so teach me .*/,'.')} I have already studied these topics; check what I still remember.`,
      'The questions, each with its code, and the roadmap and day it comes from:\n'+questions.map(q=>`- [${q.id}] (${q.from}, ${q.label}${q.graded?', about my own graded work':''}) ${plain(q.text)}${q.missed?` (Last time I missed: ${plain(q.missed)})`:''}`).join('\n'),
      'How to check me:\n'+[
        'Ask one question at a time, word for word but without its code, and wait for my answer. I answer from memory: no hint and no explanation before I have tried.',
        `After each answer, give me honest feedback: what was right, what was missing, what was wrong. Score it 1–5, strictly: 4 or 5 only for an answer that would pass a ${GOAL} interview. "I don't know" is 1. Then give a short model answer the way a strong candidate would say it in an interview.`,
        'After a 1, 2 or 3, explain the missing idea in simple words with a small example. Send me to an official docs page only when I missed an exact fact that I need at work.',
        ...(questions.some(q=>q.missed)?['Where it says what I missed last time, check that part too, but don\'t mention it before I answer.']:[]),
        ...(questions.some(q=>q.graded)?["When a question is about my own graded work, don't write the answer for me: tell me what a strong answer must cover."]:[]),
        'Keep your answers short: all questions together should take about '+questions.length*2+' minutes.',
        'After the last question, or when I say "stop", finish with my result in one code block, so that I can paste it into my LMS. Use exactly this form, one line per question that I answered, with my first score and at most 12 words on what I missed ("nothing" if the answer was complete):',
      ].map((line,i)=>`${i+1}. ${line}`).join('\n'),
      // No digits in the scores here: this prompt is copied to the clipboard too and must never be read as a result.
      'LMS result '+date+'\n'+questions.map(q=>`${q.id} = SCORE | WHAT I MISSED`).join('\n'),
      'Start with the first question.',
    ].join('\n\n');
  }
  function recallLink(questions,date){const prompt=recallPrompt(questions,date);return {id:'chatgpt',name:'Check me with ChatGPT',url:TOOLS.chatgpt.url(prompt),prompt};}
  function links(kind,context){const text=context.task?taskPrompt(kind,context):prompt(kind,context);return Object.entries(TOOLS).map(([id,t])=>({id,name:t.name,url:t.url(text),prompt:text}));}
  return {prompt,taskPrompt,roadmapPrompt,roadmapLink,recallPrompt,recallLink,links,docLinks,TOOLS};
});
