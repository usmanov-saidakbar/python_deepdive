// Existing learners in regression tests have already completed the welcome survey.
async function existingLearner(page){
  await page.addInitScript(()=>{
    const data=JSON.parse(localStorage.getItem('leetcode-progress')||'{}');
    if(!data.profile?.onboarding){data.profile={...data.profile,onboarding:{version:1,date:'2026-12-04',experience:'new',python:0,sql:0,spark:0,delivery:0,answers:{python:3,sql:3,quality:3},goal:'middle'},levelGoal:data.profile?.levelGoal||'data-engineering:junior',daysPerWeek:5};localStorage.setItem('leetcode-progress',JSON.stringify(data));}
  });
}
module.exports={existingLearner};
