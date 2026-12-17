"""Curated learning prerequisites and original work exercises. Stable ids preserve progress.
External problems are linked, not scraped; manual ratings work for every provider.
"""
import json
import re
from pathlib import Path
from course_skill_map import EXTRA_SKILLS, enrich
ROOT = Path(__file__).resolve().parents[1]
S = []
def skill(id, title, area, level, requires, work, interview, exercise, url, local=None):
    S.append(dict(id=id, title=title, area=area, level=level, requires=requires.split(), work=work, interview=interview, exercise=exercise, minutes=25,
                  resources=[{'title': 'Official documentation', 'url': url}] + ([{'title': 'Your course / lab', 'url': local}] if local else [])))
py = 'https://docs.python.org/3/'
pg = 'https://www.postgresql.org/docs/16/'
spark = 'https://spark.apache.org/docs/latest/'
skill('python-core', 'Python collections, mutability and functions', 'Python', 1, '',
      'Transform records without accidentally sharing mutable state; choose dicts, sets, lists and tuples deliberately.',
      'Why is a mutable default argument dangerous? When is set membership useful?',
      'Write a pure function that deduplicates event dictionaries by id, preserves order and does not mutate its input. Test empty input and duplicate ids.', py+'tutorial/datastructures.html', '/')
skill('python-iterators', 'Iterators, generators and bounded-memory processing', 'Advanced Python', 2, 'python-core',
      'Process files larger than RAM and compose lazy ETL transformations.', 'Explain iterable versus iterator, exhaustion and when a generator saves memory.',
      'Implement a generator that reads JSONL in batches of 1,000 records. Measure peak memory on a large file and handle malformed lines explicitly.', py+'tutorial/classes.html#generators', '/')
skill('python-resources', 'Context managers and exception boundaries', 'Advanced Python', 2, 'python-core',
      'Close files and database resources reliably when a pipeline fails.', 'Explain __enter__/__exit__, finally, and which errors should be retried.',
      'Build a context manager for an atomic output file: write a temporary file and rename only on success. Prove that an exception leaves no partial final file.', py+'library/contextlib.html', '/')
skill('python-testing', 'Testing, types and reproducible transformations', 'Python', 2, 'python-core',
      'Catch schema drift and edge cases before deploying a transformation.', 'How do you test a pipeline without calling the real API?',
      'Add typed input/output records and unit tests for a parser, including missing fields, timezone boundaries, nulls and a fake paginated API.', py+'library/unittest.html', '/')
skill('python-concurrency', 'Async I/O, threads, processes and backpressure', 'Advanced Python', 3, 'python-iterators python-testing',
      'Ingest several APIs within rate limits without unbounded tasks or memory.', 'When do you use asyncio, a thread pool or a process pool? How do you bound concurrency?',
      'Build an API ingestion prototype with at most five requests in flight, timeouts, bounded retries and cancellation. Explain CPU versus I/O bottlenecks.', py+'library/asyncio.html')
skill('alg-hash', 'Hash maps, sets and frequency counting', 'Python', 1, 'python-core',
      'Deduplicate events, count dimensions and join small in-memory datasets.', 'Explain expected lookup complexity and the cost of collisions and memory.',
      'Implement a two-sum lookup and an event frequency counter. Explain time and memory complexity and test duplicate values.', py+'library/collections.html')
skill('alg-window', 'Sorting, two pointers and sliding windows', 'Python', 2, 'alg-hash',
      'Find bursts in logs, rolling counts and overlapping time ranges.', 'When does a sliding window work, and why do negative values break some sum-window algorithms?',
      'Find the maximum events in any five-minute interval from sorted timestamps. Specify boundary inclusion and test equal timestamps.', py+'library/bisect.html')
skill('alg-heaps', 'Heaps, top-K and merging ordered streams', 'Advanced Python', 2, 'alg-hash python-iterators',
      'Merge partitioned logs or keep top-K records without sorting everything.', 'Compare a heap to sorting and explain O(n log k) merging.',
      'Merge three sorted event iterators lazily, then maintain the top ten amounts using bounded memory. Test an empty stream and equal keys.', py+'library/heapq.html')
skill('alg-graphs', 'Graphs, dependency order and cycles', 'Python', 2, 'alg-hash',
      'Reason about DAG dependencies and detect impossible schedules.', 'Explain topological sort and how to detect a cycle.',
      'Given a task dependency map, return a valid execution order or a useful cycle error. Test disconnected components and a self-loop.', py+'library/graphlib.html')
