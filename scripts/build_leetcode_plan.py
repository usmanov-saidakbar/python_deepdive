"""Builds data/leetcode-plan.json: LeetCode practice for data engineering interviews.

Run from the repo root:  python3 scripts/build_leetcode_plan.py
It asks LeetCode's public GraphQL API for every problem's number, title and difficulty
(nothing is typed by hand) and stops if a slug is wrong or a problem is premium-only.

Why these problems (researched 2026-11-30):
- Data engineering screens are SQL plus Python. Meta's screen, for example, is about an hour in
  CoderPad with SQL (PostgreSQL) and Python questions; the Python half uses lists, dicts, sets,
  strings, sorting and file handling, not heavy algorithms.
- SQL patterns asked again and again: joins and anti-joins, GROUP BY/HAVING, conditional
  aggregation and pivots, top-N per group, latest record per key (dedup), running totals and
  moving averages, LAG/LEAD, gaps and islands, recursive CTEs for hierarchies. Window functions
  are called the most differentiating topic.
- So: all of LeetCode's SQL 50 plus the free Database problems that train those patterns, the
  same problems again in pandas, the four Shell problems, and Python problems on dicts, counting,
  parsing, sorting, prefix sums and windows, intervals, queues, heaps, small designs and DAGs.
  Dynamic programming, trees and backtracking are mostly left out: DE rounds rarely ask them.

Since 2026-12-26 the daily plan uses LeetCode for Python only: the page takes the Python and pandas
problems (PrepEngine.leetcodePool in public/prep-engine.js), and SQL comes from the other sites. The SQL
and Shell problems stay in this file so that solves saved for them keep their title and topic.

Each study day takes about 25 minutes of SQL/pandas/shell and 35 minutes of Python from the two
queues below, in order. Day 7 of every week has no new problems: catch-up plus a timed mock.
Re-solving (spaced repetition) is worked out on the page from when you solved each problem.
"""
import json
import os
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "leetcode-plan.json")

TRACKS = {"sql": "SQL", "pd": "Pandas", "sh": "Shell", "py": "Python"}

# Minutes a first solve usually takes, by track and difficulty (used only to fill the days).
MINUTES = {
    "sql": {"Easy": 8, "Medium": 18, "Hard": 35},
    "pd": {"Easy": 15, "Medium": 20, "Hard": 35},
    "sh": {"Easy": 15, "Medium": 20, "Hard": 30},
    "py": {"Easy": 15, "Medium": 30, "Hard": 45},
}
BUDGET = {"data": 25, "code": 35}  # minutes of new problems per study day in each queue

