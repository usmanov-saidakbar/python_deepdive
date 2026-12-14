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
  function links(kind,context){const text=prompt(kind,context);return Object.entries(TOOLS).map(([id,t])=>({id,name:t.name,url:t.url(text),prompt:text}));}
  return {prompt,links,docLinks,TOOLS};
});
