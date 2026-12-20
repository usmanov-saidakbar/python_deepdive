// Career estimates replay the daily plan for every study day until Strong
// Middle, which takes a few hundred milliseconds, so they run off the page's
// main thread. Same engine files as the page, so results match Today's plan.
importScripts('prep-engine.js', 'level-rules.js', 'deadline-plan.js', 'databricks-plan.js', 'career-plan.js');
self.onmessage = event => {
  const { id, catalog, problems, progress, state, today } = event.data;
  try { self.postMessage({ id, report: CareerPlan.estimates(catalog, progress, state, today, problems) }); }
  catch (error) { self.postMessage({ id, error: String(error?.message || error) }); }
};
