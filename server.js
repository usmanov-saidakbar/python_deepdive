require("dotenv").config();
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const cron = require("node-cron");
const { createStorage } = require("./lib/storage");
const { createService } = require("./lib/competence");
const { installAuth, identity: accountIdentity } = require('./lib/auth');
const ProgressPatch = require('./public/progress-patch');
const { sync } = require("./sync");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const DATA_FILE = path.join(__dirname, "data", "content.json");
const SECTIONS_FILE = path.join(__dirname, "data", "sections.json");
const ROADMAP_FILE = path.join(__dirname, "data", "roadmap.json");
const DATABRICKS_ROADMAP_FILE = path.join(__dirname, "data", "databricks-roadmap.json");
const APIS_ROADMAP_FILE = path.join(__dirname, "data", "apis-roadmap.json");
const AWS_ROADMAP_FILE = path.join(__dirname, "data", "aws-roadmap.json");
const PRODUCTION_ROADMAP_FILE = path.join(__dirname, "data", "production-roadmap.json");
const BLOCKM_ROADMAP_FILE = path.join(__dirname, "data", "block-m-roadmap.json");
const ZILLACODE_FILE = path.join(__dirname, "data", "zillacode-problems.json");
const RUSSIAN_DAYS_FILE = path.join(__dirname, "data", "russian-days.json");
const COURSE_LINKS_FILE = path.join(__dirname, "data", "course-links.json");
const LEETCODE_PLAN_FILE = path.join(__dirname, "data", "leetcode-plan.json");
const INTERVIEW_FILE = path.join(__dirname, "data", "interview-questions.json");

// Persistent account-scoped progress; legacy email records remain archived.
const storage = createStorage();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw) {
  const email = String(raw || "").trim().toLowerCase();
  return EMAIL_RE.test(email) ? email : null;
}