skill('sql-basics', 'SQL grain, joins, aggregation and NULL', 'SQL', 1, '',
      'Build correct daily business metrics without multiplying rows in joins.', 'What is the result grain? How do LEFT JOIN filters and NULL change a result?',
      'Use interview_sql.customer_orders to report daily order count and distinct customers. Add a second order for a customer in a transaction, compare the metrics, then roll back.', pg+'tutorial-sql.html')
skill('sql-windows', 'Window functions, ties and time series', 'SQL', 2, 'sql-basics',
      'Compute top-N per group, latest records and running balances.', 'Compare ROW_NUMBER, RANK and DENSE_RANK; explain ROWS versus RANGE.',
      'Return each customer’s latest order and cumulative spend. Use a deterministic tie-breaker and test multiple orders on the same date.', pg+'tutorial-window.html')
skill('sql-plans', 'Indexes, EXPLAIN and query performance', 'SQL', 2, 'sql-basics',
      'Find expensive scans and joins using measured execution plans.', 'Why might PostgreSQL ignore an index? What do rows and loops reveal?',
      'In nb.transactions, capture EXPLAIN (ANALYZE, BUFFERS) for an account/date query, add an index, rerun and record the read and runtime differences.', pg+'using-explain.html')
skill('sql-transactions', 'Transactions, isolation and idempotent writes', 'SQL', 2, 'sql-basics',
      'Retry a pipeline safely and prevent partial or duplicate writes.', 'Explain isolation anomalies, UPSERT and the boundaries of exactly-once claims.',
      'Write a staging-to-target load with a unique event key and ON CONFLICT. Run it twice and simulate failure before commit; record row counts.', pg+'transaction-iso.html')
skill('sql-temporal', 'As-of joins, event time and financial reconciliation', 'SQL', 2, 'sql-windows',
      'Convert currencies with the correct historical rate and reconcile time-dependent balances.',
      'How do you join to the latest prior rate without duplicating rows? Which timestamp defines a business day?',
      'Join canonical NorthBank postings to the correct historical FX rate. Test weekends, duplicate rate loads and exact timestamp boundaries; compare row counts before and after the join.', pg+'queries-table-expressions.html')
skill('sql-recursion', 'Recursive SQL, hierarchies and cycle-safe graph traversal', 'SQL', 3, 'sql-windows alg-graphs',
      'Roll up corrupted hierarchies and trace account flows without infinite recursion.',
      'How do you separate a cycle member from a descendant of a cycle? When is a path maximal?',
      'Solve NorthBank T7 on a tiny graph containing a root, a cycle, a cycle descendant and an orphan. Demonstrate termination without an arbitrary depth cutoff.', pg+'queries-with.html')
skill('data-modeling', 'Data grain, star schemas and slowly changing dimensions', 'Data modeling', 2, 'sql-basics',
      'Make facts, dimensions and historical attributes answer consistent business questions.', 'Where do you place the grain, and when is SCD type 2 useful?',
      'Design a star schema for the banking workbook. State fact grain, natural/surrogate keys and how you retain a customer country change.', pg+'ddl-constraints.html')
skill('data-quality', 'Contracts, data tests and quarantine', 'Data quality', 2, 'sql-basics',
      'Stop invalid data from silently changing a dashboard.', 'Which checks block publication, and what happens to rejected rows?',
      'Validate uniqueness, required fields, timestamps and FX coverage in interview_bi. Quarantine failures and produce a compact quality report.', 'https://docs.getdbt.com/docs/build/data-tests')
skill('bi-basics', 'Power Query types, cleaning and sorted categories', 'BI / DAX', 1, '',
      'Clean spreadsheet inputs with reproducible steps and explicit data types.',
      'How do you handle missing values, invalid dates and category boundaries?',
      'Load the banking workbook, assign explicit types and build ordered age buckets. Identify the missing age-50 rule and document your assumption.', 'https://learn.microsoft.com/en-us/power-query/power-query-what-is-power-query')
skill('bi-dax', 'Power Query, filter context and DAX measures', 'BI / DAX', 2, 'data-modeling bi-basics',
      'Build comparable business metrics across dates, cohorts and selections.', 'Explain row versus filter context and dynamic versus fixed ranking.',
      'Complete the workbook’s requested date relationships and age-bucket rankings. State assumptions for age 50 and invalid loan dates.', 'https://learn.microsoft.com/en-us/power-bi/transform-model/desktop-quickstart-learn-dax-basics')