# (key, track, title, what the group teaches, problem slugs in solving order)
DATA_TOPICS = [
    ("sql-select", "sql", "Select and filter",
     "`WHERE col <> 2` also drops rows where col is NULL (NULL compared to anything is unknown), so add `OR col IS NULL`.",
     ["recyclable-and-low-fat-products", "find-customer-referee", "big-countries", "article-views-i",
      "invalid-tweets", "not-boring-movies"]),
    ("sql-joins", "sql", "Joins and anti-joins",
     "LEFT JOIN keeps every left row and fills NULLs where nothing matched; `LEFT JOIN … WHERE right.id IS NULL` "
     "(or `NOT EXISTS`) finds rows with no match, the anti-join.",
     ["combine-two-tables", "replace-employee-id-with-the-unique-identifier", "product-sales-analysis-i",
      "customer-who-visited-but-did-not-make-any-transactions", "customers-who-never-order", "employee-bonus",
      "sales-person", "students-and-examinations", "employees-with-missing-information"]),
    ("sql-self-joins", "sql", "Self-joins",
     "Join a table to itself under two aliases to compare rows: an employee with their manager, a day with the day "
     "before, a start event with its end event.",
     ["employees-earning-more-than-their-managers", "rising-temperature", "average-time-of-process-per-machine",
      "managers-with-at-least-5-direct-reports", "the-number-of-employees-which-report-to-each-employee",
      "employees-whose-manager-left-the-company"]),
    ("sql-group", "sql", "GROUP BY and HAVING",
     "WHERE filters rows before grouping, HAVING filters groups after it; every selected column must be grouped or "
     "aggregated.",
     ["duplicate-emails", "number-of-unique-subjects-taught-by-each-teacher", "classes-with-at-least-5-students",
      "find-followers-count", "biggest-single-number", "customer-placing-the-largest-number-of-orders",
      "actors-and-directors-who-cooperated-at-least-three-times", "game-play-analysis-i",
      "the-latest-login-in-2020", "find-total-time-spent-by-each-employee", "sales-analysis-iii",
      "top-travellers"]),
    ("sql-ratios", "sql", "Averages, percentages and ratios",
     "`AVG(CASE WHEN cond THEN 1.0 ELSE 0 END)` gives a share in one pass; watch integer division, round with "
     "`ROUND(x, 2)`, and keep groups with no rows by LEFT JOIN plus `COALESCE(x, 0)`.",
     ["average-selling-price", "project-employees-i", "percentage-of-users-attended-a-contest",
      "queries-quality-and-percentage", "confirmation-rate", "user-activity-for-the-past-30-days-i"]),
    ("sql-case", "sql", "CASE, conditional aggregation and pivots",
     "`SUM(CASE WHEN month = 'Jan' THEN revenue END)` turns rows into columns (pivot); one SELECT per column glued "
     "with `UNION ALL` turns columns back into rows (unpivot).",
     ["triangle-judgement", "calculate-special-bonus", "swap-sex-of-employees", "tree-node",
      "reformat-department-table", "rearrange-products-table", "count-salary-categories", "monthly-transactions-i",
      "capital-gainloss", "odd-and-even-transactions", "analyze-subscription-conversion"]),
    ("sql-subqueries", "sql", "Subqueries and CTEs",
     "Build the answer in steps with `WITH step AS (…)`; `IN`/`EXISTS` filter by another query, a scalar subquery "
     "returns one value (NULL when there is none), and `NOT IN` returns nothing if its list holds a NULL.",
     ["second-highest-salary", "nth-highest-salary", "customers-who-bought-all-products", "investments-in-2016",
      "friend-requests-ii-who-has-the-most-friends", "movie-rating", "primary-department-for-each-employee",
      "market-analysis-i"]),
    ("sql-text-dates", "sql", "Text, regex and dates",
     "Clean text with `UPPER`, `LOWER`, `SUBSTRING`, `CONCAT`; match patterns with `REGEXP` (MySQL) or `~` "
     "(PostgreSQL); bucket dates with `DATE_FORMAT`/`TO_CHAR` and compare with `BETWEEN` or `DATEDIFF`.",
     ["fix-names-in-a-table", "patients-with-a-condition", "group-sold-products-by-the-date",
      "list-the-products-ordered-in-a-period", "find-users-with-valid-e-mails", "find-valid-emails",
      "find-products-with-valid-serial-numbers", "find-invalid-ip-addresses"]),
    ("sql-rank", "sql", "Ranking and top-N per group",
     "`ROW_NUMBER()` numbers rows, `RANK()` leaves a gap after ties, `DENSE_RANK()` doesn't; rank inside "
     "`PARTITION BY group ORDER BY …`, then filter in an outer query, because WHERE runs before window functions.",
     ["rank-scores", "department-highest-salary", "department-top-three-salaries", "seasonal-sales-analysis",
      "delete-duplicate-emails"]),
    ("sql-first-last", "sql", "First, latest and last-N rows per key",
     "Latest record per key, the classic dedup: `ROW_NUMBER() OVER (PARTITION BY key ORDER BY ts DESC) = 1`; the "
     "first event per user is the same with ASC, or `MIN(date)` joined back.",
     ["game-play-analysis-iv", "immediate-food-delivery-ii", "product-sales-analysis-iii",
      "product-price-at-a-given-date", "find-students-who-improved", "find-consistently-improving-employees",
      "find-stores-with-inventory-imbalance", "find-churn-risk-customers"]),
    ("sql-running", "sql", "Running totals, LAG/LEAD and moving averages",
     "`SUM(x) OVER (ORDER BY d)` is a running total, `ROWS BETWEEN 6 PRECEDING AND CURRENT ROW` makes a 7-row "
     "moving window, and `LAG`/`LEAD` read the previous and next row.",
     ["last-person-to-fit-in-the-bus", "restaurant-growth", "exchange-seats", "find-covid-recovery-patients",
      "most-common-course-pairs"]),
    ("sql-islands", "sql", "Consecutive rows: gaps and islands",
     "Inside a run of consecutive ids or dates, `id - ROW_NUMBER() OVER (ORDER BY id)` stays constant; group by it "
     "to get each run's start, end and length. Sessionizing events works the same way.",
     ["consecutive-numbers", "human-traffic-of-stadium", "find-users-with-persistent-behavior-patterns"]),
    ("sql-recursive", "sql", "Hierarchies with recursive CTEs",
     "`WITH RECURSIVE` starts from anchor rows (the CEO) and keeps joining the next level down until no new rows "
     "appear: the way to walk org charts and parent-child trees.",
     ["analyze-organization-hierarchy"]),
    ("sql-multistep", "sql", "Multi-step problems",
     "List every rule in the statement first (banned users, date range, ties, rounding), write one CTE per rule, "
     "and check each CTE's output before writing the next.",
     ["trips-and-users", "find-product-recommendation-pairs", "find-zombie-sessions", "find-overbooked-employees"]),
    ("pd-pandas", "pd", "The same problems in pandas",
     "Pick Pandas in LeetCode's language menu. `merge` is JOIN, `groupby().agg()` is GROUP BY, "
     "`rank(method='dense')` is DENSE_RANK, `melt` unpivots, and `drop_duplicates` dedups.",
     ["customers-who-never-order", "calculate-special-bonus", "find-users-with-valid-e-mails",
      "nth-highest-salary", "department-highest-salary", "rank-scores", "delete-duplicate-emails",
      "rearrange-products-table", "count-salary-categories", "group-sold-products-by-the-date",
      "students-and-examinations", "managers-with-at-least-5-direct-reports"]),
    ("sh-shell", "sh", "Text files on the command line",
     "Logs and CSVs get checked in a shell: `sed -n '10p'`, `grep -E`, `awk` with `NR` and `NF`, and "
     "`tr -s ' ' '\\n' | sort | uniq -c | sort -rn` for word counts.",
     ["tenth-line", "valid-phone-numbers", "word-frequency", "transpose-file"]),
]

