# SaidakbaR \* LMS

Run the entire app from this directory, with Docker and the Compose plugin installed:

```bash
docker compose up --build -d
```

Open **http://localhost:8080/preparation.html** for Interview Preparation or
**http://localhost:8080/courses.html** for courses. No Node installation, Upstash account,
Telegram login, environment file or manual dataset extraction is needed.
In this workspace, the parent `courses/` directory also has a Compose include;
a GitHub clone runs directly from the repository root.

The stack starts PostgreSQL 16, the Express backend and an Nginx frontend.
Health checks keep the backend waiting until dataset initialization finishes.
First startup imports the 107 MiB NorthBank archive (2.78 million transactions),
the four SQL exercise tables and the five banking workbook tables; allow a few minutes.
The courses themselves still open their videos in Telegram; containers serve the
course catalog, tracking and preparation features, not copies of those videos.

```bash
docker compose ps
docker compose logs --tail=50 db backend
docker compose down              # stops services; keeps database and progress
docker compose up --build -d     # rebuilds code; keeps existing progress
```

PostgreSQL stores all pages' progress as JSONB in `tracker.progress` in the named
`courses_postgres_data` volume. It survives container replacement and rebuilds.
Do not use `docker compose down -v` unless you intend to erase all saved data.
Create an email/password account to save progress. Every progress and assessment
route requires its owner’s session; knowing an email no longer grants access.
The web port is published on all host interfaces; PostgreSQL remains bound to localhost.
On a server, allow TCP port 8080 in its firewall and the provider's firewall, then open
`http://<server-ip-or-domain>:8080` (for example, `http://linkdata.uz:8080`).
This port serves HTTP directly. Use your HTTPS reverse proxy for internet-facing
password login. Forward `Host` and `X-Forwarded-Proto: https`; HTTPS sessions receive
Secure cookies. Local HTTP remains supported.

Optional settings in `.env` (or shell environment): `WEB_PORT=8080`, `DB_PORT=5433`,
`POSTGRES_PASSWORD=courses_local`. No `.env` secrets are copied into either image,
and the backend does not receive Telegram session credentials. For `npm start`
against the Compose database, set
`DATABASE_URL=postgresql://courses:courses_local@localhost:5433/courses`.
Existing Upstash deployments remain supported when `DATABASE_URL` is absent.
Existing hosted progress is not automatically moved between databases; use the
migration command below for each email before switching storage.

```bash
DATABASE_URL=postgresql://courses:courses_local@localhost:5433/courses npm run migrate-progress -- you@example.com
```

That command reads the Upstash credentials from your private `.env`, copies all
eight progress namespaces for the supplied email, and skips destination records that
already exist. It does not delete or modify Upstash data. Legacy browser and server records are preserved. Registration offers an explicit
import of this browser’s old learning history. To move old email-based server
progress, first create the password account, then the server owner runs:

```bash
docker compose exec -T backend node scripts/claim-legacy.js you@example.com
```

The command merges recorded progress into the account and preserves source records.
Old server progress is never assigned merely because a stranger registers its email. The old `/leetcode.html` URL redirects
to `/preparation.html`. Existing Question Library checkmarks remain on `/interview.html`.

## Strong-middle learning pathway

The course is for junior data engineers. There is no placement survey: everyone
starts on **Today** with the first topic. A survey saved by an older version is
ignored; it never skipped topics or awarded a level.

Every study day has the same shape (`PrepEngine.dailyPlan`, `public/prep-engine.js`):

- **Learn:** one big topic (a session of 60 minutes or more) or two small ones. A
  topic goes Learn → Apply → Explain on separate days; a struggling topic gets a
  revisit. Learn lists the topic's unfinished course lessons and its official
  documentation; Apply asks for something you built, Explain for your own
  explanation, both written on the card. **Mark as learned / applied / explained**
  records the stage and its lessons; **Undo** restores both.
- **Solve:** four problems. Due re-solves take at most two of the four while new
  problems remain. A new problem needs its topics learned, or one of them learned
  today. When no problem fits, the topic's own "Try it" exercise fills the slot.
- **Checkpoint:** a knowledge check, practical check or project when it is ready,
  on top of the day (a project gets one hour a study day).

Each Learn, Apply and Explain step has **Learn / Build / Practise with ChatGPT** and
**… with Claude** buttons (`public/ai-tutor.js`). They open a new chat with a prompt
already in the message box: the topic, its parts (the course lessons), "short but in
depth" with runnable examples and common mistakes, links to the topic's official
documentation, and check questions; Build asks for hints and a code review instead
of a full solution, and Practise runs a mock interview. The links use `?q=` on
chatgpt.com (undocumented) and claude.ai/new (Anthropic documents `q` for
`claude://claude.ai/new`); the prompt is also copied, so it can be pasted if a site
ignores the pre-fill.

The roadmap has one destination: **Strong Middle data engineer**. Junior and Middle
are the levels on the way, and Today works on the first one not yet earned. There
is no goal selector; older profiles that chose another goal are moved to Strong Middle.

**Your path to Strong Middle** shows, for Junior, Middle and Strong Middle, the days
left (and the date) if you finish each day's checklist, plus the topics to learn and
problems to solve. `CareerPlan.forecast` (`public/career-plan.js`) finds them by
replaying Today's own planner (`CareerPlan.dayPlan`) forward, one study day at a time,
at your study days per week (the only schedule setting). It assumes every task is
done: each topic's lessons, then Understood, Applied and Can explain; every problem of
the level once, plus every review the scheduler brings back; checks, labs and project
reviews passing first time. The server's level rules run unchanged (`public/level-rules.js`,
shared with `lib/learning-levels.js`): a second knowledge check 7+ days after the
first, evidence older than 90 days re-checked, two lab variants, projects in order
(authored 35/60/60/80 hours). A level is reached when its requirements are met and all
its topics and problems are done. The replay runs in a Web Worker
(`public/forecast-worker.js`, drawn by `public/career-ui.js`) and is recomputed only
when its inputs change. After seven days with saved checklists, a second number
replays the plan at your recent pace: the share of each day's checklist you finished
over up to 14 days. More study days never give more days (tested for 3, 5 and 7 days a
week). The plan cannot guarantee an employer's level or a completion date; reviews and
demonstrated delivery are required. There is no senior target.

Daily work follows the first unmet milestone up to Strong Middle. Checkpoints enter
Today when their topics are familiar; the mixed 20-question quiz is optional under
**Local exercises → Level checkpoints**.
Its completion is no longer a prerequisite for earning a level.

- **Data engineering:** Junior → Middle → Strong Middle. Junior requires core
  Python/SQL knowledge, modeling/quality/security foundations, independent Python
  and SQL output checks, and a reviewed restartable warehouse. Middle adds the
  remaining engineering concepts, two variants of each lab, and reviewed PySpark
  delivery. Strong Middle is the complete benchmark below, including retained
  knowledge, streaming and the NorthBank defense.
- The backend still computes Python, SQL and PySpark tool levels (Foundations →
  Intermediate → Advanced) for compatibility; the app no longer shows or targets them.

Requirements are cumulative and computed by the backend from existing assessment
evidence. The percentage counts requirements met, not a predicted probability of
being hired. Course checkboxes and self ratings prepare the learner but cannot
award a level. Expired knowledge evidence can lower the current level until refreshed.
**Local exercises → Level checkpoints** shows each requirement's status. Available practical work continues
during the seven-day delay before a knowledge recheck.

The separate **strong-middle benchmark** requires all 17 requirements below. It is
an authored learning target, not a validated job-level certification or a guarantee
of employment. An employer's expectations and the quality/authenticity of submitted
work still matter.

1. **Ten required knowledge domains:** production Python, SQL, modeling, quality,
   orchestration, PySpark, streaming/CDC, operations, security and independent design.
   A 20-question diagnostic identifies gaps. Each domain has six distinct original
   scenario concepts and three-question checks. All six concepts, at least 85% latest
   accuracy and a 90% model estimate are required, plus independent passing checks
   at least seven real days apart. Knowledge evidence ages out after 90 days.
2. **Three practical output checks:** canonical Python payment batches, SQL customer
   cohorts and deterministic PySpark/CDC state. For each, the learner writes the
   transformation in the check's editor and runs it in the browser (Python on Pyodide,
   SQL on PGlite, PySpark on SQLFrame over DuckDB), or runs it elsewhere (the PySpark
   check links a Colab notebook for real Spark) and pastes the JSON outputs for eight
   seeded input cases.
   All cases must match on two different variants. The server checks outputs; it
   does not execute uploaded code or prove which tool produced those outputs.
3. **Four sequential projects:** restartable Python/SQL warehouse, orchestrated
   PySpark delivery, replayable CDC/streaming, then a NorthBank reconciliation and
   live-change defense. Each needs a commit-pinned artifact, test/recovery/performance
   reports and a recorded external review: at least 3/4 in every critical dimension
   and 85% overall. A self-review remains a draft. Reviewer identity and review
   authorship are not authenticated by this personal, email-keyed application.

No domain can be averaged away by stronger results elsewhere. Videos, self-ratings,
manual problem ratings and client-supplied completion flags cannot pass these gates.
Assisted attempts are useful practice but are excluded from independent evidence.
Assistance itself is self-reported. The application is open source and is not a
proctored, tamper-proof examination system.

