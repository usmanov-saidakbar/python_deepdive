async function existingLearner(page){
  const r=page.request;const user=await(await r.get('/api/auth/me')).json();
  await r.put('/api/leetcode-progress/'+encodeURIComponent(user.email),{headers:{'X-LMS-Request':'1'},data:{profile:{onboarding:{version:1,date:'2026-12-04',experience:'new',python:0,sql:0,spark:0,delivery:0,answers:{python:3,sql:3,quality:3},goal:'middle'},levelGoal:'data-engineering:junior',daysPerWeek:5}}});
}
module.exports={existingLearner};
