// The roadmap has one destination: Strong Middle data engineer. Today works on
// the first level not yet earned on the way there (Junior, then Middle).
function selectedLearningGoal() {
  const track = competenceState?.levels?.tracks?.find(t => t.id === 'data-engineering');
  if (!track) return null;
  return { track, level: track.levels.find(l => l.id === 'strong-middle') || track.levels.at(-1) };
}

// The planner sees the data engineering track (TrackPlan: AWS, Data Warehouse, Spark, Zillacode, Databricks, Web APIs)
// through the progress it plans with.
const withRoadmap = p => trackPlan ? { ...p, track: trackPlan } : p;
function learningGoalPlan() {
  const goal = selectedLearningGoal();
  if (!goal) return { progress: withRoadmap(progress), action: competenceState?.nextAction };
  const level = goal.track.levels.find(l => !l.earned && l.stage <= goal.level.stage) || goal.level;
  return {
    progress: withRoadmap(CareerPlan.goalProgress(progress, level, goal.track.areas, id => skillById(id)?.level)),
    action: level.nextAction,
    milestone: level.title,
  };
}
