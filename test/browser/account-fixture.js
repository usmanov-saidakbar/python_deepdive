const base=require('@playwright/test');
const password='TestPassword-Only123!';
const test=base.test.extend({
  accountSetup:[async({request,context},use,testInfo)=>{
    const email=`codex-auth-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
    const r=await request.post('/api/auth/register',{data:{email,password}});if(!r.ok())throw new Error(await r.text());
    await context.addCookies((await request.storageState()).cookies);await use();
  },{auto:true}],
});
async function currentEmail(request){return (await(await request.get('/api/auth/me')).json()).email;}
async function signedContext(browser,email){const c=await browser.newContext();const r=await c.request.post('/api/auth/login',{headers:{'X-LMS-Request':'1'},data:{email,password}});if(!r.ok())throw new Error(await r.text());return c;}
module.exports={test,expect:base.expect,chromium:base.chromium,currentEmail,signedContext,password};
