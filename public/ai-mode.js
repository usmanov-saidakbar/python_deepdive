// How much AI may help on a roadmap day. The goal is a developer who can work with AI closed and uses it only as a
// tool, so the help shrinks: AI teaches the first days of new tools, then the learner tries first, and on more and
// more days AI stays closed during the hands-on part and only reviews the finished work.
//
// The mode is written in each roadmap's Markdown (<!-- ai: teach|try|off -->, scripts/build_databricks_roadmap.py) and
// is `ai` on the day in the JSON. The day pages and Today show it with these texts; AiTutor.roadmapPrompt makes the
// chat follow it. Day 0 is setup and has none.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.AiMode=factory();})(globalThis,function(){
  const NAMES={teach:'AI teaches',try:'You first',off:'AI closed'};
  // What to do when a task looks too big to begin.
  const START=[
    'Take only the first line that is not ticked. Ignore the rest of the page.',
    'Write two sentences: "I have ..." (the input) and "I need ..." (the result).',
    'Do the smallest first step: read the file, print five rows, create one empty table.',
    'Look at the result and ask "what is missing now?". That is your next step.',
    'Still blank after 10 minutes? The step is too big: cut it until one piece takes 10 minutes.',
  ];
  // What to do when stuck, before opening AI.
  const STUCK=[
    'Read the whole error, starting from its last line. Say in your own words what it means.',
    'Write one sentence: what you expected, and what happened.',
    'Make the problem smaller: one table, one row, one task, one setting.',
    'Look where the answer lives: the log, the query plan, the web page of the tool, or --help.',
    'Search the official docs for the exact error text or the name of the setting.',
    'Change one thing at a time and run it again.',
    'Still stuck on the same thing after 45 minutes? Then ask AI one question about the idea or the error, not for the code. Write down what you asked: that is what to practise next.',
  ];
  // The hands-on parts of a day, as they are named on it: "the Build and the Practice".
  function hands(day){
    const labels=(day?.blocks||[]).filter(b=>b.t==='label').map(b=>b.text);
    const parts=['Build','Practice'].filter(name=>labels.some(l=>l.startsWith(name+' — ')));
    return parts.length?parts.map(p=>'the '+p).join(' and '):'the hands-on part';
  }
  // {id, name, text} of a day's mode, or null.
  function of(day){
    const id=day?.ai;if(!NAMES[id])return null;
    const alone=/^the Build and the Practice$/.test(hands(day))?' The Practice is always with AI closed.':'';
    const text={
      teach:'ChatGPT explains and gives one hint per step. You say first how you would do a step, and you type everything yourself.'+alone,
      try:'Try every step before you ask. Then ask for one hint, never for the code.'+alone,
      off:`Do ${hands(day)} without ChatGPT, Claude or Copilot. Use the docs, the logs, the errors and your own notes. Open ChatGPT before it, to learn the theory, and after it, to get your work reviewed.`,
    }[id];
    return {id,name:NAMES[id],text};
  }
  return {NAMES,START,STUCK,hands,of};
});