skill('spark-dataframes', 'PySpark DataFrames, expressions and nulls', 'PySpark', 2, 'python-core sql-basics',
      'Transform distributed datasets with expressions instead of row-by-row Python.', 'Why prefer built-in expressions to Python UDFs? What is lazy evaluation?',
      'Complete Day 12’s ETL exercises using explicit schemas and built-in functions. Test null values and inspect the physical plan.', spark+'sql-programming-guide.html', '/spark-lab/notebooks/zillacode_prep_day12.ipynb')
skill('spark-joins', 'Spark joins, shuffles, partitions and skew', 'PySpark', 2, 'spark-dataframes sql-windows',
      'Diagnose slow joins and hot partitions before increasing the cluster size.', 'When is a broadcast join appropriate? How do AQE and salting affect skew?',
      'Run the Days 14–15 join lab. Compare broadcast and shuffle plans, create a hot key and record partition-size and runtime differences.', spark+'sql-performance-tuning.html', '/spark-lab/notebooks/zillacode_prep_day14_15.ipynb')
skill('spark-performance', 'Spark plans, pruning, caching and file layout', 'PySpark', 3, 'spark-joins sql-plans',
      'Reduce bytes scanned, small files and avoidable recomputation.', 'How do you prove a cache or repartition improves a real workload?',
      'Use the optimization lab to compare scan metrics before and after pruning and file compaction. Record tradeoffs and remove a cache that adds overhead.', spark+'sql-performance-tuning.html', '/spark-lab/notebooks/zillacode_prep_day14_15.ipynb')
skill('orchestration', 'Airflow DAGs, retries, scheduling and backfills', 'Orchestration', 2, 'python-testing sql-transactions',
      'Make a daily pipeline restartable and safe to backfill.', 'Explain logical date, data interval, retries and why reading latest is unsafe.',
      'Design a three-task daily pipeline with a fixed data interval, idempotent output and quality gate. Describe a seven-day backfill with no duplicates.', 'https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html')
skill('dbt-models', 'dbt models, incremental loads and lineage', 'Orchestration', 2, 'data-modeling sql-transactions',
      'Turn warehouse SQL into dependency-aware, testable transformations.', 'How do incremental models handle late updates and schema changes?',
      'Sketch staging, intermediate and mart models for orders. Define unique keys, freshness and tests; simulate a corrected old order.', 'https://docs.getdbt.com/docs/build/incremental-models')
skill('streaming', 'Kafka partitions, offsets and delivery semantics', 'Streaming', 3, 'sql-transactions orchestration',
      'Build replayable ingestion with explicit duplicate and ordering behavior.', 'What ordering does Kafka guarantee? When can a committed offset lose data?',
      'Design a consumer that writes events idempotently to a database. Walk through crashes before and after the write and offset commit.', 'https://kafka.apache.org/documentation/#design')
skill('spark-streaming', 'Event time, watermarks and streaming state', 'Streaming', 3, 'spark-joins streaming',
      'Aggregate out-of-order events with bounded state and explicit lateness rules.', 'What do a watermark and checkpoint guarantee, and what can still be dropped?',
      'Specify a ten-minute event-time aggregation with five-minute lateness. Test out-of-order, duplicate and very late events; explain checkpoint recovery.', spark+'streaming/index.html')
skill('storage', 'Parquet, partitioning and object storage', 'Data modeling', 2, 'data-modeling',
      'Choose layouts that support pruning without millions of tiny objects.', 'Compare row and column formats; explain partition cardinality and schema evolution.',
      'Write the same dataset as CSV and Parquet partitioned by date. Compare bytes scanned for a one-day query and explain the small-files tradeoff.', 'https://parquet.apache.org/docs/')
skill('operations', 'Observability, freshness and incident response', 'Operations', 3, 'orchestration data-quality',
      'Detect stale or incomplete data and restore service with an auditable recovery.', 'How do you distinguish a successful task from a healthy data product?',
      'Define freshness and completeness SLOs, alert thresholds and a runbook for a pipeline that succeeds but produces zero records. Rehearse recovery.', 'https://sre.google/workbook/implementing-slos/')
skill('system-design', 'Data platform design, cost and tradeoffs', 'System design', 3, 'storage streaming operations',
      'Choose batch versus streaming using business latency, cost and failure requirements.', 'Design a payment analytics platform: sizing, partitioning, replay, quality and privacy.',
      'Write a design for 100 million events/day with hourly analytics and a five-minute fraud feed. Estimate throughput/storage, compare two designs and document failure recovery.', 'https://cloud.google.com/architecture/framework')
