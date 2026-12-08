"""Fetches practice problems from StrataScratch and DataDriven into data/external-problems.json.

Run from the repo root:  python3 scripts/fetch_external_problems.py
Nothing is typed by hand: titles, links, difficulty, topics and companies come from the sites'
own pages, and the run stops if a page no longer looks the way this script expects.
build_preparation_catalog.py reads the saved file, so the catalog builds offline.

What is taken (checked 2026-12-08):
- StrataScratch (platform.stratascratch.com): every free question in the "Analytical" coding list
  filtered to the Data Engineer job position. Each runs in StrataScratch's own editor, where you
  can answer in PostgreSQL, pandas or PySpark (running code needs a free StrataScratch account).
- DataDriven (datadriven.io): the site's own curated lists (SQL, Python, data modeling and
  pipeline interview questions, and the PySpark practice list). Each problem's page gives its
  title, domain, difficulty, estimated minutes, tested concepts and company.
"""
import datetime
import json
import os
import re
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'external-problems.json')
AGENT = {'User-Agent': 'Mozilla/5.0 (study-plan builder)'}
SS = 'https://platform.stratascratch.com'
DD = 'https://datadriven.io'
DD_LISTS = [
    ('sql-interview-questions', 'SQL interview questions'),
    ('python-interview-questions', 'Python interview questions'),
    ('data-modeling-interview-questions', 'Data modeling interview questions'),
    ('data-pipeline-interview-questions', 'Data pipeline interview questions'),
    ('pyspark-practice-problems', 'PySpark practice problems'),
]
DIFFICULTY = {1: 'Easy', 2: 'Medium', 3: 'Hard', 'easy': 'Easy', 'medium': 'Medium', 'hard': 'Hard'}


def fail(message):
    sys.exit('fetch_external_problems: ' + message)


def get(url):
    request = urllib.request.Request(url, headers=AGENT)
    with urllib.request.urlopen(request, timeout=60) as response:
        html = response.read().decode('utf-8')
    time.sleep(0.5)  # be gentle with the sites
    return html


def flight(html):
    """The Next.js page data: the strings pushed into self.__next_f, joined."""
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)</script>', html, re.S)
    return ''.join(json.loads('"' + c + '"') for c in chunks)


def decode_after(text, marker):
    at = text.find(marker)
    if at < 0:
        return None
    start = at + len(marker)
    return json.JSONDecoder().raw_decode(text[start:])[0]


def stratascratch():
    found, page = [], 1
    while True:
        html = get(f'{SS}/coding?code_type=1&job_positions=1&access=free&page={page}')
        items = decode_after(flight(html), '"questionClass":"coding","questions":')
        if items is None:
            fail(f'StrataScratch page {page} has no question list')
        if not items:
            break
        for q in items:
            if q.get('isPro'):
                fail(f'StrataScratch question {q["id"]} is PRO although the list asked for free questions')
            if not re.fullmatch(r'/coding/\d+-[a-z0-9-]+', q['href']):
                fail(f'unexpected StrataScratch link {q["href"]}')
            company = q.get('company') or {}
            found.append({
                'id': 'stratascratch:' + q['id'], 'platform': 'StrataScratch', 'title': q['title'].strip(),
                'url': SS + q['href'], 'difficulty': DIFFICULTY[q['difficulty']], 'topics': q.get('topics') or [],
                'companies': company.get('names') or [], 'list': 'Free Data Engineer questions'})
        page += 1
        if page > 30:
            fail('StrataScratch paging did not stop')
    if len(found) < 20:
        fail(f'only {len(found)} StrataScratch questions found')
    return found


def item_lists(html):
    lists = []
    for block in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S):
        def walk(node):
            if isinstance(node, dict):
                if node.get('@type') == 'ItemList':
                    lists.append(node)
                for value in node.values():
                    walk(value)
            elif isinstance(node, list):
                for value in node:
                    walk(value)
        walk(json.loads(block))
    return lists


def datadriven_ids(path):
    html = get(f'{DD}/{path}')
    ids = []
    for item_list in item_lists(html):
        for item in item_list.get('itemListElement', []):
            url = item.get('url') or item.get('item') or ''
            m = re.search(r'(?:#|/problems/)([a-z0-9_-]+)$', url)
            if m:
                ids.append(m.group(1).replace('-', '_'))
    ids += re.findall(r'href="/problems/([a-z0-9_]+)"', html)
    return list(dict.fromkeys(ids))


def datadriven_problem(cid):
    try:
        html = get(f'{DD}/problems/{cid}')
    except urllib.error.HTTPError as e:
        return None, f'HTTP {e.code}'
    data = decode_after(flight(html), '"initialChallenge":')
    if not data or not data.get('catalog'):
        return None, 'no challenge data on the page'
    # A list may link an older alias; the page names the problem's canonical slug.
    slug = data.get('canonical_slug') or data.get('challenge_id')
    if not slug or not re.fullmatch(r'[a-z0-9_]+', slug):
        return None, f'unexpected slug {slug!r}'
    catalog = data['catalog']
    return {
        'id': 'datadriven:' + slug, 'platform': 'DataDriven', 'title': catalog['title'].strip(),
        'url': f'{DD}/problems/{slug}', 'difficulty': DIFFICULTY[catalog['difficultyLevel']],
        'domain': catalog['domain'], 'minutes': catalog.get('estimatedMinutesToComplete'),
        'concepts': (data.get('concepts') or {}).get('tested') or [],
        'companies': [data['company_name']] if data.get('company_name') else []}, None


def datadriven():
    found, skipped = {}, []
    for path, label in DD_LISTS:
        ids = datadriven_ids(path)
        if not ids:
            fail(f'no problems found on {DD}/{path}')
        for cid in ids:
            problem, why = datadriven_problem(cid)
            if problem is None:
                skipped.append(f'{cid} ({label}): {why}')
                continue
            problem['list'] = label
            found.setdefault(problem['id'], problem)
    if len(found) < 40:
        fail(f'only {len(found)} DataDriven problems found')
    return list(found.values()), skipped


def main():
    ss = stratascratch()
    dd, skipped = datadriven()
    out = {'fetched': datetime.date.today().isoformat(),
           'sources': {'StrataScratch': f'{SS}/coding?code_type=1&job_positions=1&access=free',
                       'DataDriven': [f'{DD}/{path}' for path, _ in DD_LISTS]},
           'problems': ss + dd}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'{len(ss)} StrataScratch + {len(dd)} DataDriven problems -> {os.path.relpath(OUT, ROOT)}')
    for line in skipped:
        print('  skipped (link on a list page has no problem):', line)


if __name__ == '__main__':
    main()