CODE_TOPICS = [
    ("py-hash", "py", "Dicts and sets",
     "A dict or set lookup is O(1) on average, so one pass with a `seen` dict replaces a nested loop; "
     "`collections.Counter` and `defaultdict(list)` count and group in one line.",
     ["two-sum", "contains-duplicate", "valid-anagram", "ransom-note", "first-unique-character-in-a-string",
      "find-the-difference-of-two-arrays", "unique-number-of-occurrences", "word-pattern", "group-anagrams",
      "longest-consecutive-sequence"]),
    ("py-topk", "py", "Counting and top-K",
     "`Counter(xs).most_common(k)` is the quick answer; `heapq.nlargest` or a size-k heap is O(n log k), and "
     "bucketing by frequency is O(n).",
     ["top-k-frequent-elements", "top-k-frequent-words", "most-common-word", "sort-characters-by-frequency"]),
    ("py-strings", "py", "Strings and parsing records",
     "Most DE Python tasks are parsing: `split`, `strip`, slicing, `str.isdigit`, `' '.join(...)`. Normalise "
     "first (lower-case, drop dots), then count or dedup with a dict or set.",
     ["valid-palindrome", "longest-common-prefix", "reverse-words-in-a-string", "string-compression",
      "unique-email-addresses", "subdomain-visit-count", "reorder-data-in-log-files",
      "find-duplicate-file-in-system", "simplify-path", "validate-ip-address"]),
    ("py-arrays", "py", "Arrays, two pointers and sorting",
     "On sorted data, two indexes moving toward each other (or a read and a write index) do in O(n) what nested "
     "loops do in O(n²); `sorted(key=lambda r: (r[1], -r[2]))` sorts by several fields.",
     ["merge-sorted-array", "remove-duplicates-from-sorted-array", "move-zeroes", "two-sum-ii-input-array-is-sorted",
      "3sum", "container-with-most-water", "product-of-array-except-self", "largest-number", "sort-an-array"]),
    ("py-windows", "py", "Prefix sums and sliding windows",
     "A running total turns any range sum into one subtraction, and a dict of prefix sums seen so far counts "
     "subarrays; a sliding window adds the new element and drops the old one instead of recomputing.",
     ["running-sum-of-1d-array", "find-pivot-index", "range-sum-query-immutable", "subarray-sum-equals-k",
      "maximum-average-subarray-i", "best-time-to-buy-and-sell-stock",
      "longest-substring-without-repeating-characters", "find-all-anagrams-in-a-string",
      "minimum-size-subarray-sum", "sliding-window-maximum"]),
    ("py-intervals", "py", "Intervals and time ranges",
     "Sort intervals by start and walk once, merging while `start <= last_end`; for 'how many at the same time', "
     "turn each interval into +1 and −1 events and sweep them in time order.",
     ["summary-ranges", "merge-intervals", "insert-interval", "non-overlapping-intervals",
      "interval-list-intersections", "car-pooling"]),
    ("py-stacks", "py", "Stacks, queues and streams",
     "A list is a stack (`append`/`pop`); `collections.deque` is a queue with O(1) `popleft`, the tool for "
     "'events in the last N seconds'; a monotonic stack finds the next greater element in one pass.",
     ["valid-parentheses", "min-stack", "evaluate-reverse-polish-notation", "daily-temperatures",
      "number-of-recent-calls", "decode-string"]),
    ("py-heaps", "py", "Heaps and merging sorted data",
     "`heapq` is a min-heap: keep the k largest by popping whenever it grows past k. Merging k sorted lists with a "
     "heap is the k-way merge that external sorting uses to combine sorted spill files.",
     ["kth-largest-element-in-an-array", "kth-largest-element-in-a-stream", "k-closest-points-to-origin",
      "task-scheduler", "merge-k-sorted-lists", "find-median-from-data-stream"]),
    ("py-design", "py", "Design a data structure",
     "Choose the structures before writing methods: a dict plus a doubly linked list (or `OrderedDict`) gives an "
     "O(1) LRU cache; a dict of key → (timestamp, value) list plus `bisect` gives versioned lookups.",
     ["design-hashmap", "lru-cache", "time-based-key-value-store", "insert-delete-getrandom-o1",
      "design-underground-system"]),
    ("py-graphs", "py", "Graphs: dependencies and connected records",
     "Topological sort (Kahn: keep taking tasks with no unfinished inputs) orders a DAG the way a scheduler such as "
     "Airflow runs tasks, and finds cycles; BFS, DFS or union-find group connected records, like accounts that "
     "share an email.",
     ["number-of-islands", "rotting-oranges", "number-of-provinces", "course-schedule", "course-schedule-ii",
      "accounts-merge"]),
    ("py-classics", "py", "Classic warm-ups",
     "Less common in DE rounds but still asked: binary search halves a sorted range, linked lists are pointer "
     "rewiring, and Kadane's running maximum is the one dynamic-programming pattern worth knowing cold.",
     ["binary-search", "reverse-linked-list", "merge-two-sorted-lists", "linked-list-cycle", "climbing-stairs",
      "maximum-subarray"]),
]