skill('security', 'Least privilege, secrets and sensitive data', 'Operations', 3, 'sql-transactions',
      'Limit access to customer data and keep credentials out of pipelines and logs.', 'How do you rotate secrets and make deletion propagate to downstream copies?',
      'Specify reader/writer roles for a pipeline, audit access, mask a sensitive column and document a customer deletion flow across raw data and marts.', pg+'user-manag.html')
skill('shell-git', 'Shell pipelines, Git and reproducible environments', 'Operations', 1, '',
      'Inspect files, review changes and run the same environment on another machine.', 'How do exit codes, pipes and environment variables affect a failed batch job?',
      'Create a shell check that validates a CSV header and fails on a missing input. Document a clean Compose startup and a database backup restore.', 'https://www.gnu.org/software/bash/manual/bash.html', '/')

for id,title,area,level,requires,work,interview,exercise,doc in EXTRA_SKILLS:
    skill(id,title,area,level,requires,work,interview,exercise,py+doc)
lessons_path=ROOT/'data/course-lessons.json'
lessons=json.loads(lessons_path.read_text())['lessons'] if lessons_path.exists() else []
enrich(S,lessons)

P = []
def problem(id, title, platform, track, difficulty, skills, url, minutes=20, body=''):
    P.append(dict(id=id, title=title, platform=platform, track=track, topic=skills.split()[0], difficulty=difficulty, skills=skills.split(), url=url, minutes=minutes, body=body))
for slug, title, diff, skills in [
 ('sql-histogram-tweets','Histogram of Tweets','Easy','sql-basics'),
 ('laptop-mobile-viewership','Laptop vs. Mobile Viewership','Easy','sql-basics'),
 ('sql-top-three-salaries','Top Three Salaries','Medium','sql-windows'),
 ('rolling-average-tweets',"Tweets’ Rolling Averages",'Medium','sql-windows')]:
    problem('datalemur:'+slug,title,'DataLemur','sql',diff,skills,'https://datalemur.com/questions/'+slug)
for slug, title, track, diff, skills in [
 ('the-pads','The PADS','sql','Medium','sql-basics'),
 ('the-report','The Report','sql','Medium','sql-basics'),
 ('weather-observation-station-20','Weather Observation Station 20','sql','Medium','sql-windows'),
 ('collections-counter','collections.Counter()','py','Easy','alg-hash'),
 ('itertools-product','itertools.product()','py','Easy','python-iterators')]:
    problem('hackerrank:'+slug,title,'HackerRank',track,diff,skills,'https://www.hackerrank.com/challenges/'+slug+'/problem')

# StrataScratch and DataDriven problems: titles, links, difficulty, minutes and the sites' own
# topic/concept tags come from data/external-problems.json (scripts/fetch_external_problems.py).
# The skill each problem trains is read from those tags by the rules below.
SQL_WINDOW = {'sqlPartitionBy','sqlLagLead','sqlRowNumber','sqlWindowDedup','sqlMultipleWindows','sqlAggregateOver','sqlRankDenseRank','sqlWindowFrame'}
PY_RULES = [({'pyRegex'},'python-core'), ({'pySlidingWindow','pyTwoPointer','pyStackQueue'},'alg-window'), ({'pyItertools'},'python-iterators'),
            ({'pyFrequencyCount','pyCollections','pyDictMethods','pyDictNested','pySetOperations'},'alg-hash'), ({'pyListSort'},'alg-window')]
SPARK_SKEW = {'paDataSkew','paSaltingStrategy','paBroadcastJoin','paAdaptiveQueryExec'}
STREAM = {'paStreamProcessing','paEventPlatforms'}
# Where the tags alone point to the wrong skill (editorial, from the problem statement):
OVERRIDE = {'datadriven:where_the_buck_stops': 'alg-graphs',      # builds a reporting hierarchy (a tree)
            'datadriven:deduplicate_the_stream': 'spark-streaming'}  # Kafka stream deduplication
MINUTES = {'Easy': 10, 'Medium': 20, 'Hard': 35}
# pgexercises.com gives no difficulty, so this is our estimate per category (editorial).
PG_DIFFICULTY = {'basic': 'Easy', 'joins': 'Medium', 'updates': 'Easy', 'aggregates': 'Medium',
                 'date': 'Medium', 'string': 'Easy', 'recursive': 'Hard'}
def words(tag):  # sqlLagLead -> Lag Lead
    return re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', re.sub(r'^(sql|py|dm|pa)', '', tag))