Every quiz question includes **I don't know yet**, including resumed attempts.
It records a knowledge gap, scores zero for that question, and recommends the
linked concept to learn. It does not mark the attempt as assisted.

Knowledge estimates use an explicit Bayesian knowledge tracing update with authored
prior/guess/slip/learning parameters (0.2 / 0.25 / 0.1 / 0.08). Only the first
independent answer to an item on each UTC day updates the model. These parameters
are provisional and have not been calibrated to this question bank or hiring data.
The method is informed by [Corbett and Anderson's knowledge-tracing paper](https://doi.org/10.1007/BF01099821).
The chosen competency areas are an authored interpretation of independent delivery,
with the [government data engineer capability framework](https://understand-digital-data-roles-skills.service.gov.uk/role/data-engineer/)
as a reference; no endorsement or official equivalence is claimed.

Graded misconceptions feed the existing lesson planner, including specific supplied
Python lessons. The next checkpoint follows prerequisite gaps, delayed rechecks,
fresh practical variants and unfinished project reviews. Course completion remains
learning history rather than evidence of independent delivery.

Assessment state is stored under `competence:<profile>` by dedicated backend routes.
Generic course-progress PUT routes cannot edit it. Submission ids are idempotent,
server clocks enforce expiry/retention, and active attempts can be resumed/discarded.
Assessments use the authenticated account across devices. Passwords use salted
scrypt hashes; random session tokens are hashed in storage and expire after 30 days.
Cookies are HttpOnly and SameSite=Lax; logout revokes the session. Mutations require
a same-origin request header; registration and login are rate limited. Implementation
references: [Node crypto](https://nodejs.org/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback)
and [OWASP sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
No email provider or paid API is required. This version has no email verification
or email-based password-reset flow.

```bash
npm test                 # scheduler, course links, grading and gate invariants
npm run test:e2e          # checklist, learning, grading, persistence and mobile flows
```

## Activity and review scheduling

The Activity section at the bottom of Today has a 365-day contribution calendar with daily details, total activities,
current streak and longest streak. Lessons, exercises, working blocks and skill
checks count; repeated ratings of one problem on the same day count once.

Rate practice as **Needed help**, **Hard**, **Solved**, or **Easy for me**. Help
returns tomorrow; hard answers return in roughly 1–3 days; successful spaced
answers grow the interval, with easy answers growing faster, capped at 180 days.
Early repeat clicks cannot inflate mastery. Due questions return in Today, and the
next review date appears beside each question.
Finishing a daily problem, including a short “Try it” exercise, opens “How did it go?” with the four ratings and their
next review dates. Choosing a rating completes the problem and saves its review
schedule; cancelling keeps it unfinished. Today shows the saved rating and next
review date, with a Change action; “Remove today’s attempt” in the same dialog
removes today's attempt only.

## Daily growth coaching

**SaidakbaR * LMS** has three tabs (a sidebar on desktop, a bottom bar on phones):

- **Today:** the day's plan (Learn, Solve, Checkpoint), the path to Strong Middle,
  this week's streak, and an **Activity** section: the year calendar, problem
  coverage, a notes box and the LeetCode submission history.
- **Local exercises:** only work written for this course, nothing from problem
  sites: one hands-on exercise per topic (its work lab, or its "Try it" exercise),
  filterable by Not tried / Due / Done, each with Build with ChatGPT / Claude;
  the level checkpoints; and the interview tasks (NorthBank and the Telegram sets)
  with their datasets and per-question ratings.
- **Settings:** account, study days per week, the LeetCode sync date and links to
  the other pages.

### Solve a problem set in the browser

Every task set has a LeetCode-style player at `/workspace.html?set=<id>`. You never
have to leave the site. **Open the problem set ↗** on Local exercises and Interview
Questions leads there, and so does **Solve in the browser** on Today's ShipFast cards.

1. **Read this first.** The set's own brief appears as tabs: README, DATASET.md and
   TASKS.md for ShipFast and NorthBank, or About / Reference / All tasks for the
   Telegram sets. A "How it works here" card explains what runs and what is checked.
   It has a **Start with T1 →** / **Continue with Tn →** button and the ZIP link.
2. **One task at a time.** A stepper shows every task and its state: not tried,
   failed, passed or solved. The task text sits on the left, and the brief stays one
   tab away. The editor and checks are on the right. Prev / Next and the browser's
   Back button move between tasks (`&task=<id>`).

| Set (`id`) | Runs on | What **Run checks ▶** checks |
|---|---|---|
| ShipFast Week 2 (`shipfast-week2`) | Pyodide, using the real starter kit unzipped in the page | `public/problem-sets/shipfast-week2/harness.py`: the kit's public tests plus checks built from DATASET/TASKS (the T7 retry rules, the T5 stats, the published counts 35,680 / 28,068 / 1,970 / 257 / 2,500). `requests` talks to the kit's mock API inside the page. |
| NorthBank Stage 1 (`northbank-stage1`) | PGlite, with the 145,980-row `nb` sample | Column names, order and types and the row order, all from TASKS.md, plus facts from the manifest (T1 counts and the view, T4 = 13 rows, T10 = 100 rows). The file runs twice, so it must be re-runnable. |
| SQL interview exercises (`telegram-sql`) | PGlite, `interview_sql` | Your result against the supplied solution's result |
| Python sets, Banking BI | Pyodide / PGlite | Run only. You tick **Mark solved** yourself. |

- Your files are saved in the browser (`ws:<storage><file or task code>`). **Reset this file**
  brings back the starter. Code is never sent to the server.
- ShipFast T9 needs a real PostgreSQL, so the player says to run it locally.
  **Mark Tn done on Today** ticks the same deadline item that Today shows, through
  `/api/leetcode-progress`.
- No answers: the player serves the original stubs and templates. Only
  `telegram-sql`'s supplied solutions are loaded, and only for the check.
  `test/problem-sets.test.js` checks this.
- `lib/problem-sets.js` builds each set from its sources (the ShipFast kit JSON,
  `interview/northbank`, the Telegram catalog) and serves it at
  `GET /api/problem-sets` and `/api/problem-sets/:id`. `public/problem-set.js` is the
  page. The old `?sql=northbank` and `?q=real:<set>:<Q>` links redirect to it.

### Download any exercise and solve it locally

Every exercise on **Local exercises** that you solve on your own computer has a
**Download (ZIP)** button. **Download every exercise** at the top of the page gets
all of them in one ZIP (about 7 MB):

| Kit | Folder in the ZIP | What's inside |
|---|---|---|
| 39 topic exercises | `topics/<skill>/` | the task, a checklist, why it matters, the interview question, docs to read and the course lessons; starter files by kind: `exercise.py` + `test_exercise.py` (pytest), `answer.sql`, a PySpark script and its lab notebook, `ANSWER.md` with a heading per checklist item, or a shell stub |
| 4 reviewed projects | `projects/<n>-<id>/` | deliverables, the failure drill, the review rubric, what the review form asks for, and templates for each report |
| 7 interview task sets | `interview/<set>/` | every question in full, the question notebooks or one SQL file per question, expected-output screenshots; NorthBank keeps its original package (TASKS, DATASET, submission templates) |

- Every ZIP unpacks into one `local-exercises/` folder, so separate downloads merge.
  Shared data sits once in `datasets/`: `practice/` (schemas `interview_sql` and
  `interview_bi`, the banking CSVs and workbook) and `northbank/` (the 145,980-transaction
  sample in schema `nb`). Each has a `load.sql`, and a `docker-compose.yml` at the top
  runs PostgreSQL 16 on port 5433 (`docker compose up -d`, then
  `docker compose exec -w /work db psql -U de -d de -f datasets/practice/load.sql`).
- No answers go in: solution notebooks, `*Solution*` files and the SQL questions'
  reference solutions stay out (a unit test checks it). The Python test file fails
  on purpose until you write real tests.
- The ZIPs aren't stored in git. `lib/local-kits.js` builds them on request from the
  catalog, the interview sets and the datasets, so they never drift from the page.
  They're served at `/downloads/kits/<id>.zip` (and `all.zip`, saved as
  `local-exercises.zip`), with sizes in `/downloads/kits/index.json`. `lib/zip-writer.js`
  writes them with a fixed timestamp, so the same files always give the same bytes.
- Practical checks and knowledge checks stay online: they're timed and their input
  is generated for each attempt.

### Deadline projects come first

`public/deadline-plan.js` holds graded work with a due date. While a project has
work left and its deadline hasn't passed, Today shows only that project's tasks; the
regular topic and four problems pause and come back when the project is done or
the deadline has passed. The forecast plans those days the same way.

- **ShipFast Week 2** (Datacademy internship): ten graded tasks T1–T10 (100
  points) plus setup and submission, spread over 15–19 December 2026, due Sunday
  20 December 23:59 (Tashkent time). Day 1: setup, T1–T3. Day 2: T4. Day 3: T5–T6.
  Day 4: T7–T8. Day 5: T9, T10 and submission.
- **Starter kit download.** The project banner and the Setup card have **Download
  the starter kit (ZIP)**: `public/downloads/shipfast-week2.zip`, the
  `ShipFast_Week2` folder as handed out (README, TASKS, DATASET, code stubs, public
  tests, the mock partner API and all data). Anyone can download it, unzip it and
  solve the tasks on their own computer.
- **Full task descriptions.** Each task card opens with the assignment's own text,
  word for word: its section of TASKS.md, the DATASET.md rules it depends on, and
  the stub it fills in. **About the project** on the banner has the story, what
  you practise and the task table. They load from `public/projects/shipfast-week2.json`.
- Each card also has what to learn first with official doc links, a command to
  check it, and **Learn / Build with ChatGPT / Claude**. These prompts teach and
  give hints but ask the AI not to write the solution: the defense requires
  explaining every line.
- Rebuild the zip and the descriptions from the kit folder with
  `python3 scripts/build_shipfast_kit.py "<path>/ShipFast_Week2"`. It packages
  only the kit's own files, with fixed timestamps (the same input gives the same
  zip), and refuses if any task function is no longer a `raise NotImplementedError`
  stub, so a solution in progress is never published.
- A task planned for an earlier day and still open is carried over to today.
  Tick marks don't depend on the date, so a task done on any day counts once.
- **Local exercises → ShipFast Week 2** lists every task, so any of them can be
  finished early.

### Tomorrow's plan

The **Today / Tomorrow** switch above the plan shows tomorrow's checklist as it
will be if today's gets finished. Anything done from it (a topic step, a problem
rating, a project task) saves tomorrow's plan as it is, so tomorrow opens with
that work already done. The rating itself is recorded on the day you actually did it.

The Python, AWS, Data Warehouse, Production, Databricks, Web APIs, Spark, Russian, Question library and Online workspace pages
share the same shell. AWS, Data Warehouse ("Warehouse" in the mobile bar), Production, Databricks and Web APIs ("APIs"
in the mobile bar) are the third to seventh items of the sidebar (and of the mobile bar), after Today and Local
exercises and before Settings; the other pages sit under **More pages**. The mobile bar has room for seven items, so on
phones Settings opens from the top bar: the avatar on Today, a gear on the other pages. The design system
is `public/app.css` (light and dark tokens, Inter with a system-font fallback, inline SVG
icons); `public/style.css` keeps the course pages' own components.

The sun/moon button switches light and dark mode across the workspace and course
pages. The first visit follows the system theme; an explicit choice is saved in
this browser and applied before the page is painted.

Your routine uses actual course completion, unfinished lessons, recent practice
results and topic stages. Your account connects course completion, practice and daily checklists across
devices. Pending changes are journaled locally per account and retried after reload
or reconnect. Field-level updates preserve unrelated edits from another device.
Today’s saved tasks stay fixed across refreshes; a new day creates another checklist.

- 158 lessons from the supplied `telegram-course/part-1-functional` folder are
  indexed by transcript, section and exact Telegram video id. The supplied
  `video-links.md` is matched by section and lesson title and supplies all 158
  video URLs, with direct Watch video actions beside recommended lessons. Selected
  lessons map to useful skills: memory and mutability, function signatures and safe
  defaults, first-class functions, closures, decorators, numeric accuracy, named
  tuples and package design. Transcripts open inside the app; slides and video
  links remain available beside each lesson.
- Completed lessons are skipped. An unfinished relevant lesson is resumed first.
  Finished concepts move toward an independent work exercise. Repeated mistakes
  prioritize a relevant refresher. Two independent practice days can establish
  familiarity for subsequent recommendations; this does not award applied or
  Strong Middle competence. Explicit self assessments take precedence.
- 39 skill cards cover Python, advanced Python, SQL, PySpark, modeling, quality,
  orchestration, streaming, operations and platform design. Each includes a work
  scenario, interview prompt and exercise. Part 1 is not claimed to teach topics
  such as full generator protocols, context managers, async I/O or PySpark; those
  retain their specialist resources and labs.
- Today’s plan is saved for the local calendar day. Completing a task marks it
  finished instead of generating endless replacement tasks. A new day or a new
  version of the planner generates a new plan.
- Learn the prerequisite, then practise across LeetCode (Python only), DataLemur, HackerRank,
  StrataScratch, DataDriven, PostgreSQL Exercises, work labs and imported assessments. “Applied” and “Can explain” assessments need
  your own evidence. Learning stages are personal milestones, not job certification.
- No task is skipped forever. Re-solves take at most two of the four problem slots
  while new problems remain, so a backlog of reviews never stops new problems; the
  rest wait for the next day in order of priority. A topic at Can explain leaves the
  plan unless it is a month unchecked (goal topics), struggled with or mid-lesson.
- Review intervals adapt to difficulty, elapsed time and mistakes. Strong skills
  continue maintenance reviews. Recall percentages are heuristic estimates.
  External platforms use manual ratings; only LeetCode imports submissions.
- The original 80-day LeetCode plan remains in My progress. Course watch statuses,
  question logs and notes retain their existing ids and storage namespaces.

Rebuild the supplied course catalog after updating local materials:

```bash
python3 scripts/build_course_catalog.py
python3 scripts/build_preparation_catalog.py
```

The original `telegram-course/` input stays on your machine. Its complete transcripts
and PDFs are copied into versioned `public/course-materials/` assets. PDFs larger than
20 MiB are stored as checked parts; Docker restores them automatically in both images.
A fresh clone needs neither your Downloads folder nor the original input directory.

## Imported Telegram files and practice database

79 questions were imported from the supplied `Downloads/Telegram Desktop` files,
alongside the existing ten NorthBank SQL tasks:

| Set | Questions | Provenance |
| --- | ---: | --- |
| SQL datasets | 4 | Prompts reconstructed from scripts, solutions and output screenshots |
| Python basics / lists / tuples / control flow | 65 | Original course assignment prompts; not labeled as confirmed hiring questions |
| Banking BI / Power Query / DAX | 10 | Original workbook: report, cleaning and eight BI tasks |

Each imported question has an independent difficulty/stage assessment and a rationale.
Classification ignores source hiring titles and distinguishes foundation challenges
from independent delivery and advanced correctness/ownership.

Original downloads, expected-output screenshots and collapsed SQL solutions are
available in the module. The workbook’s ambiguous loan-date instruction and
missing age-50 bucket are explicitly called out. SQL data preserves source
inconsistencies for the cleaning exercises. Excel dates are converted to ISO.
Power BI Desktop still needs your own tools. SQL, Python and notebooks run in the
online workspace (`/workspace.html`) inside the browser, so nothing is downloaded:
PostgreSQL on PGlite, Python on Pyodide (both load from cdn.jsdelivr.net), and
`.ipynb` notebooks as editable cells. PySpark notebooks and labs run the PySpark
DataFrame API on SQLFrame 3.46.2 over DuckDB (`sqlframe.activate`); query plans,
the Spark UI, timings and Spark-only functions need real Spark, so those pages also
link the notebook in Google Colab.

On a phone (`pointer: coarse`) every code editor gets a coding key bar above the
on-screen keyboard (`public/code-keys.js`): symbol keys for PostgreSQL or Python,
completions from keywords, functions, snippets, the open tables' columns and the
names already in the code, plus indent/outdent, arrows, undo/redo, comment and Run.
Enter keeps the indentation and indents after `:` or an open bracket. Setting
`localStorage['code-keys']` to `on` or `off` forces the bar on or off on any device.

Connect using your SQL client at `localhost:5433`, database/user `courses`, default
password `courses_local`, or open psql inside the running database:

```bash
docker compose exec db psql -U courses -d courses
```

Schemas: `nb` (NorthBank), `interview_sql` (four small SQL exercises),
`interview_bi` (five workbook tables), `work` (your answers), `tracker` (app state).
Example: `SET search_path = interview_sql, public; SELECT * FROM customer_orders;`.
The existing standalone NorthBank Compose file continues to work independently.
The main stack uses port 5433 to avoid that stack's default port 5432.

Rebuild content after editing sources:

```bash
python3 scripts/import_telegram_interviews.py "/path/to/Telegram Desktop"
python3 scripts/build_interview_questions.py
python3 scripts/build_preparation_catalog.py
```

The importer uses only Python's standard library and records source filenames and
SHA-256 hashes in `interview/telegram/manifest.json`. The generated catalogs and
assets are committed source files; production does not need your Downloads folder.
Dataset seeds run only on a fresh volume. To refresh imported practice tables in
an existing database, back up first, drop only `interview_sql` and `interview_bi`,
then apply `interview/telegram/seed.sql` inside the container; keep `tracker` intact.

## Packaging for GitHub

All NorthBank data is included as **six parts of at most 20 MiB**, with archive,
per-part and per-CSV SHA-256 checksums. No LFS account or external dataset download
is required. The new Telegram NorthBank task ZIP matches the canonical questions;
the seven CSVs match exactly, so neither the questions nor dataset are duplicated.
GitHub's ordinary Git limit is 100 MiB per file; browser uploads have a 25 MiB limit
([GitHub documentation](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)).

```bash
python3 scripts/package_northbank.py --verify
python3 scripts/check_git_package.py
```

The repository's **older history contains a populated `.env`**. Removing it from
tracking does not remove old copies from commits. For a new publication without
that history, create a clean export (your current repository is preserved):

```bash
python3 scripts/export_for_github.py ../github-export/python_deepdive
cd ../github-export/python_deepdive
git init
git add .
git commit -m "Courses and data engineering interview preparation"
# Add your destination remote, then push this new repository.
```

The export includes source, all question files and every dataset part, and excludes
private environment files, generated bytecode and Git history. Keep the dataset
parts; do not add the reconstructed archive, uncompressed CSVs or `node_modules`.
Rotate any credentials from `.env` that were already shared in the old repository.

## Validation

```bash
npm ci
npm test
npm run test:e2e              # running Compose stack; uses installed Google Chrome
```

The engine tests cover interval adaptation, lapses, date boundaries, prerequisites,
weakness-driven recommendations, platform rotation, budgets and import integrity.
`test/algorithm-invariants.test.js` checks the scheduler, planner and forecast
guarantees on thousands of seeded random cases.
Browser tests exercise the actual learning/rating/persistence flow. Specs about the
regular daily plan run without dated deadline projects (`test/browser/account-fixture.js`
serves an empty project list, so they pass on any day);
`test/browser/deadline-next-day.spec.js` turns projects on with a fixed clock. To use a bundled
browser instead of Chrome, run `npx playwright install chromium` and set
`PLAYWRIGHT_CHROMIUM=1` when running the browser tests.

---

# Course Tracker

Lists the video posts from a Telegram channel on a simple webpage. Clicking a
lesson opens that exact video inside Telegram. Each lesson has a status
dropdown (Not watched / In progress / Done). Typing an email at the top saves
that progress server-side so it follows you to other devices.

## How it works

- `login.js` — run **once**, by you, in your own terminal. Logs in to your
  Telegram account and prints a session string.
- `upload.js` — uses that session to post a local course folder (a Udemy
  download, one subfolder per section) to the channel, reproducing the
  exact message pattern already used for Parts 1-3: a part intro, a header
  per section, then each lesson's video followed by its resource files
  (subtitles/slides/notebooks). Run it yourself; see below.
- `sync.js` — uses that session to read the channel's message history and
  pull out every video (message id, caption as title, date, and a direct
  `t.me/<channel>/<id>` link).
- `server.js` — Express app. Serves the webpage and the video list as JSON.
  It only talks to Telegram (initial sync + the `SYNC_CRON` schedule) if
  `TG_SESSION` is set in its environment. **On the deployed server, leave
  `TG_SESSION` unset** — your Telegram login only ever needs to run on your
  own machine. Sync locally, then commit and push the resulting
  `data/content.json`; the live server just serves that file.
- In legacy free-host mode, watch status is stored in [Upstash](https://upstash.com) Redis
  database, keyed by whatever email the visitor typed in — **there's no
  password**. This is a convenience identifier, not real authentication:
  anyone who knows (or guesses) an email can see and edit that email's
  progress. It's intentionally lightweight for a personal tracker; don't
  reuse this pattern for anything that needs real security. Regular disk
  storage isn't used because free hosts like Render wipe it on every
  redeploy — Upstash's free tier is small but genuinely persistent.

## 1. One-time Telegram login (do this yourself, not through an AI chat)

Copy `.env.example` to a private `.env` and add your own Telegram API ID and API hash. Do **not** type
your Telegram login code or 2FA password into a chat with anyone or
anything — including an AI assistant. Run this directly in your own
terminal instead:

```bash
cd course-tracker
npm install
npm run login
```

It will ask for the login code Telegram just sent you, and your 2FA
password if you have one set. When it finishes it prints a long
`TG_SESSION` value — copy that into `.env` (replace the empty `TG_SESSION=`
line). That session string is equivalent to being logged into your account,
so keep `.env` private (it's already git-ignored).

## 2. Upload a new course part to the channel (optional)

Only needed when you have a new part's files locally and want to post them
to the channel. Skip straight to step 3 if the channel already has
everything and you just want to sync.

```bash
npm run upload -- --dir "D:\Udemy - Python 3 Deep Dive (Part 4 - OOP) (12.2022)" --part 4 --subtitle "OOP" --dry-run
```

A course that isn't one of the Python parts goes in with `--course` and no
`--part`, e.g. the Databricks one:

```bash
npm run upload -- --dir "<folder>" --course "Databricks Certified Data Engineer Associate" --subtitle "Databricks DE" --dry-run
npm run upload -- --dir "<folder>" --course "Databricks Certified Data Engineer Associate" --subtitle "Databricks DE" --sections-json
```

`--sections-json` prints the entry to paste into `data/sections.json` (the
website groups the synced videos by it). The text in the last parentheses
of the course title ("Databricks DE") becomes its tab label. The Databricks
course has its own page (`/databricks.html`); see "Databricks Course tab"
below for how a page picks its course.

`--dir` is the course folder (its subfolders are the sections, each named
like `01 - Introduction` or `1 - Introduction`; files like `001 Title.mp4` or
`1. Title.mp4`). Always run with `--dry-run` first and read
through the captions it prints — nothing is sent to Telegram in that mode.
Once it looks right, drop `--dry-run` to actually post everything. It's
slow (165 real video uploads for Part 4) and can take a long time; if it
gets interrupted, resume with `--from-section N --from-lesson N` instead
of starting over — the log lines it prints while running tell you exactly
where to resume from. After it finishes, add that part's section/video
counts to `data/sections.json` (if not already there) and move on to step
3 to pull the new messages into `data/content.json`.

## 3. Pull the video list

```bash
npm run sync
```

This writes `data/content.json`, which is committed to the repo — the
deployed server serves this file directly and never needs your Telegram
session. Whenever the channel has new videos, run `npm run sync` again
locally, then `git add data/content.json && git commit && git push` to
update the live site.

`sync` reads the newest `TG_FETCH_LIMIT` messages of the channel (default
10000), and **every message counts, not just videos**: each video usually
comes with a header or a few resource files (the channel had about 2,100
messages for 695 videos after the Databricks course). If the channel grows
past the limit, the oldest messages (the start of Part 1) silently drop out
and every course after it shifts. Keep `TG_FETCH_LIMIT` comfortably above the
channel's message count.

## Legacy option: hosted Upstash storage

1. Create a free account at https://upstash.com and a new Redis database
   (any region close to you).
2. On the database's page, open the "REST API" tab and copy the
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` values.
3. Paste them into `.env`.

The default Docker Compose setup uses its own PostgreSQL and needs no Upstash account. For `npm start` without a database URL, these optional credentials retain the old hosted storage behavior.

## Run without containers (legacy / development)

```bash
npm start
```

Open http://localhost:3000.

## Legacy deployment on free hosting

**Render.com (recommended, easiest)**

1. Push this folder to a GitHub repo, with `data/content.json` committed
   (make sure `.env` is *not* committed — `.gitignore` already excludes it).
2. On Render: New → Web Service → connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Don't set any `TG_*` env vars on Render at all — the server runs fine
   without them and just serves the committed `data/content.json`. Your
   Telegram session stays only on your own machine. Do add
   `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (same values as
   your local `.env`) so progress-saving works on the live site.
5. Free web services on Render sleep after ~15 minutes idle and wake up
   slowly on the next request, and the disk is not persistent across
   deploys. Neither matters here: the video list is a static file in the
   repo, and progress lives in Upstash, not on Render's disk.

**If you want it to never sleep:** the only *actually* free-forever,
always-on option is a small VM on a cloud "always free" tier — Oracle
Cloud's Always Free VM or Google Cloud's e2-micro free tier. That needs a
bit more setup (SSH in, install Node, run the app with `pm2` or a systemd
service) but has no sleep/cold-start and no time limit. Ask if you want a
walkthrough for either.

## Notes / caveats

- Uses the `telegram` (GramJS) package to log in as your own account (not a
  bot) — this is required to read a channel's full message history. GramJS
  itself is archived upstream (no longer actively maintained) but is still
  the most widely used and stable library for this; there's a community
  fork (`teleproto`) if GramJS ever breaks against a future Telegram API
  change.
- Only messages containing a video are listed; the first line of the
  caption is used as the title (falls back to "Video #<id>" if there's no
  caption).
- `POST /api/sync` lets you trigger a manual re-sync without waiting for the
  cron schedule. Send the key in a header, not the URL:
  `curl -X POST -H "Authorization: Bearer $ADMIN_KEY" -H "X-LMS-Request: 1" <site>/api/sync`.
- Progress endpoints: `GET /api/progress/:email` and
  `PUT /api/progress/:email` (body: the full status map). Both return 503 when neither PostgreSQL nor Upstash is configured.

## Databricks Course tab

`/databricks.html` (the "Databricks Course" tab) has two views, chosen with the
buttons at the top (`#roadmap`, the default, and `#lessons`):

- **2-week roadmap** (`public/day-roadmap.js`, shared with the Web APIs page): an overview, Day 0 (setup) and
  Day 1 to Day 14 (tickable Learn / Build / Check lines, one concept or action per line, and a
  "Write" notes box each), and four trackers. The five Databricks Academy courses are taken
  inside the 14 days: a day that has one starts with a **Course** block ("Course 3, part 2
  of 3 — ..., about 2 hours") whose lines follow what the course covers; Day 1 is all of
  Course 1 and shows a screenshot of the learning page with a numbered pin on the course
  card. The overview and the "Databricks courses" tracker list which days belong to which
  course. Every Build of Days 1 to 14 (Day 13: the on-call drill) is a **job task**: a
  `**Build — job task, about N hours**` label, a `Ticket: "..."` paragraph saying what the team
  needs (dirty and late files, reruns, audits, incidents, access rules, backfills, slow jobs), then
  one step per line, each with something to prove (a count, an exact error, before-and-after
  numbers); the ChatGPT prompt then tells the chat to act as a team lead. The text comes from
  `data/databricks-roadmap.json`, served at `GET /api/databricks-roadmap` and built
  from the Markdown roadmap with
  `python3 scripts/build_databricks_roadmap.py <path to databricks-2-week-roadmap.md>`.
  Task ids are numbered per day (`d3-2`, tracker `t1-4`), so adding or reordering lines in
  the Markdown moves saved ticks. A day is saved under a key, `d<N>` for Day N, unless a
  `<!-- key: d3 -->` comment under its heading says otherwise, so renumbering or moving a day
  keeps its notes. A line `![alt](roadmap-images/x.png)` next to the Markdown file is copied to
  `public/roadmap-images/`, and `**Pin 1 (26%, 44%):** text` lines under it become numbered
  pins. Ticks and notes are saved per account at
  `/api/databricks-roadmap-progress/:email` (`{checked, notes}`), apart from the
  lessons' progress. Every day ends with a **Learn with ChatGPT** button. It opens `chatgpt.com/?q=`
  with a ready prompt (`AiTutor.roadmapPrompt(day, roadmap)` in `public/ai-tutor.js`) and also copies it,
  in case the box stays empty. The prompt carries the whole plan of the day and asks for short answers
  ("keep your answers short", one item or step per message), explained in simple words to the depth a
  strong middle data engineer needs (how things work and why, not only what to type), in this order:
  - **A warm-up:** up to three questions from earlier days of the same roadmap, only from lines that are
    ticked (`RecallPlan.warmup`: one, three and seven days back). Nothing ticked, no warm-up.
  - **The theory:** each Learn item explained with a small example, then what the simple version left out
    and when the idea is a bad choice. The learner explains it back without notes; below 4 of 5 the chat
    explains the missing part again and asks again, up to three times. Where the plan lists what a topic must
    cover (AWS), the chat covers every point and, after the last topic, sorts them into explained well, weak and
    not covered, and teaches the last two groups before it goes on.
    Where an item names LMS Checklist questions ("Answers checklist: ..."), the chat answers each one
    (the question word for word and a short answer to give the mentor), has the learner say it back and
    scores it, and gives a review sheet of every question with a 1–2 sentence answer when the theory is
    done. A day with a Course block starts with the course.
  - **The docs, only where needed:** the chat explains everything itself. One to three times a day, when the day's
    work depends on an exact fact (a limit, a default, a setting, a version, a warning), it doesn't tell the fact:
    it says why the page is worth reading, sends the learner there, and goes on only when the sentence that
    answers its question is pasted. Never for general ideas.
  - **The hands-on part**, as much help as the day's AI mode allows (see "AI modes" below): one hint per step, a
    hint only after the learner's own try, or no help until the finished work comes back for a review. The
    learner always types the code, and the full solution comes only after two real tries. Then an interview round: the Check yourself
    questions plus the chat's own, as many as the day's topics need (more for important, long or deep
    ones). Every check (a short question, a say-back, Check yourself) ends with a short model answer
    the way a strong candidate would say it in an interview; on graded days a question about the
    learner's own task work gets only what a strong answer must cover. Job tickets
    make the chat a team lead; on graded days it gives hints only and goes through the task's checklist
    as what the work must meet.

  **AI modes.** The goal is a developer who can work with AI closed and uses it only as a tool, so every study day of the
  five roadmaps says how much AI may help (`public/ai-mode.js`, `AiMode`): **AI teaches** on the first days of new tools,
  **You first** on most days, and **AI closed** on more and more days towards the end: repair drills, SQL and test days,
  repeated work and the capstones. On an AI-closed day the chat still explains the theory; then the learner does the hands-on part
  alone, brings the finished work for a review, and finds a planted mistake in code the chat writes. The mode is the
  `<!-- ai: teach|try|off -->` line under the day's heading in the Markdown and `ai` in the JSON; the page and
  Today's card show it, with the lists "Don't know where to start?" and "Stuck? Do this before you open AI" on the page. When you change a mode, change
  the day list under "Learn to work without AI" and the "Work without AI" tracker too: `test/ai-mode.test.js`
  compares them. The mode is not a task, so changing it never moves a tick.

  Links stay under 20,000 characters (chatgpt.com accepted a 32,000-character `?q=` link when this
  was checked on 2026-12-22).

  The roadmap is also part of the **daily plan**, as the last part of the data engineering
  track (see "Data engineering track on Today" below).
- **Video lessons**: lists the 149 lessons of the
  Databricks Data Engineer Associate course by section, with the same search and
  Not watched / In progress / Done menu as the Python Deep Dive page. Both pages
  run the same `app.js`; attributes on `<body>` choose what each shows:

- `data-course="Databricks"` keeps only the parts whose name contains that text.
- `data-exclude="Databricks"` (on `index.html`) drops them, so the Python page
  shows Python parts only. A new course gets its own page by copying
  `databricks.html` and changing these attributes.
- `data-progress="/api/databricks-progress"` is the page's progress route.
  Progress is saved under `databricks:<email>` in Upstash via `GET`/`PUT
  /api/databricks-progress/:email`, separate from the Python page's.

## Data Warehouse tab

`/data-warehouse.html` is a one-month plan for the data warehouse module of the Innowise Big Data DE Trainee
course (Block M in the course LMS; the old address `/block-m.html` redirects here): databases
(PostgreSQL internals on Pagila), data modeling and Data Vault (on the Airline Dataset), MPP, Snowflake
theory, Snowflake tasks 1 to 3, dbt and SADA (Snowflake, Airflow, dbt, Airbyte). It is Day 0 (setup,
90 minutes) and Days 1 to 30 (7 hours each, about 210 hours), in an order chosen so each topic is
ready before a task needs it; the Snowflake trial starts on Day 11 so it lasts to the end of SADA.

- **LMS text word for word.** Every checklist question of the LMS is a tick line under a
  `**Checklist — ... (from the LMS, word for word)**` label, and the page shows those lists in red
  (`renderBlocks` in `public/day-roadmap.js`). Graded task texts are quotes: Markdown lines that start
  with `> ` become `{"t": "quote", "lines": [...]}` blocks, shown as written with their spaces and
  never as ticks. `test/fixtures/block-m-lms-lines.txt` holds the 438 LMS lines as the LMS writes
  them; `test/block-m-roadmap.test.js` fails if one of them changes or is lost.
- **Learn topic by topic.** On the theory days (1–13 and 21) every Learn line ends with
  `→ **Answers checklist: 4.1.1, 4.2.1**`, the red questions it answers (`4.2` on Snowflake days is section 4,
  question 2; `Quick Summary 1` is the dbt summary list), or `→ **No checklist question: ...**`. Topics follow the
  checklist order, so a day is: study a topic, answer its red questions, tick them, next topic.
  `test/block-m-roadmap.test.js` fails if a red question has no topic or a topic names a question that does not exist.
- **Graded work stays the learner's.** Task days give steps, docs and the proof each step needs,
  never the solution. Their Build label is `Build — task work, ...`; on those days the ChatGPT
  prompt says "never give the solution, even if I ask". On theory days it quizzes the red questions
  one at a time.
- Source: `../block-m-roadmap.md`, built with
  `python3 scripts/build_databricks_roadmap.py ../block-m-roadmap.md data/block-m-roadmap.json`.
  The LMS text it copies is kept in `../block-m-checklists.md`. Served at `GET /api/block-m-roadmap`.
- Ticks and notes: `/api/block-m-roadmap-progress/:email`, saved under `block-m-roadmap:<email>`. The data
  file, the API, the progress namespace and the internal track key `blockm` keep their old names, so ticks
  saved before the rename still count.
- **Learn with ChatGPT**: `AiTutor.roadmapLink(day, 'blockm')`, as on the Databricks page. It answers
  the red LMS questions while it teaches; on graded days it teaches and hints but never gives the
  solution. The longest link is about 19,000 characters, because it carries the day's LMS questions.
- Daily plan: the second part of the data engineering track (below), right after the AWS basics.

## AWS tab

`/aws.html` is a hands-on AWS data engineering roadmap: S3, Iceberg, Glue, Athena, DMS, CDC, zero-ETL and
Redshift, all created with Terraform and shipped by an Azure DevOps (ADO) pipeline. It is Day 0 (setup, 2 hours)
and Days 1 to 28 (7 hours each, about 200 hours) in three stages:

- **Stage 1, Days 1–8**: the basics of every tool, one main topic a day. `test/aws-roadmap.test.js` fails if a tool
  the learner must know after 8 days is no longer covered.
- **Stage 2, Days 9–24**: each tool in depth, with streaming, orchestration, governance and an on-call drill.
- **Stage 3, Days 25–28**: a capstone from an empty account, then interviews and applications.

Each study day has the same parts, and the test checks them: **Learn** (one idea per line with its official page,
and under it the 3 to 6 points it must cover, see below),
**Build** (a job ticket whose steps name a proof), **Practice — on your own** (tasks without steps or hints) and
**Check yourself**. It also says what the day costs, and a day that pays for RDS, DMS, Redshift or Kinesis by the hour
ends its Build by destroying them.

- Source: `../aws-roadmap.md`, built with
  `python3 scripts/build_databricks_roadmap.py ../aws-roadmap.md data/aws-roadmap.json` (the script groups days under
  `# Stage N:` headings as it does under `# Week N:`). Served at `GET /api/aws-roadmap`.
- Lab files in `public/downloads/aws-lab/`: `shop_schema.sql` and `shop_generator.py` (a small shop in PostgreSQL that
  keeps inserting, updating and deleting, and reports what it changed, so a CDC copy can be compared with it), and
  `cdc-compose.yml` (PostgreSQL, Kafka and Debezium for Day 17). They were tested locally in Docker. The labs that need
  an AWS account or Azure DevOps were written from the official documentation and have not been run end to end.
- Prices and versions in the text are for `us-east-1`, checked in December 2026.
- **Must cover:** lines `  + ...` under a Learn item (`must` in the JSON): how it works, the usual mistake, when not to
  use it. They were written against the official pages in December 2026. The page shows them closed under each topic, and
  the prompt makes the chat account for every one. A line `  + Docs: ...?` asks for an exact fact, at most three a day: the
  chat must not tell it but send the learner to the page. They have no task id, so they can be changed without moving
  saved ticks. Any roadmap can have them; so far only this one does.
- Page: the same `public/day-roadmap.js` as the Databricks roadmap. A link to `/downloads/...` in the text downloads the file.
- Ticks and notes: `/api/aws-roadmap-progress/:email`, saved under `aws-roadmap:<email>`.
- **Learn with ChatGPT**: `AiTutor.roadmapLink(day, 'aws')`, the prompt of the Databricks page with an AWS learner,
  project and rules. It has one more step: the Practice tasks, where the chat gives no
  hints until the learner has tried.
- Daily plan: Days 0–8 are the first part of the data engineering track (below), and Days 9–28 the third.

## Web APIs tab

`/apis.html` is a hands-on roadmap on getting data from the web: official REST APIs (MBTA, GitHub),
the GTFS Realtime protobuf feed, a polling collector, the hidden APIs behind websites (DevTools,
cookies, CSRF tokens, ASP.NET hidden state, request signatures), Scrapy and Playwright on practice
sites, Server-Sent Events, dlt, tests, secrets and alerts, and a capstone with Tashkent buses from the
Yandex Maps web API (used with Yandex's written permission). It is Day 0 (setup, 45 minutes) and
Days 1 to 12 (6 to 7 hours each, about 80 hours): each study day is a short **Learn** list with one
official link per line, a **Build** job ticket with 6 or more steps that each name a proof, and
**Check yourself**. The overview has the scraping rules (practice sites, official APIs or written
permission only; `robots.txt`; 1 request per second; stop at a captcha; no keys in Git).

- Source: `../web-apis-roadmap.md` (next to the Databricks one), built into `data/apis-roadmap.json`
  with `python3 scripts/build_databricks_roadmap.py ../web-apis-roadmap.md data/apis-roadmap.json`
  (the same script and format: `## Day N:` headings, `<!-- minutes: N -->`, `# Week N:` headings,
  and trackers under `# Progress trackers`). Served at `GET /api/apis-roadmap`.
- Page: the same `public/day-roadmap.js` as the Databricks roadmap, configured by data attributes on
  `#roadmap-view` (`data-source`, `data-progress`, `data-store`, `data-tutor`). There are no video
  lessons, so the page has no `app.js`.
- Ticks and notes: `/api/apis-roadmap-progress/:email` (`{checked, notes}`), saved under
  `apis-roadmap:<email>`; the route is in `public/auth.js`'s synced progress routes.
- **Learn with ChatGPT** at the end of every day: `AiTutor.roadmapLink(day, 'apis')` uses the Web
  APIs learner, project and scraping rules (`ROADMAPS` in `public/ai-tutor.js`) instead of the
  Databricks ones; the on-call drill and the job tickets make the chat act as a team lead.
- Daily plan: the last part of the data engineering track (below).

## Production tab

`/production.html` teaches what job posts ask of a strong middle data engineer and no other roadmap here covers. The
topics come from `../de-demand-report/` (105 posts): Airflow is in 65% of Middle posts, ClickHouse in 30%, data quality in
49%, monitoring in 35%. Day 0 and 18 days of about 7 hours, all in Docker on one computer, free:

- **Stage 1, Days 1–4**: Docker, then Airflow 3 (intervals and idempotent loads, backfills, sensors, assets, tests,
  alerts and an on-call drill). **Stage 2, Days 5–7**: ClickHouse. **Stage 3, Days 8–10**: Kafka, Spark Structured
  Streaming into Iceberg, a live dashboard with an SLO. **Stage 4, Days 11–14**: data quality and contracts, lineage and
  access, Kubernetes, a legacy migration. **Stage 5, Days 15–18**: a capstone, then a mock interview day.
- The overview maps every requirement of the report to a day here or to another roadmap.
  `test/production-roadmap.test.js` fails if a skill is no longer taught on its day.
- Source: `../production-roadmap.md`, built with
  `python3 scripts/build_databricks_roadmap.py ../production-roadmap.md data/production-roadmap.json`. Served at
  `GET /api/production-roadmap`; ticks and notes: `/api/production-roadmap-progress/:email`, saved under
  `production-roadmap:<email>`.
- Lab files in `public/downloads/production-lab/`: `compose.yml` starts the platform in parts (profiles `airflow`,
  `clickhouse`, `kafka`, `spark`, `lineage`, `dashboard`), because all of it together doesn't fit in 8 GB.
  `clicks_generator.py` sends events with duplicates, late and broken messages and prints the true totals.
  `legacy_dwh.sql` is the undocumented mart to migrate, `slow_queries.sql` and `review_dag.py` are the material of Day 18.
  They have planted problems on purpose: don't "fix" them.
- **What was tested** (December 2026, Apple M2, 8 GB for Docker), and where the numbers in the steps come from: every
  profile of the platform; the image and memory limits of Day 1; the daily load, a 30-day backfill run again, the
  deferrable sensor, the shared Fernet key and a deadline alert (Days 2–4); 15 million rows in ClickHouse and PostgreSQL,
  the engines, retries, backup, replicas and the loss of Keeper, and a dbt model (Days 5–7); Kafka to Spark to Iceberg
  with a full replay, and Kafka to ClickHouse (Days 9–10); lineage in Marquez (Day 12); a job on kind, also from Airflow
  (Day 13); the migration to equal cells (Day 14). **Not run:** the Python consumer of Day 8, watermarks, the Grafana
  dashboards and alerts, most of the data quality day, the CI steps and the capstone.
- Versions that must move together: Spark in `spark.Dockerfile` with its Iceberg and ClickHouse runtimes (Iceberg 1.12 has
  none for Spark 4.2 yet), and the Airflow version in `airflow.Dockerfile` with its constraints file.
- Daily plan: the sixth part of the data engineering track (below), after Zillacode, because it needs Spark, and before
  Databricks, because local job posts ask for its tools more often.

## Data engineering track on Today

Every study day on Today gets one more task after the topic and the four problems: the next
unfinished step of the **data engineering track**, in this order (`public/track-plan.js`,
`TrackPlan`; `CareerPlan.dayPlan` adds it as a `type: "track"` task):

1. **AWS basics**: Days 0 to 8 of the AWS roadmap, done when all their lines are ticked on `/aws.html`
   (`progress.checked["aws:d3"]`). The card links to `/aws.html#day-3`.
2. **Data Warehouse roadmap**: its 31 days (Day 0 to Day 30), done when all their lines, red LMS questions
   included, are ticked on `/data-warehouse.html` (`progress.checked["blockm:d3"]`). It comes before the rest of AWS
   because the module is graded. The card links to `/data-warehouse.html#day-3`.
3. **AWS in depth**: Days 9 to 28 of the AWS roadmap, with the same `aws:` keys. It is the only track split into two
   parts: `TrackPlan.PARTS` holds the order and `TrackPlan.partOf` tells which part a day belongs to.
4. **Spark course**: the 15 days of the Spark roadmap (`data/roadmap.json`, minutes from each
   day's `time`). A day is done when every item of it is ticked on `/roadmap.html` (items titled
   "optional" are not needed); Today mirrors that into `progress.checked["spark:d3"]`. The card
   links to `/roadmap.html#day-3`.
5. **Zillacode**: the 52 problems of `data/zillacode-problems.json`, built from Zillacode's own
   problem table by `python3 scripts/build_zillacode_problems.py <zillacode clone>` and served at
   `GET /api/zillacode-problems`. They come four a day, easiest first (Easy, Medium, Hard, each
   by number; 20, 35 and 50 minutes), as 13 sets. Each problem opens in the local Zillacode app
   (`http://localhost:5173/ide/<n>`, `docker compose up` in the clone) and is ticked on Today
   (`progress.checked["zillacode:12"]`); a set is done when its four are ticked.
6. **Production roadmap**: its 19 days (Day 0 to Day 18), done when all their lines are ticked on
   `/production.html` (`progress.checked["production:d3"]`). The card links to `/production.html#day-3`.
7. **Databricks roadmap**: its 15 days, done when all their lines are ticked on
   `/databricks.html` (`progress.checked["databricks:d3"]`).
8. **Web APIs roadmap**: its 13 days (Day 0 to Day 12), done when all their lines are ticked on
   `/apis.html` (`progress.checked["apis:d3"]`). The card links to `/apis.html#day-3`.

**The daily problems are done with AI closed**: a line above them asks for 25 minutes alone, and to rate a problem
"Needed help" when AI or a solution was used, which brings it back soon.

**Remember: questions on what was learned.** Today starts with five questions from the roadmaps
(`public/recall-plan.js`, `RecallPlan`; about two minutes each, one task in the day's progress ring):

- They are the roadmaps' own: every "Check yourself" line of the AWS, Data Warehouse, Production, Databricks and
  Web APIs roadmaps, the red LMS theory questions (word for word), and the checklist questions of the Spark topics.
- **Only what was learned:** a question can come only while its own line is ticked on its page. The day planned for
  today waits, because the lesson asks its own questions. Nothing ticked: no block. If a page's ticks fail to load,
  the block is hidden and the saved list stays as it is.
- Up to three due questions come first, then new ones: every learned day gets one question before any gets a
  second, the last finished day first. The five are saved for the date; **5 more questions** adds others.
- **ChatGPT checks the answers.** **Check me with ChatGPT** (`AiTutor.recallLink`) opens it as an examiner with the questions
  still open: it asks them one by one, gives feedback and a score from 1 to 5, and ends with a block such as
  `LMS result 2026-12-26` / `aws:d5-24 = 4 | what was missed`. A chat can't write to this site, so the learner copies the block
  and presses **Paste the result** (`RecallPlan.applyResult`; if the browser refuses the clipboard, a box opens).
- **The score decides when a question returns:** 1–2 the next day, 3 after 3 days, 4–5 after 7 and then 21 days; the
  third 4–5 in a row finishes it. What was missed is shown under the question and goes into the next check's prompt.
  Without ChatGPT, "Rate yourself" shows Forgot, Partly and Knew it, which count as 1–2, 3 and 4–5.
- Saved in the main progress as `recall: {days: {date: {questionId: place}}, answers: {questionId: {date: score}},
  missed: {questionId: text}}`.
  It is not shown for tomorrow, nor on a day that belongs to a deadline project.

The cards of the AWS, Data Warehouse, Production, Databricks and Web APIs days carry the same Learn with ChatGPT
button as their pages. A day finished on its own page is mirrored with `src: "roadmap"`, so unticking a line there takes
the mark away again. Today loads all seven sources or none: a later part is never planned because
an earlier one failed to load. Today's saved plan keeps a finished track task (one per study day);
an unfinished one that is no longer next is swapped for the next, and old saved plans with a
`databricks` task are read as track tasks. The career forecast plans one track step per study day,
so the "Data engineering track" step of the path card shows the days left and the date for
the whole track and for each part. The track runs alongside the levels: it does not move Junior,
Middle or Strong Middle, and its tasks are left out of the recent-pace figure. A deadline project
still owns its days.

## Spark Roadmap tab

`/roadmap.html` (the "Spark Roadmap" tab at the top of the page) is a
15-day Spark plan (Monday to Friday), in three phases. Each day has one part,
with its own progress bar and notes box:

- **Days 1–9, theory** (learn the module checklist's 80 questions in 7
  sections): 3–4 topics a day. Each shows the checklist question(s) it answers
  (in red), one article to read and one "Learn:" sentence. Topics marked
  "beyond the checklist" go deeper into how Spark decides how to run a query.
- **Days 10–11, videos:** Module 6 (Batch Processing) of DataTalksClub's Data
  Engineering Zoomcamp, its 16 units split over two days (about 2 hours each),
  each linking the YouTube video and the unit's notes; Day 11 ends with the
  module's optional homework.
- **Days 12–15, Zillacode prep and optimization labs:**
  lesson-and-exercise notebooks in `public/spark-lab/notebooks/`:
  `zillacode_prep_day12.ipynb`, `zillacode_prep_day13.ipynb` and
  `zillacode_prep_day14_15.ipynb`, one notebook for Days 14 and 15 (Lessons
  1–8 are Day 14, Lessons 9–14 are Day 15; both days link to it). They teach
  the DataFrame API that the theory days and the Zoomcamp module don't cover,
  everything the 52 PySpark problems of
  [Zillacode](https://github.com/davidzajac1/zillacode) use, and from Day 13
  also how Spark runs it: reading physical plans and the Spark UI, and making
  queries read, shuffle and sort less. Each lesson explains one tool in depth
  with example cells (their output is stored in the notebook), followed by
  quick exercises: `etl(...)` functions in Zillacode's format with the
  expected output under the task, 🔍 read-the-plan questions, and ⚡
  make-it-faster problems with a plan target; the answers are collapsed at
  the end. Day 12: how Zillacode runs and checks an answer, columns, filters,
  `when`, nulls, text, regular expressions and unions. Day 13: reading plans,
  Catalyst's pushdown and pruning, dates, aggregations and how a `groupBy`
  runs, the fan-out trap, pivot and arrays. Day 14: join types and the five
  join algorithms (hints, AQE's switch at run time), skew and salting, window
  functions and how they run. Day 15: Hard-problem patterns, Spark SQL,
  reading less (pruning, sorted files, partition folders, small files),
  caching, UDF costs, performance mistakes, a final optimization problem and an
  optimization checklist. Days 13–15 save the small tables as Parquet
  (so plans show real file scans) and generate 10 million sales rows in
  `data/big/` (about 160 MB, plus about 450 MB of copies on Day 15), so each
  optimization is measured with a small `measure()` helper that reads the
  Spark UI's REST API. The setup cell turns ANSI mode off so Spark 4.2
  behaves like Zillacode's Spark 3. Every example and answer was run on
  PySpark 4.2.0, and each notebook was re-run top to bottom in a fresh kernel
  with the same outputs (apart from timings and internal ids). Day 15 ends
  with setting up Zillacode, which now runs only locally with Docker
  (`docker compose up`, then `http://localhost:5173/questions`).

Earlier versions are in git history: the Lab notebooks
(`git show b80b0ed:public/spark-lab/notebooks/day01_lab.ipynb`), the
practice-only notebooks
(`git show 2d2b4a1:public/spark-lab/notebooks/practice_day12.ipynb`), and
the Zillacode-only Days 13–15
(`git show 8f49c52:public/spark-lab/notebooks/zillacode_prep_day13.ipynb`), and
the separate Day 14 and Day 15 notebooks, with Day 15's 75-minute mock exam
(`git show 8da797c:public/spark-lab/notebooks/zillacode_prep_day15.ipynb`).

The *Checklist coverage* panel lists every checklist question, the day that
covers it and whether its topic is ticked. Set a start date and the page
shows which study day today is; weekends count as catch-up time.

- Checklist data lives in `data/roadmap.json`. Each day nests
  `parts` → `activities` → `blocks` → `items`. Items can carry `url` (the
  title becomes a link), `links` (extra links after the text) and, on answer
  cards, `q` and `asks` (the checklist codes and questions they answer, which
  feed the coverage panel). Text can mark code with `backticks`. Edit the file
  directly to add or change items; keep each item's `id` stable so saved
  checkmarks still line up.
- **Databricks course links.** `data/course-links.json` maps roadmap item ids
  (the theory topics) to lessons of the Databricks
  Data Engineer Associate course in the channel. Each entry gives the
  lesson's section number `s`, lesson number `l` and `title`, a `kind`
  (`theory` = lecture, `lab` = hands-on demo, shown as "Demo"), a `fit` (`match`, `intro` =
  the course only touches the topic, `background` = related, not the same
  topic) and a one-line `note`. The page (`/api/course-links` plus
  `/api/content`) turns them into Telegram links shown in a blue box under the
  item; an entry shows only when that video is synced and its title matches,
  so nothing links to the wrong lesson. They were matched by reading the
  lesson transcripts against the checklist questions. Many topics here have
  no link because the course (a certification prep) doesn't teach them:
  Catalyst, Tungsten, lazy evaluation, RDDs, join algorithms, salting, memory
  regions, caching, driver OOM, Change Data Feed and watermarks.
- The previous 15-day roadmap is in git history (`git show
  2dfe373:data/roadmap.json`). Its checkmarks and notes stay in saved progress
  but no longer show, because the new item ids and note keys start with `v2-`.
- Notes are saved under `v2-<day>-<part>`: `theory`, `video` or `practice`
  (older `v2-<day>-lab` and `v2-<day>-zillacode` notes stay in storage but no
  longer show).
- With an email entered, progress is saved in Upstash under `roadmap:<email>`
  (separate from the course's `progress:<email>`) via
  `GET`/`PUT /api/roadmap-progress/:email`. Without one, it's kept in the
  browser's localStorage.

## Russian Roadmap tab

`/russian.html` (the "Russian Roadmap" tab) is a 240-day plan from B1 to B2,
with grammar as the main work. The page has month tabs, a grid of the month's
30 days, the selected day's checklist (3–5 tasks, 1½–2 hours), and one notes
box for the error log. Set a start date and the page opens on today's day.

- Each month is 4 weeks of 7 days, then a monthly check (day 29) and a catch-up
  day with an optional Mosfilm film (day 30). Every day starts with the word
  app. A week has two grammar topics (learn, drill, then a mixed drill on
  Friday with two advanced Russian for Free case tests), four sessions with the
  vocabulary book (Terence Wade, *Using Russian Vocabulary*: one unit every
  1¾ weeks), four episodes of «Кухня» on STS's official YouTube channel (always
  after the words), and speaking and writing that use the week's grammar on the
  episodes and the book's topic. Sunday is light: reviews, the weekly check and
  a rewatch without subtitles. Weeks 1–28 cover cases, verbs, motion verbs,
  numbers, complex sentences, government, participles and verbal adverbs, and
  style; weeks 29–32 are ТРКИ-2 practice. After «Кухня» (episode 21 isn't on
  the official channel) the plan moves on to «Отель Элеон».
- `data/russian-days.json` is built by `scripts/build_russian_plan.py`, which
  holds the topic table, the book's units and pages, and the episode list. Edit
  the script and run `python3 scripts/build_russian_plan.py`; run it with
  `--check` to confirm every link opens (YouTube links are checked through
  oEmbed). Task ids are `b<day>-<slot>`.
- Each task carries everything it needs (links, the AI chat prompt, the weekly
  questions), so no task points anywhere else on the page.
- A task's `text` is the plain instruction; its `links` list holds the exact
  resources, shown one per line under the task as `{ type, title, url }` (types:
  Lesson, Exercise, Video, Watch, Read, Book, Words, AI partner, Exam task,
  Test, Tool, Course). Links come in the order you use them; the word app is
  last, except in the Words task.
- The plan was rebuilt for B1 → B2 on 2026-11-21. Progress saved before that
  has no `plan: "b1-b2"` marker: its start date moves to `oldPlanStartDate`, so
  the new plan starts on the date you pick. Old ticks stay in storage but no new
  task uses their ids.
- Notes from the old per-stage and weekly notes boxes are folded into the one
  notes box when progress loads.
- Words are learned in a separate app,
  [Слово за словом](https://anki-russian.onrender.com/) (repo:
  [anki_russian](https://github.com/usmanov-saidakbar/anki_russian), a static
  site on Render). Its new words follow the vocabulary book (the units in the
  publisher's preview for now), then the Kelly B1–B2 list, plus data-engineering
  terms, with spaced repetition and word tests. Each day's Words task links to
  it. To move the app, change `APP` in `scripts/build_russian_plan.py`.
- The word app previously synced through `GET`/`PUT /api/anki/:email`.
  These routes now require the matching account session and same-origin
  mutation headers, like the other progress routes. The external word app
  needs an authentication integration before it can sync again.
- Progress is saved under `russian:account:<id>` in the configured database via
  authenticated `GET`/`PUT /api/russian-progress/:email`, with an account-scoped
  browser cache. It holds ticks, the notes box and the start date. The word
  fields left over from the old on-page trainer (`cards`, `myWords`, `wordLog`)
  are dropped when progress loads.

## LeetCode problems (part of the daily plan)

`/leetcode.html` redirects to Today. **LeetCode is used for Python only**: 78 Python and 12 pandas
problems, grouped by the patterns that Python screens ask, are part of the problem pool that fills
Today's four problems. SQL comes from PostgreSQL Exercises, StrataScratch, DataDriven, DataLemur and
HackerRank. The data file also keeps LeetCode's SQL and Bash problems, but `PrepEngine.leetcodePool`
leaves them out: one that was solved before stays as evidence for its topic (`past`) and is never
planned or brought back. A saved plan that still holds one gets another problem in its place.

The original 80-day day-by-day view is no longer shown; the notes below describe the data and the
submission sync, which still apply.

- **Heatmap.** Today's Activity section shows your LeetCode submission calendar laid
  out like LeetCode's own (one block per month, "Current" or a year, total
  active days and max streak). Enter your LeetCode username once; it's saved
  with your progress. The server fetches the public calendar from LeetCode's
  GraphQL API (`GET /api/leetcode/:username?year=`, cached for 5 minutes),
  because LeetCode doesn't allow calls straight from the browser. Without a
  username, or if LeetCode can't be reached, the heatmap counts the solves you
  rate on this page instead.
- **Problems in the data file.** All of LeetCode's SQL 50, the free Database problems that
  train the patterns asked most (top-N per group, latest row per key, running
  totals and moving averages, LAG/LEAD, gaps and islands, recursive CTEs,
  pivots), 12 of them again in pandas, the 4 Shell problems, and 78 Python
  problems on dicts and sets, counting, parsing strings, sorting and two
  pointers, prefix sums and sliding windows, intervals, stacks and queues,
  heaps, small designs (LRU cache, versioned key-value store) and graphs
  (topological sort, connected records). Each topic has one line on the idea
  it trains. Dynamic programming, trees and backtracking are mostly left out,
  since DE rounds rarely ask them.
- **Days (original plan, kept in the data).** Each study day had about 25 minutes of SQL (later pandas and shell)
  and 35 minutes of Python, easiest first. Day 7 of each week has no new
  problems: catch up, then a timed mock of the week's hardest SQL-side and
  Python problem (20 minutes each).
- **Adaptive reviews.** The new scheduler replays the existing solve history. Difficulty, elapsed time, successful spaced retrieval and lapses change the interval. Strong problems continue receiving maintenance reviews (maximum 180-day interval); there is no permanent retirement. Review priority combines estimated forgetting risk and repeated mistakes, with topic mixing. This is a transparent heuristic, not a fitted memory model.
- **Auto-marking.** When the page loads with a username (Today → Activity) and a
  start date (Settings → LeetCode sync), your
  latest 20 accepted LeetCode submissions (from the start date on) mark plan
  problems as *Solved*: new ones, or re-solves that were due. The language
  decides the track: Pandas → pandas, SQL dialects and Bash are not imported (unless that
  problem was solved here before), anything else → Python. Change the answer if you needed help.
- `data/leetcode-plan.json` is built by `scripts/build_leetcode_plan.py`, which
  holds the topics, their problem slugs and how days are filled. It asks
  LeetCode's API for each problem's number, title and difficulty, and stops if
  a slug is wrong or a problem is premium-only. Edit the script and run
  `python3 scripts/build_leetcode_plan.py`. Problem ids are
  `<track>:<slug>` (`sql`, `pd`, `sh`, `py`), so the same problem in SQL and in
  pandas is tracked separately; keep them stable so saved progress lines up.
- `data/external-problems.json` holds the StrataScratch, DataDriven and PostgreSQL
  Exercises problems:
  - every free StrataScratch question for the Data Engineer role;
  - DataDriven's curated SQL, Python, data modeling, pipeline and PySpark lists;
  - all 71 exercises on pgexercises.com, in the site's order. You solve them in the
    site's own editor, with no account.

  Titles, links, difficulty, minutes, companies and the sites' topic tags come from
  the sites. `python3 scripts/fetch_external_problems.py` refreshes the file (about
  4 minutes) and stops if a page has changed shape. Name sites (`stratascratch`,
  `datadriven`, `pgexercises`) to refresh only those and keep the rest. Then run
  `python3 scripts/build_preparation_catalog.py`, which picks each problem's skill
  from those tags. Ids are `stratascratch:<number>`, `datadriven:<slug>` and
  `pgexercises:<category>/<page>`.

  pgexercises.com has no difficulty labels or tags. Its difficulty here is our own
  estimate, set per category in the catalog builder. The skill comes from the
  site's own answer query: a window function → `sql-windows`, `WITH RECURSIVE` →
  `sql-recursion`, anything else → `sql-basics`. The answer is read only for that
  and is never saved. The planner takes the exercises in the site's order (their
  `sortKey`) when it ranks them equally with other problems. Adding them moved a
  new learner's forecast at 5 days a week from 287 / 427 / 709 to
  336 / 466 / 749 days (Junior / Middle / Strong Middle). Using LeetCode for Python only then
  brought it to 263 / 393 / 686.
- Progress is saved under `leetcode:account:<id>` in the configured database via
  authenticated `GET`/`PUT /api/leetcode-progress/:email`, with an account-scoped
  browser cache: the start date, the LeetCode username, every solve with
  its date and answer, the day-7 ticks and the notes box.

## Interview Questions tab

`/interview.html` (the "Interview Questions" tab) holds question sets from real
data engineering selection rounds: the questions only, no solutions. Each set is
a folder under `interview/`; the first is `interview/northbank-stage1/`, ten
advanced SQL tasks on a PostgreSQL database of a digital bank.

- **Page.** Every question is a card you open to read; tick it when it's solved.
  Above the cards, a "Tables, schema and Ledger Rulebook" box holds what every
  question depends on (the rulebook R1–R12, the schema, the answer format). One
  notes box at the bottom. Progress is saved under `interview:account:<id>` in
  the configured database via authenticated `GET`/`PUT /api/interview-progress/:email`,
  with an account-scoped browser cache.
- **Content.** `data/interview-questions.json` is built by
  `scripts/build_interview_questions.py`, which copies the text from the set's own
  `TASKS.md`, `DATASET.md` and `sql/00_schema.sql` (nothing is retyped) and the page
  renders it as Markdown. To add a set, put its folder under `interview/` and add an
  entry to `SETS` in the script. Question ids are `<set id>:T<n>`, so keep them stable.
- **Data.** The NorthBank dataset (107 MiB, 2.78 million transactions) is too big for
  one GitHub file, so it is stored as six 20 MiB chunks in
  `interview/northbank-stage1/dataset/`. In that folder, `./restore_data.sh` joins
  them back into `northbank_public.tar.gz`, checks the SHA-256 and unpacks the CSVs
  into `data/`; then `docker compose up -d` loads them into PostgreSQL 16. The
  unpacked `data/` and the joined archive are git-ignored, so don't `git add -f` them.
  Render clones the chunks with the rest of the repo, which adds about 107 MiB to each
  clone; the server never serves that folder.