QUERY_FIELDS = "questionFrontendId title titleSlug difficulty isPaidOnly"


def fetch_meta(slugs):
    """One GraphQL request per 25 slugs, using aliases. Returns {slug: question}."""
    meta = {}
    slugs = sorted(set(slugs))
    for i in range(0, len(slugs), 25):
        chunk = slugs[i:i + 25]
        parts = [f'q{n}: question(titleSlug: {json.dumps(s)}) {{ {QUERY_FIELDS} }}' for n, s in enumerate(chunk)]
        req = urllib.request.Request(
            "https://leetcode.com/graphql",
            data=json.dumps({"query": "query { " + " ".join(parts) + " }"}).encode(),
            headers={"Content-Type": "application/json", "Referer": "https://leetcode.com",
                     "User-Agent": "Mozilla/5.0 (study-plan builder)"},
        )
        with urllib.request.urlopen(req, timeout=30) as res:
            data = json.load(res)["data"]
        for n, s in enumerate(chunk):
            meta[s] = data.get(f"q{n}")
    return meta


def build_queue(topics, meta):
    queue = []
    for key, track, title, learn, slugs in topics:
        for slug in slugs:
            q = meta[slug]
            queue.append({
                "id": f"{track}:{slug}",
                "slug": slug,
                "track": track,
                "topic": key,
                "n": int(q["questionFrontendId"]),
                "title": q["title"].strip(),
                "difficulty": q["difficulty"],
                "minutes": MINUTES[track][q["difficulty"]],
            })
    return queue