def external_skills(p):
    if p['id'] in OVERRIDE: return [OVERRIDE[p['id']]]
    if p['platform'] == 'StrataScratch': return ['sql-windows' if 'Window Functions' in p['topics'] else 'sql-basics']
    if p['platform'] == 'PostgreSQL Exercises':
        if 'recursive CTE' in p['concepts']: return ['sql-recursion']
        return ['sql-windows' if 'window function' in p['concepts'] else 'sql-basics']
    c, domain = set(p['concepts']), p['domain']
    if domain == 'sql': return ['sql-windows' if c & SQL_WINDOW else 'sql-basics']
    if domain == 'python': return [next((skill for tags, skill in PY_RULES if c & tags), 'python-core')]
    if domain == 'data_modeling': return ['data-modeling']
    if domain == 'spark': return ['spark-joins' if c & SPARK_SKEW else 'spark-performance']
    if domain == 'pipeline_architecture': return ['system-design', 'streaming' if c & STREAM else 'orchestration']
    raise SystemExit(f'no skill rule for {p["id"]} ({domain})')
external_path = ROOT/'data/external-problems.json'
external = json.loads(external_path.read_text())['problems'] if external_path.exists() else []
pg_total = sum(p['platform'] == 'PostgreSQL Exercises' for p in external)
for p in external:
    skills = external_skills(p)
    if p['platform'] == 'StrataScratch':
        track, minutes = 'sql', MINUTES[p['difficulty']]
        note = f"Free StrataScratch question. Solve it online in PostgreSQL, pandas or PySpark (running code needs a free StrataScratch account). Tags: {', '.join(p['topics'])}."
    elif p['platform'] == 'PostgreSQL Exercises':
        difficulty = PG_DIFFICULTY[p['category']]
        problem(p['id'], p['title'], p['platform'], 'sql', difficulty, ' '.join(skills), p['url'], MINUTES[difficulty])
        # sortKey keeps the site's own order (basic → recursive) among problems the plan ranks equally.
        P[-1].update(companies=[], sortKey=f"pgexercises:{p['position']:03d}",
                     note=f"PostgreSQL Exercises, “{p['list']}” (exercise {p['position']} of the site's {pg_total}). Solve it in the site's own editor on its country-club database; no account needed. The difficulty is our estimate for the category.")
        continue
    else:
        track = {'sql': 'sql', 'python': 'py', 'spark': 'spark'}.get(p['domain'], 'work')
        minutes = p.get('minutes') or (30 if track == 'work' else MINUTES[p['difficulty']])
        note = f"From DataDriven’s list “{p['list']}”. Solve it in their online editor. Tests: {', '.join(words(c) for c in p['concepts']) or 'see the problem'}."
    problem(p['id'], p['title'], p['platform'], track, p['difficulty'], ' '.join(skills), p['url'], minutes)
    P[-1].update(companies=p.get('companies', []), note=note)
for s in S:
    if s['level'] >= 2:
        problem('lab:'+s['id'],s['title']+' — work exercise','Work lab','spark' if s['area']=='PySpark' else 'work','Hard' if s['level']==3 else 'Medium',s['id'], '#skill-'+s['id'],30,s['exercise'])
# Topic-level prerequisites for the existing LeetCode plan, including algorithm fundamentals.
M = {k: ['sql-basics'] for k in ['sql-select','sql-joins','sql-self-joins','sql-group','sql-ratios','sql-case','sql-subqueries','sql-text-dates']}
M.update({k:['sql-windows'] for k in ['sql-rank','sql-first-last','sql-running','sql-islands','sql-recursive','sql-multistep']})
M['sql-recursive'] = ['sql-recursion']
M.update({'pd-pandas':['python-core','sql-basics'],'sh-shell':['shell-git'],'py-hash':['alg-hash'],'py-topk':['alg-hash'],'py-strings':['python-core'],'py-arrays':['alg-window'],'py-windows':['alg-window'],'py-intervals':['alg-window'],'py-stacks':['python-iterators'],'py-heaps':['alg-heaps'],'py-design':['alg-hash','python-resources'],'py-graphs':['alg-graphs'],'py-classics':['python-core']})
(ROOT/'data/preparation-catalog.json').write_text(json.dumps({'version':2,'lessons':lessons,'skills':S,'problems':P,'topicSkills':M,'levels':{'1':'Junior foundations','2':'Middle: independent delivery','3':'Strong Middle: design and ownership'}},ensure_ascii=False,indent=2)+'\n')
print(f'{len(S)} skills, {len(P)} external problems / work labs')
