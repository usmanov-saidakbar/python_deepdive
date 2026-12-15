// Deadline projects: graded work with a due date that comes before the regular
// roadmap. While a project has unfinished tasks and its deadline hasn't passed,
// each study day is that project's tasks (CareerPlan.dayPlan), and the regular
// topic + four problems pause. Finishing early brings the roadmap back sooner.
//
// Task text follows the assignment's own README.md, TASKS.md and DATASET.md
// (Datacademy internship). The starter kit is downloadable from the site, and each
// task's full description is loaded from `kit.details`: both are built by
// scripts/build_shipfast_kit.py.  `rules` is a short version for the AI prompts.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DeadlinePlan=factory();})(globalThis,function(){
  const PROJECTS=[{
    id:'shipfast-week2',
    title:'ShipFast Week 2: Python for Data Engineering',
    short:'ShipFast Week 2',
    source:'Datacademy internship',
    kit:{zip:'/downloads/shipfast-week2.zip',details:'/projects/shipfast-week2.json',folder:'ShipFast_Week2'},
    start:'2026-12-15',          // day 1; task.day n is planned for start + n - 1
    due:'2026-12-20',            // last day the project is shown
    dueText:'Sunday 20 December 2026, 23:59 (Tashkent time)',
    submit:'ZIP the project folder (the one with `shipfast/`, without `data/`, `.venv/` or `out/`) and upload it to Datacademy.uz. Push the same code to a public GitHub repository with at least 5 meaningful commits and put the link at the top of README.md.',
    grading:'Hidden tests run your functions on a different dataset with the same rules: write to the rules in DATASET.md, not to the data. A function that raises NotImplementedError scores 0; partial work earns partial points. You must be able to explain every line at the defense.',
    tasks:[
      {id:'setup',day:1,code:'Setup',title:'Python 3.11+, project, Git and the partner API',points:0,minutes:60,module:'',
        what:'Download and unzip the starter kit, get a working environment, start the partner API, and start the Git history the mentor will review.',
        rules:[
          '- ShipFast needs **Python 3.11 or newer** (`python3 --version`). The Python built into macOS is older: install 3.12 from python.org first.',
          '- Download the starter kit (ZIP) from this page and unzip it. In the ShipFast_Week2 folder: `python3.12 -m venv .venv`, `source .venv/bin/activate`, `pip install -r requirements.txt`, then `pytest -q` (the public examples fail until T1–T3 are written).',
          '- Second terminal: `python mock_api/server.py` (http://localhost:8000, API key `dev-key`), then try `curl -H "X-API-Key: dev-key" "http://localhost:8000/rates?date=2026-11-03"`.',
          '- `git init`, first commit, create a **public** GitHub repository and push. Commit as you go: the mentor reviews the history (5+ meaningful commits).',
          '- Read **DATASET.md** fully: the grader follows it exactly. Don\'t rename modules, functions or arguments in `shipfast/`.',
        ].join('\n'),
        learn:['virtual environments and pip','running tests with pytest','starting a Git repository, committing and pushing to GitHub'],
        docs:[{title:'Python downloads for macOS',url:'https://www.python.org/downloads/macos/'},{title:'venv',url:'https://docs.python.org/3/library/venv.html'},{title:'pytest: get started',url:'https://docs.pytest.org/en/stable/getting-started.html'},{title:'Git basics: getting a repository',url:'https://git-scm.com/book/en/v2/Git-Basics-Getting-a-Git-Repository'}],
        check:'pytest -q'},
      {id:'t1',day:1,code:'T1',title:'parse_amount',points:8,minutes:75,module:'shipfast/parsing.py',
        what:'Turn a money string (or int / Decimal) into a Decimal with exactly 2 decimals; None when empty; ValueError when invalid. Never guess.',
        rules:[
          '- **Empty:** `None`, `""`, whitespace, `-`, `n/a`, `na`, `null`, `none` (case-insensitive) → `None`.',
          '- **Removed before parsing:** whitespace (also U+00A0, U+202F, U+2009), `$`, and the tokens `so\'m`, `som`, `UZS`, `USD`, `KZT` (case-insensitive).',
          '- **Sign:** a leading `-` makes the amount negative.',
          '- **Both `.` and `,`:** the one that comes last is the decimal separator, the other the thousands separator.',
          '- **One kind, once, followed by 1–2 digits:** decimal (`12,50`, `12,5`). **Followed by exactly 3 digits, or more than once:** thousands (`125,000`, `1.250.000`).',
          '- **Thousands grouping:** the first group has 1–3 digits, every later group exactly 3.',
          '- **Result:** a `Decimal` with exactly 2 decimal places; anything else (including more than 2 decimals) → `ValueError`. `int` and `Decimal` inputs are accepted.',
        ].join('\n'),
        learn:['decimal.Decimal and quantize (why not float for money)','regular expressions for validating number formats','raising ValueError with a clear message'],
        docs:[{title:'decimal: Decimal.quantize',url:'https://docs.python.org/3/library/decimal.html#decimal.Decimal.quantize'},{title:'re: regular expressions',url:'https://docs.python.org/3/library/re.html'},{title:'str methods',url:'https://docs.python.org/3/library/stdtypes.html#string-methods'}],
        check:'pytest -q -k amount'},
      {id:'t2',day:1,code:'T2',title:'parse_datetime and parse_date',points:10,minutes:90,module:'shipfast/parsing.py',
        what:'Any supported timestamp → a naive datetime in Tashkent time (UTC+5, no daylight saving); three date formats → date.',
        rules:[
          '| Input | Meaning |','|---|---|',
          '| empty / `None` | `None` |',
          '| `YYYY-MM-DD HH:MM[:SS]` or with `T` | Tashkent local time |',
          '| `DD.MM.YYYY HH:MM[:SS]` | Tashkent local time |',
          '| `MM/DD/YYYY HH:MM[:SS]` | Tashkent local time (US export) |',
          '| ending in `Z`, or with an offset like `+03:00` | convert to Tashkent time |',
          '| 9–11 digits | Unix epoch seconds (UTC): convert to Tashkent time |',
          '| anything else, including impossible dates like `31.11.2026` | `ValueError` |',
          '',
          '- Surrounding spaces are ignored. A date without a time is not a valid datetime. The result has **no tzinfo**.',
          '- `parse_date`: `YYYY-MM-DD`, `DD.MM.YYYY` or `MM/DD/YYYY`; empty → `None`; anything else → `ValueError`.',
        ].join('\n'),
        learn:['datetime.strptime format codes','aware vs naive datetimes, timezone offsets and astimezone','Unix epoch seconds with datetime.fromtimestamp'],
        docs:[{title:'datetime: strptime format codes',url:'https://docs.python.org/3/library/datetime.html#strftime-and-strptime-behavior'},{title:'datetime.astimezone',url:'https://docs.python.org/3/library/datetime.html#datetime.datetime.astimezone'},{title:'datetime.fromtimestamp',url:'https://docs.python.org/3/library/datetime.html#datetime.datetime.fromtimestamp'}],
        check:'pytest -q -k datetime'},
      {id:'t3',day:1,code:'T3',title:'normalize_phone and parse_weight',points:4,minutes:45,module:'shipfast/parsing.py',
        what:'Phones → +998XXXXXXXXX or None; weights → kilograms rounded to 3 decimals.',
        rules:[
          '- **Phone:** keep digits only. 12 digits starting with `998` → `+` + digits; 9 digits → `+998` + digits; 10 digits starting with `8` → `+998` + the last 9 digits; anything else → `None` (an invalid phone never rejects a row).',
          '- **Weight:** a number with `.` or `,` as the decimal separator, optionally followed by `kg` or `g` (case-insensitive, optional space). No unit means kg. Return kilograms rounded to 3 decimals. Empty → `None`; anything else → `ValueError`.',
        ].join('\n'),
        learn:['regex groups for "number + optional unit"','round() and floating point','str.isdigit and filtering characters'],
        docs:[{title:'re: regular expressions',url:'https://docs.python.org/3/library/re.html'},{title:'round()',url:'https://docs.python.org/3/library/functions.html#round'}],
        check:'pytest -q -k "phone or weight"'},
      {id:'t4',day:2,code:'T4',title:'clean_shipments',points:16,minutes:240,module:'shipfast/cleaning.py',
        what:'The biggest task: keep the latest version of each shipment, validate it, and return clean rows and rejects with a reason.',
        rules:[
          '1. **Missing id:** empty `shipment_id` after trimming → reject `MISSING_ID`.',
          '2. **Latest version:** per trimmed `shipment_id`, keep the row with the greatest `updated_at`; on a tie the **later row in the file** wins. Older versions are dropped silently (not rejects).',
          '3. **Validate the kept row**, first reason wins: `BAD_DATE` (created_at empty/unparseable, or promised_date unparseable; empty is fine) → `BAD_WEIGHT` (empty, unparseable or ≤ 0) → `BAD_COST` (empty, unparseable or ≤ 0) → `UNKNOWN_CARRIER` → `UNKNOWN_CITY` (origin or destination) → `BAD_STATUS`.',
          '- If the latest version is invalid, the shipment is rejected even if an older version was valid.',
          '- **Statuses:** trim, lower-case, `-` and spaces → `_`, `canceled` → `cancelled`. Valid: `created`, `in_transit`, `delivered`, `cancelled`, `lost`.',
          '- **Carriers:** valid if in carriers.json after trim + upper-case (inactive carriers are still valid). **Cities:** trim + `casefold()`, match the canonical name or any alias, return the canonical name.',
          '- **clean**, sorted by shipment_id: `shipment_id, customer_phone, carrier_code, origin_city, dest_city, created_at, promised_date, weight_kg, cost, currency, status, updated_at`.',
          '- **rejects**, sorted by `row` (n-th data row, from 1): `row, shipment_id, reason` (`""` id for MISSING_ID).',
        ].join('\n'),
        learn:['pandas string columns and .str methods','stable sorting and drop_duplicates(keep="last")','applying a parser per row and collecting the first failing rule'],
        docs:[{title:'pandas: working with text',url:'https://pandas.pydata.org/docs/user_guide/text.html'},{title:'DataFrame.sort_values (kind="stable")',url:'https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.sort_values.html'},{title:'DataFrame.drop_duplicates',url:'https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.drop_duplicates.html'},{title:'Series.map',url:'https://pandas.pydata.org/docs/reference/api/pandas.Series.map.html'}],
        check:'write your own tests in tests/ for every rule, then pytest -q'},
      {id:'t5',day:3,code:'T5',title:'read_events',points:10,minutes:120,module:'shipfast/events.py',
        what:'Read every *.jsonl file, skip broken lines, drop duplicate events, and convert timestamps to naive Tashkent time.',
        rules:[
          '- Read every `*.jsonl` in the folder (ignore other files), in **file-name order**, lines top to bottom.',
          '- **Skip** blank lines without counting them. **Bad lines:** not valid JSON; JSON that isn\'t an object; missing or empty `event_id`, `shipment_id`, `type` or `ts`; a `ts` that can\'t be parsed.',
          '- `ts` has `Z`, `+05:00` or `+03:00`: convert to naive Tashkent time.',
          '- An `event_id` is unique: keep the **first** occurrence (also across files).',
          '- **events:** columns `event_id, shipment_id, type, ts`, sorted by `ts`, then `event_id`.',
          '- **stats:** exactly `files`, `lines` (non-blank), `bad_lines`, `duplicates`, `events`.',
        ].join('\n'),
        learn:['pathlib.Path.glob and sorting file names','json.loads and json.JSONDecodeError','counting while streaming lines'],
        docs:[{title:'pathlib',url:'https://docs.python.org/3/library/pathlib.html'},{title:'json and JSONDecodeError',url:'https://docs.python.org/3/library/json.html#json.JSONDecodeError'}],
        check:'run it on data/events and compare stats with summary.json in TASKS.md (T10)'},
      {id:'t6',day:3,code:'T6',title:'delivery_metrics',points:10,minutes:120,module:'shipfast/events.py',
        what:'For every clean shipment: when it was delivered, the transit time in hours, and whether it was on time.',
        rules:[
          '- One row for **every** shipment in `clean`, sorted by `shipment_id`.',
          '- **delivered_at:** the earliest `delivered` event whose `ts` is **not before** `created_at` (earlier events come from broken device clocks). If the status is `cancelled`, `None` whatever the events say. The events, not the status, decide delivery.',
          '- **transit_hours:** hours from `created_at` to `delivered_at`, rounded to 2 decimals, or `None`.',
          '- **on_time:** `True` if the date of `delivered_at` ≤ `promised_date`, otherwise `False`; `None` if either is missing.',
        ].join('\n'),
        learn:['DataFrame.merge (left join) and filtering after a join','groupby + min','timedelta to hours'],
        docs:[{title:'DataFrame.merge',url:'https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.merge.html'},{title:'pandas groupby',url:'https://pandas.pydata.org/docs/user_guide/groupby.html'}],
        check:'test a cancelled shipment, an event before created_at and a missing promised_date'},
      {id:'t7',day:4,code:'T7',title:'ApiClient',points:14,minutes:180,module:'shipfast/api.py',
        what:'A requests-based client with timeouts, retries with backoff and Retry-After, a 404 fallback for rates, a cache and pagination.',
        rules:[
          '- Keep the constructor: `ApiClient(base_url, api_key, timeout=2.0, max_retries=4, backoff=0.5, sleep=time.sleep)`.',
          '- **get_json(path, params=None):** `GET base_url + path` with header `X-API-Key` and the timeout. 200 → parsed JSON.',
          '- **Retry** on 429, 500, 502, 503, 504, a timeout and a connection error. Before retry k (k = 0, 1, 2, …) wait `backoff * 2**k`; if the response has `Retry-After` (seconds), wait that instead. **Always wait with `self.sleep(seconds)`.**',
          '- After `max_retries` retries (`max_retries + 1` requests) raise `ApiError`. Any other status (401, 404, …) → `ApiError(status)` at once. `ApiError.status` is the last status, or `None` after a timeout / connection error.',
          '- **get_rates(day):** the `rates` dict; on 404 try the previous day, at most 7 days back, then `ApiError`. The same day twice never sends a second request.',
          '- **get_rate(day, currency):** float; `USD` is `1.0` with no request. **get_all_customers():** follow `next_page` until `null`.',
        ].join('\n'),
        learn:['requests timeouts and exceptions (Timeout, ConnectionError)','exponential backoff and the Retry-After header','caching results and following pagination'],
        docs:[{title:'requests: timeouts',url:'https://requests.readthedocs.io/en/latest/user/quickstart/#timeouts'},{title:'requests: errors and exceptions',url:'https://requests.readthedocs.io/en/latest/user/quickstart/#errors-and-exceptions'},{title:'HTTP Retry-After (RFC 9110)',url:'https://www.rfc-editor.org/rfc/rfc9110.html#field.retry-after'},{title:'functools (cache)',url:'https://docs.python.org/3/library/functools.html'}],
        check:'test it with a fake sleep and a fake server (or the mock API) for each status'},
      {id:'t8',day:4,code:'T8',title:'carrier_report',points:10,minutes:90,module:'shipfast/report.py',
        what:'One row per carrier in carriers.json (also carriers without shipments), with delivery and revenue figures in USD.',
        rules:[
          '- One row for **every carrier in carriers.json**, sorted by `carrier_code`. **Cancelled shipments are excluded from every column.**',
          '- `carrier_code`, `carrier_name` from carriers.json; `shipments`; `delivered` (with a `delivered_at`).',
          '- `on_time_rate`: on-time ÷ shipments whose `on_time` is not `None`, 4 decimals, `None` if none.',
          '- `avg_transit_hours`: mean `transit_hours` of delivered shipments, 2 decimals, `None` if none.',
          '- `revenue_usd`: sum of `cost ÷ get_rate(created_at.date(), currency)`, 2 decimals, `0.0` if none. `get_rate` is a function you are given.',
        ].join('\n'),
        learn:['groupby with several aggregations','reindex to keep carriers with no rows','dividing Decimal costs by float rates and rounding'],
        docs:[{title:'pandas groupby: aggregation',url:'https://pandas.pydata.org/docs/user_guide/groupby.html'},{title:'DataFrame.reindex',url:'https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.reindex.html'}],
        check:'a carrier with no shipments must still appear'},
      {id:'t9',day:5,code:'T9',title:'load_shipments',points:10,minutes:100,module:'shipfast/load.py',
        what:'Load clean shipments into PostgreSQL so that running the load twice never creates duplicates.',
        rules:[
          '- Run the `DDL` given in `load.py` (creates the schema and table if needed).',
          '- **Upsert** by `shipment_id`: a new id is inserted; an existing id is updated **only if the incoming `updated_at` is newer**.',
          '- Running twice with the same data changes nothing. Tip: `INSERT … ON CONFLICT (shipment_id) DO UPDATE … WHERE …`.',
          '- PostgreSQL: your week 1 install, or `docker compose up -d` (DSN `postgresql://shipfast:shipfast@localhost:5433/shipfast`).',
        ].join('\n'),
        learn:['INSERT … ON CONFLICT DO UPDATE with a WHERE condition','psycopg connections, transactions and executemany','query parameters instead of string formatting'],
        docs:[{title:'PostgreSQL: INSERT … ON CONFLICT',url:'https://www.postgresql.org/docs/16/sql-insert.html#SQL-ON-CONFLICT'},{title:'psycopg 3: basic usage',url:'https://www.psycopg.org/psycopg3/docs/basic/usage.html'},{title:'psycopg 3: passing parameters',url:'https://www.psycopg.org/psycopg3/docs/basic/params.html'}],
        check:'load twice, then SELECT count(*): no duplicates'},
      {id:'t10',day:5,code:'T10',title:'the pipeline: python -m shipfast.main',points:8,minutes:90,module:'shipfast/main.py',
        what:'Wire T4–T9 into one command that writes the five output files and exits with code 0.',
        rules:[
          '- `python -m shipfast.main --data DATA_DIR --out OUT_DIR --api-url URL --api-key KEY [--dsn DSN]`.',
          '- Clean (T4) → events (T5) and metrics (T6) → carrier report with API rates (T7, T8) → all customers (T7) → load if `--dsn` (T9).',
          '- Writes `clean_shipments.csv`, `rejects.csv`, `delivery_metrics.csv`, `carrier_report.csv`, `summary.json` (formats in TASKS.md: datetimes `YYYY-MM-DD HH:MM:SS`, `on_time` as `true`/`false`, empty for `None`).',
          '- **Check yourself:** on the public data `summary.json` shows exactly `rows_read 35680, clean 28068, rejected 1970, customers 2500`.',
        ].join('\n'),
        learn:['argparse for a command-line program','DataFrame.to_csv formatting','writing JSON and exit codes'],
        docs:[{title:'argparse',url:'https://docs.python.org/3/library/argparse.html'},{title:'DataFrame.to_csv',url:'https://pandas.pydata.org/docs/reference/api/pandas.DataFrame.to_csv.html'},{title:'json',url:'https://docs.python.org/3/library/json.html'}],
        check:'python -m shipfast.main --data data --out out --api-url http://localhost:8000 --api-key dev-key'},
      {id:'submit',day:5,code:'Submit',title:'Your tests, README, history and submission',points:0,minutes:60,module:'',
        what:'Make it reviewable and hand it in before the deadline.',
        rules:[
          '- Add your own tests for every rule (pytest parametrize keeps them short) and run `pytest -q`.',
          '- `summary.json` matches the numbers in TASKS.md exactly.',
          '- README.md starts with your public GitHub link; the history has 5+ meaningful commits.',
          '- ZIP the project folder without `data/`, `.venv/` and `out/`, and upload it to Datacademy.uz.',
        ].join('\n'),
        learn:['parametrized tests','a README a reviewer can follow'],
        docs:[{title:'pytest: parametrize',url:'https://docs.pytest.org/en/stable/how-to/parametrize.html'},{title:'GitHub: hello world',url:'https://docs.github.com/en/get-started/start-your-journey/hello-world'}],
        check:'pytest -q, then the T10 command'},
    ],
  }];

  const DAY=86400000;
  const dayNumber=iso=>Math.round(Date.parse(iso+'T00:00:00Z')/DAY);
  const addDays=(iso,n)=>new Date((dayNumber(iso)+n)*DAY).toISOString().slice(0,10);
  function key(project,task){return `deadline:${project.id}:${task.id}`;}
  function plannedDate(project,task){return addDays(project.start,task.day-1);}
  function done(progress,project,task){return Boolean(progress?.checked?.[key(project,task)]);}
  // The project that owns a date: started, not past its deadline, with work left.
  function active(progress,date,projects=PROJECTS){
    return projects.find(p=>date>=p.start&&date<=p.due&&p.tasks.some(t=>!done(progress,p,t)))||null;
  }
  // A day's project tasks: everything planned up to that date and not yet done.
  // Ahead of schedule (nothing left for the date), the next planned day moves up.
  function tasksFor(progress,date,projects=PROJECTS){
    const project=active(progress,date,projects);if(!project)return null;
    const open=project.tasks.filter(t=>!done(progress,project,t));
    let tasks=open.filter(t=>plannedDate(project,t)<=date);
    if(!tasks.length){const next=Math.min(...open.map(t=>t.day));tasks=open.filter(t=>t.day===next);}
    return {project,tasks};
  }
  function points(progress,project){return project.tasks.filter(t=>done(progress,project,t)).reduce((n,t)=>n+t.points,0);}
  return {PROJECTS,key,plannedDate,done,active,tasksFor,points,addDays};
});