def take(queue, budget):
    """Next problems of a queue for one day: at least one, then while they fit (5 minutes of slack)."""
    day, used = [], 0
    while queue and (not day or used + queue[0]["minutes"] <= budget + 5):
        used += queue[0]["minutes"]
        day.append(queue.pop(0))
    return day


RANK = {"Easy": 1, "Medium": 2, "Hard": 3}


def review_day(n, week_new):
    """No new problems: catch up, then a timed mock of the week's hardest SQL-side and Python problems."""
    mock = []
    for group in ([p for p in week_new if p["track"] != "py"], [p for p in week_new if p["track"] == "py"]):
        if group:
            mock.append(max(group, key=lambda p: (RANK[p["difficulty"]], p["minutes"]))["id"])
    return {"n": n, "week": (n - 1) // 7 + 1, "review": True, "mock": mock}


def topic_titles(problems, topics):
    seen = []
    for p in problems:
        if p["topic"] not in seen:
            seen.append(p["topic"])
    return [f"{TRACKS[topics[k]['track']]}: {topics[k]['title']}" for k in seen]


def main():
    all_topics = DATA_TOPICS + CODE_TOPICS
    slugs = [s for t in all_topics for s in t[4]]
    meta = fetch_meta(slugs)
    bad = [s for s in set(slugs) if not meta.get(s)]
    paid = [s for s in set(slugs) if meta.get(s) and meta[s]["isPaidOnly"]]
    if bad or paid:
        sys.exit(f"Unknown slugs: {sorted(bad)}\nPremium-only: {sorted(paid)}")
    ids = [f"{t[1]}:{s}" for t in all_topics for s in t[4]]
    dupes = sorted({i for i in ids if ids.count(i) > 1})
    if dupes:
        sys.exit(f"Listed twice: {dupes}")

    topics = {key: {"key": key, "track": track, "title": title, "learn": learn}
              for key, track, title, learn, _ in all_topics}
    data_q = build_queue(DATA_TOPICS, meta)
    code_q = build_queue(CODE_TOPICS, meta)
    problems = data_q + code_q

    days = []
    week_new = []
    n = 0
    while data_q or code_q:
        n += 1
        if n % 7 == 0:  # day 7 of each week: no new problems
            days.append(review_day(n, week_new))
            week_new = []
            continue
        today = take(data_q, BUDGET["data"]) + take(code_q, BUDGET["code"])
        week_new += today
        days.append({"n": n, "week": (n - 1) // 7 + 1, "problems": [p["id"] for p in today],
                     "minutes": sum(p["minutes"] for p in today)})
    if week_new:  # the last, shorter week still ends with its review day
        days.append(review_day(n + 1, week_new))

    by_id = {p["id"]: p for p in problems}
    weeks = []
    for w in range(1, days[-1]["week"] + 1):
        week_problems = [by_id[i] for d in days if d["week"] == w for i in d.get("problems", [])]
        weeks.append({"n": w, "theme": " · ".join(topic_titles(week_problems, topics))})

    plan = {
        "intervals": [1, 3, 7, 21],
        "topics": [topics[t[0]] for t in all_topics],
        "problems": problems,
        "days": days,
        "weeks": weeks,
    }
    with open(OUT, "w") as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
        f.write("\n")
    total = sum(p["minutes"] for p in problems)
    counts = {t: sum(1 for p in problems if p["track"] == t) for t in TRACKS}
    print(f"{len(problems)} problems {counts}, {len(days)} days in {len(weeks)} weeks, ~{total // 60} h of first solves")
    print(f"wrote {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