app.get("/", (req, res) => res.redirect(302, "/preparation.html"));
app.get("/leetcode.html", (req, res) => res.redirect(301, "/preparation.html"));
// The Data Warehouse page was block-m.html (Block M is its name in the course LMS).
app.get("/block-m.html", (req, res) => res.redirect(301, "/data-warehouse.html"));
app.use(express.static(path.join(__dirname, "public")));
// Local exercise kits: each exercise as a ZIP (task, starter files, data), built from the
// course files on request. Public, like the static files above.
const localKits = require("./lib/local-kits");
app.get("/downloads/kits/:file", (req, res, next) => {
  if (req.params.file === "index.json") return res.set("Cache-Control", "no-cache").json(localKits.index());
  const id = (/^([\w-]+)\.zip$/.exec(req.params.file) || [])[1];
  const zip = id && localKits.zip(id);
  if (!zip) return next();
  res.set({ "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${localKits.fileName(id)}"`, "Cache-Control": "no-cache" });
  res.send(zip);
});
// Roadmap progress includes free-text daily logs, so allow more than the 100kb default.
app.use(express.json({ limit: "2mb" }));
installAuth(app,storage);

app.get("/api/health", async (req, res) => {
  try {
    if (!storage) return res.status(503).json({ ok: false, storage: "unconfigured" });
    await storage.ping();
    res.json({ ok: true, storage: storage.kind });
  } catch {
    res.status(503).json({ ok: false, storage: storage?.kind });
  }
});

app.get("/api/preparation-catalog", (req, res) => {
  res.sendFile(path.join(__dirname, "data", "preparation-catalog.json"));
});

// Assessment evidence is managed here, separately from editable course/self-rating maps.
const competence = createService(storage);
app.get('/api/competence/catalog', (req,res) => res.json(competence.catalog()));
function competenceRoute(handler) {
  return async (req,res) => {
    if(!storage)return res.status(503).json({error:'Assessment storage is unavailable.'});
    const identity=accountIdentity(req,res,req.params.identity);
    if(!identity)return;
    try{res.json(await handler(identity,req));}
    catch(error){res.status(error.status||500).json({error:error.status?error.message:'Could not save assessment evidence. Please retry.'});}
  };
}
app.get('/api/competence/:identity',competenceRoute(id=>competence.status(id)));
app.post('/api/competence/:identity/attempts',competenceRoute((id,req)=>competence.start(id,req.body)));
app.get('/api/competence/:identity/attempts/:attempt',competenceRoute((id,req)=>competence.get(id,req.params.attempt)));
app.post('/api/competence/:identity/attempts/:attempt',competenceRoute((id,req)=>competence.submit(id,req.params.attempt,req.body)));
app.post('/api/competence/:identity/attempts/:attempt/cancel',competenceRoute((id,req)=>competence.cancel(id,req.params.attempt)));
app.post('/api/competence/:identity/projects/:project',competenceRoute((id,req)=>competence.project(id,req.params.project,req.body)));

function loadContent() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return [];
  }
}

function loadSectionDefs() {
  try {
    return JSON.parse(fs.readFileSync(SECTIONS_FILE, "utf8"));
  } catch {
    return [];
  }
}

// Videos are stored as one flat, chronologically-ordered list (upload order).
// sections.json describes each course part and, within it, how many videos in
// a row belong to each named section. Anything left over after all known
// parts/sections are consumed (course parts we don't have a breakdown for
// yet) is kept together at the end so nothing gets dropped.
function groupContent(items, partDefs) {
  const parts = [];
  let cursor = 0;

  for (const partDef of partDefs) {
    const sections = [];
    for (const def of partDef.sections) {
      const slice = items.slice(cursor, cursor + def.count);
      if (slice.length === 0) break;
      sections.push({ name: def.name, items: slice });
      cursor += def.count;
    }
    if (sections.length > 0) {
      parts.push({ part: partDef.part, sections });
    }
  }

  if (cursor < items.length) {
    parts.push({ part: "🎓 Ungrouped", sections: [{ name: "📂 Ungrouped", items: items.slice(cursor) }] });
  }

  return parts;
}

app.get("/api/content", (req, res) => {
  const items = loadContent();
  const partDefs = loadSectionDefs();
  res.json(groupContent(items, partDefs));
});

app.get("/api/roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(ROADMAP_FILE, "utf8")));
  } catch {
    res.json([]);
  }
});

// The 2-week Databricks roadmap on the Databricks page (data/databricks-roadmap.json, built from the
// Markdown roadmap by scripts/build_databricks_roadmap.py).
app.get("/api/databricks-roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(DATABRICKS_ROADMAP_FILE, "utf8")));
  } catch {
    res.json({ days: [], trackers: [], overview: [] });
  }
});

// The Web APIs roadmap on apis.html (data/apis-roadmap.json, built from ../web-apis-roadmap.md by the
// same script: scripts/build_databricks_roadmap.py ../web-apis-roadmap.md data/apis-roadmap.json).
app.get("/api/apis-roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(APIS_ROADMAP_FILE, "utf8")));
  } catch {
    res.json({ days: [], trackers: [], overview: [] });
  }
});

// The AWS roadmap on aws.html (data/aws-roadmap.json, built from ../aws-roadmap.md by the same script:
// scripts/build_databricks_roadmap.py ../aws-roadmap.md data/aws-roadmap.json).
app.get("/api/aws-roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(AWS_ROADMAP_FILE, "utf8")));
  } catch {
    res.json({ days: [], trackers: [], overview: [] });
  }
});

// The Production roadmap on production.html (data/production-roadmap.json, built from ../production-roadmap.md by the
// same script: scripts/build_databricks_roadmap.py ../production-roadmap.md data/production-roadmap.json).
app.get("/api/production-roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(PRODUCTION_ROADMAP_FILE, "utf8")));
  } catch {
    res.json({ days: [], trackers: [], overview: [] });
  }
});

// The Data Warehouse roadmap on data-warehouse.html, the one-month plan for the data warehouse module of the
// Innowise course (Block M in its LMS; the file, API and progress names keep "block-m" so saved ticks stay)
// (data/block-m-roadmap.json: scripts/build_databricks_roadmap.py ../block-m-roadmap.md data/block-m-roadmap.json).
app.get("/api/block-m-roadmap", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(BLOCKM_ROADMAP_FILE, "utf8")));
  } catch {
    res.json({ days: [], trackers: [], overview: [] });
  }
});

// Zillacode's 52 problems in the order the daily plan gives them, after the Spark course
// (data/zillacode-problems.json, built by scripts/build_zillacode_problems.py).
app.get("/api/zillacode-problems", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(ZILLACODE_FILE, "utf8")));
  } catch {
    res.json({ problems: [] });
  }
});

// Which course lessons (by section + lesson number) go with which roadmap item.
// The page turns them into Telegram links using /api/content.
app.get("/api/course-links", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(COURSE_LINKS_FILE, "utf8")));
  } catch {
    res.json({ course: "", items: {} });
  }
});

// The day-by-day plan for the Russian roadmap (data/russian-days.json, built by scripts/build_russian_plan.py).
app.get("/api/russian-days", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(RUSSIAN_DAYS_FILE, "utf8")));
  } catch {
    res.json({ days: [] });
  }
});

// The LeetCode practice plan (data/leetcode-plan.json, built by scripts/build_leetcode_plan.py).
app.get("/api/leetcode-plan", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(LEETCODE_PLAN_FILE, "utf8")));
  } catch {
    res.json({ problems: [], days: [], topics: [], weeks: [] });
  }
});

// The Interview Questions tab: question sets copied from interview/<set>/ (data/interview-questions.json,
// built by scripts/build_interview_questions.py).
app.get("/api/interview-questions", (req, res) => {
  try {
    res.json(JSON.parse(fs.readFileSync(INTERVIEW_FILE, "utf8")));
  } catch {
    res.json({ sets: [] });
  }
});

// Problem sets for the in-site player (/workspace.html?set=<id>): docs first, then the tasks one by one.
const problemSets = require("./lib/problem-sets");
app.get("/api/problem-sets", (req, res) => res.json({ sets: problemSets.list() }));
app.get("/api/problem-sets/:id", (req, res) => {
  const set = problemSets.get(req.params.id);
  if (!set) return res.status(404).json({ error: "No such problem set." });
  res.json(set);
});

// A LeetCode user's submission calendar and latest accepted solutions, for the LeetCode page's heatmap.
// LeetCode's public GraphQL API sends no CORS headers, so the page asks this server, which keeps each
// answer for a few minutes. No login is involved: it's the data on the user's public profile.
const LEETCODE_USER_RE = /^[A-Za-z0-9_.-]{1,40}$/;
const LEETCODE_TTL_MS = 5 * 60 * 1000;
const leetcodeCache = new Map();
const LEETCODE_QUERY = `query ($username: String!, $year: Int) {
  matchedUser(username: $username) {
    username
    userCalendar(year: $year) { activeYears streak totalActiveDays submissionCalendar }
  }
  recentAcSubmissionList(username: $username, limit: 20) { titleSlug timestamp lang }
}`;

app.get("/api/leetcode/:username", async (req, res) => {
  const username = String(req.params.username || "").trim();
  if (!LEETCODE_USER_RE.test(username)) return res.status(400).json({ error: "invalid LeetCode username" });
  const year = req.query.year ? Number(req.query.year) : null;
  if (year !== null && !(Number.isInteger(year) && year >= 2010 && year <= 2100)) {
    return res.status(400).json({ error: "invalid year" });
  }
  const key = `${username.toLowerCase()}|${year || ""}`;
  const hit = leetcodeCache.get(key);
  if (hit && Date.now() - hit.at < LEETCODE_TTL_MS) return res.json(hit.data);
  try {
    const response = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json", Referer: "https://leetcode.com", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({ query: LEETCODE_QUERY, variables: { username, year } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`LeetCode answered ${response.status}`);
    const body = await response.json();
    const user = body.data && body.data.matchedUser;
    if (!user) return res.status(404).json({ error: `LeetCode has no user "${username}"` });
    const cal = user.userCalendar || {};
    const data = {
      username: user.username,
      year,
      activeYears: cal.activeYears || [],
      streak: cal.streak || 0,
      totalActiveDays: cal.totalActiveDays || 0,
      // { "<UTC midnight in epoch seconds>": submissions that day }
      calendar: JSON.parse(cal.submissionCalendar || "{}"),
      recent: (body.data.recentAcSubmissionList || []).map((s) => ({
        slug: s.titleSlug,
        lang: s.lang,
        ts: Number(s.timestamp),
      })),
    };
    leetcodeCache.set(key, { at: Date.now(), data });
    if (leetcodeCache.size > 500) leetcodeCache.delete(leetcodeCache.keys().next().value);
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: `Couldn't reach LeetCode (${err.message})` });
  }
});

// Course progress and each roadmap's progress are stored under separate Redis
// keys so each page can PUT its whole map without clobbering the others'.
function progressRoutes(route, keyPrefix) {
  app.get(`${route}/:email`, async (req, res) => {
    if (!storage) return res.status(503).json({ error: "progress storage not configured" });
    const email = accountIdentity(req,res,req.params.email);
    if (!email) return;
    try {
      const data = await storage.get(`${keyPrefix}:${email}`);
      res.json(data || {});
    } catch (err) {
      // Database errors stay in the server log; they can contain hosts and table names.
      console.error(`Progress load failed (${route}):`, err.message);
      res.status(500).json({ error: "Could not load progress. Please retry." });
    }
  });

  app.put(`${route}/:email`, async (req, res) => {
    if (!storage) return res.status(503).json({ error: "progress storage not configured" });
    const email = accountIdentity(req,res,req.params.email);
    if (!email) return;
    if (typeof req.body !== "object" || req.body === null || Array.isArray(req.body)) {
      return res.status(400).json({ error: "body must be a status map" });
    }
    try {
      const key=`${keyPrefix}:${email}`;
      const data=await storage.update(key,current=>{
        if(req.get('x-lms-patch')!=='1')return req.body;
        // A malformed patch is the client's error (400), not a server failure;
        // the transaction rolls back and the stored progress is unchanged.
        try{return ProgressPatch.apply(current,req.body.changes);}
        catch(error){throw Object.assign(error,{status:400});}
      });
      res.json(data);
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.message });
      console.error(`Progress save failed (${route}):`, err.message);
      res.status(500).json({ error: "Could not save progress. Please retry." });
    }
  });
}

