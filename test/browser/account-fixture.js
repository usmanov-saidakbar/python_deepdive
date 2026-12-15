const base=require('@playwright/test');
const fs=require('fs');const path=require('path');
const password='TestPassword-Only123!';
// Specs about the regular daily plan run without dated deadline projects (ShipFast
// Week 2 owns 15–20 December 2026), so they pass on any day. The route also reaches
// the forecast worker. deadline-next-day.spec.js turns the projects on.
const noProjects=fs.readFileSync(path.join(__dirname,'../../public/deadline-plan.js'),'utf8')+'\n;globalThis.DeadlinePlan.PROJECTS.splice(0);\n';
function regularPlan(context){return context.route('**/deadline-plan.js',r=>r.fulfill({contentType:'application/javascript',body:noProjects}));}
const planTest=base.test.extend({
  deadlines:[false,{option:true}],
  deadlineRoute:[async({context,deadlines},use)=>{if(!deadlines)await regularPlan(context);await use();},{auto:true}],
});
const test=planTest.extend({
  accountSetup:[async({request,context},use,testInfo)=>{
    const email=`codex-auth-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const r=await request.post('/api/auth/register',{data:{email,password}});if(!r.ok())throw new Error(await r.text());
    await context.addCookies((await request.storageState()).cookies);await use();
  },{auto:true}],
});
async function currentEmail(request){return (await(await request.get('/api/auth/me')).json()).email;}
async function signedContext(browser,email,{deadlines=false}={}){const c=await browser.newContext();if(!deadlines)await regularPlan(c);const r=await c.request.post('/api/auth/login',{headers:{'X-LMS-Request':'1'},data:{email,password}});if(!r.ok())throw new Error(await r.text());return c;}
module.exports={test,planTest,regularPlan,expect:base.expect,chromium:base.chromium,currentEmail,signedContext,password};