// The Russian word app (anki_russian repo) is a separate static site, so its sync calls
// come from another origin. Allow Render sites, GitHub Pages and local testing.
const WORD_APP_ORIGINS = [
  /^https:\/\/[a-z0-9-]+\.onrender\.com$/,
  /^https:\/\/usmanov-saidakbar\.github\.io$/,
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
app.use("/api/anki", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && WORD_APP_ORIGINS.some((re) => re.test(origin))) {
    res.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    });
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

progressRoutes("/api/progress", "progress");
progressRoutes("/api/databricks-progress", "databricks");
progressRoutes("/api/databricks-roadmap-progress", "databricks-roadmap");
progressRoutes("/api/apis-roadmap-progress", "apis-roadmap");
progressRoutes("/api/aws-roadmap-progress", "aws-roadmap");
progressRoutes("/api/production-roadmap-progress", "production-roadmap");
progressRoutes("/api/block-m-roadmap-progress", "block-m-roadmap");
progressRoutes("/api/roadmap-progress", "roadmap");
progressRoutes("/api/russian-progress", "russian");
progressRoutes("/api/leetcode-progress", "leetcode");
progressRoutes("/api/interview-progress", "interview");
progressRoutes("/api/anki", "anki");

// The admin key comes in a header, never the URL: URLs end up in proxy and
// access logs. Hashing both sides gives equal-length buffers, so the compare
// takes the same time whatever the guess.
function adminKeyMatches(req) {
  const given = String(req.get("authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!ADMIN_KEY || !given) return false;
  const digest = (value) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(given), digest(ADMIN_KEY));
}

app.post("/api/sync", async (req, res) => {
  if (!adminKeyMatches(req)) {
    return res.status(403).json({ error: "forbidden" });
  }
  try {
    const items = await sync();
    res.json({ ok: true, count: items.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const server = app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);

  if (!process.env.TG_SESSION) {
    console.log("Serving the bundled course catalog; Telegram sync is disabled.");
    return;
  }

  // Populate the list on boot (disk is not guaranteed to persist on free hosts).
  sync().catch((err) => console.error("Initial sync failed:", err.message));

  cron.schedule(process.env.SYNC_CRON || "0 */6 * * *", () => {
    sync().catch((err) => console.error("Scheduled sync failed:", err.message));
  });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(async () => {
    if (storage) await storage.close();
    process.exit(0);
  }));
}
