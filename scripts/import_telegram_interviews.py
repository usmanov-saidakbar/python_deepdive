"""Import the user's local exercises; no network or third-party packages required.

python3 scripts/import_telegram_interviews.py [source-directory]
Question ids are stable; originals and provenance are retained with the app.
"""
from pathlib import Path
import csv
import hashlib
import json
import re
import shutil
import sys
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from question_levels import classify, RUBRIC
from package_northbank import csv_contents, digest

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / 'Downloads/Telegram Desktop'
OUT = ROOT / 'interview/telegram'
ASSETS = ROOT / 'public/interview-assets/telegram'
OUT.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)
manifest = []

def asset(filename):
    src = SOURCE / filename
    name = re.sub(r'[^a-zA-Z0-9._-]+', '-', filename).strip('-')
    shutil.copyfile(src, ASSETS / name)
    manifest.append({'file': filename, 'asset': name, 'sha256': hashlib.sha256(src.read_bytes()).hexdigest()})
    return {'title': filename, 'url': '/interview-assets/telegram/' + name}

def notebook_questions(nb):
    text = '\n\n'.join(''.join(c['source']) for c in nb['cells'] if c['cell_type'] == 'markdown')
    pattern = r'(?m)^(?:\*\*Question (\d+):\*\*\s*([^\n]+)|### Assignment (\d+):[ \t]*([^\n]+))'
    matches = list(re.finditer(pattern, text))
    questions = []
    for i, m in enumerate(matches):
        rest = text[m.end():matches[i+1].start() if i+1 < len(matches) else len(text)]
        rest = re.split(r'(?m)^#{1,2} ', rest)[0].strip()
        number = m[1] or m[3]
        title = (m[2] or m[4]).strip()
        body = (title + '\n\n' + rest).strip() if m[1] else rest
        questions.append({'id': 'Q' + number, 'title': title, 'body': body})
    return questions

sets = []
sql_prompts = [
    ('Tournament standings', 'From `icc_world_cup`, return each team, matches played, wins and losses. Each match contributes once to each participating team. Sort by wins descending; document a deterministic order for ties.'),
    ('Employees earning more than their manager', 'From `emp`, return employees whose salary is greater than their direct manager’s salary. Include employee id, employee name, manager name, employee salary and manager salary. Explain what happens when a manager is missing.'),
    ('First and repeat orders by date', 'From `customer_orders`, report each order date with counts of first-visit and repeat-visit orders. A first-visit order falls on that customer’s earliest order date. These are order counts, as in the supplied solution; explain how your query changes for distinct customer counts when several orders fall on one day.'),
    ('Most visited floor and distinct resources', 'From `entries`, return each person, their most visited floor, total visits across all floors and distinct resources used. Count every row as a visit. Return all tied most-visited floors, matching the supplied RANK-based solution. Resource order is not specified; choose a deterministic order.')
]
sql_questions = []
seed = ['CREATE SCHEMA IF NOT EXISTS interview_sql;', 'SET search_path = interview_sql, public;']
for day, (title, body) in enumerate(sql_prompts, 1):
    script_name = 'Day+1-+Scripts+.txt' if day == 1 else f'Day+{day}-+Scripts.txt'
    solution_name = f'Day+{day}-+Solution.txt'
    script = (SOURCE / script_name).read_text().strip()
    solution = (SOURCE / solution_name).read_text().strip()
    image = asset(f'Day-{day}-expected_output.png')
    asset(script_name); asset(solution_name)  # kept as originals; the question shows both and runs online
    seed.append(script)
    sql_questions.append({'id': f'D{day}', 'title': title, 'body': body + '\n\n```sql\n' + script + '\n```', 'solution': solution, 'image': image['url'], 'skills': ['sql-basics' if day < 4 else 'sql-windows'], 'difficulty': 'Easy' if day < 3 else 'Medium'})
sets.append({'id': 'telegram-sql', 'title': 'SQL interview exercises: four supplied datasets', 'track': 'sql', 'intro': 'Prompts reconstructed from the supplied SQL scripts, solutions and expected-output screenshots. The source files did not include written question statements; tie and counting rules are stated explicitly here.', 'data': 'Runs online: each question opens PostgreSQL in your browser with its tables in schema interview_sql, and can check your result against the supplied solution.', 'reference': [], 'questions': sql_questions})

for archive, question_file, key, title in [
    ('assignment_solution.zip', 'assignment_question.ipynb', 'python-basics', 'Python foundations: 20 exercises'),
    ('list_assignment_solution.zip', 'list_Assignment.ipynb', 'python-lists', 'Python lists: 15 exercises'),
    ('tuple_assignment_solution.zip', 'tuple_assignment.ipynb', 'python-tuples', 'Python tuples: 15 exercises')]:
    with zipfile.ZipFile(SOURCE / archive) as z:
        questions = notebook_questions(json.loads(z.read(question_file)))
        # A clean question notebook is downloadable without revealing the solution archive.
        clean_nb = json.loads(z.read(question_file))
        for c in clean_nb['cells']:
            if c['cell_type'] == 'code': c['outputs'] = []; c['execution_count'] = None
        (ASSETS / question_file).write_text(json.dumps(clean_nb, ensure_ascii=False, indent=1))
        solution_file = archive.replace('.zip', '.ipynb')  # opened online by /workspace.html
        (ASSETS / solution_file).write_text(json.dumps(json.loads(z.read(solution_file)), ensure_ascii=False, indent=1))
    asset(archive)
    link = {'title': 'Solutions notebook', 'url': '/interview-assets/telegram/' + solution_file}
    for q in questions: q.update(skills=['python-core'], difficulty='Easy')
    sets.append({'id': 'telegram-' + key, 'title': title, 'track': 'py', 'intro': 'Original questions extracted from the supplied course assignment notebook. Foundation practice; the files do not establish that these were asked in a hiring round.', 'data': 'Runs online: solve each question in Python in your browser, or open the question notebook online. The solutions notebook opens online too.', 'downloads': [{'title': 'Question notebook', 'url': '/interview-assets/telegram/' + question_file}, link], 'reference': [], 'questions': questions})
control = notebook_questions(json.loads((SOURCE / 'assignments .ipynb').read_text()))
for q in control: q.update(skills=['python-core'], difficulty='Easy')
sets.append({'id': 'telegram-control-flow', 'title': 'Python control flow: 15 exercises', 'track': 'py', 'intro': 'Original assignment prompts from the supplied notebook, deduplicated against assignment_solutions.ipynb.', 'data': 'Runs online: solve each question in Python in your browser (type input() values in the input box), or open the notebook online. The solutions notebook opens online too.', 'downloads': [dict(asset('assignments .ipynb'), title='Question notebook'), dict(asset('assignment_solutions.ipynb'), title='Solutions notebook')], 'reference': [], 'questions': control})

ns = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
with zipfile.ZipFile(SOURCE / 'Technical Task.xlsx') as z:
    strings = [''.join(si.itertext()) for si in ET.fromstring(z.read('xl/sharedStrings.xml'))]
    def read_sheet(i):
        result = []
        for row in ET.fromstring(z.read(f'xl/worksheets/sheet{i}.xml')).findall('.//s:row', ns):
            vals = {}
            for c in row:
                v = c.find('s:v', ns)
                value = '' if v is None else (strings[int(v.text)] if c.get('t') == 's' else v.text)
                vals[re.sub(r'\d+', '', c.get('r'))] = value
            result.append(vals)
        return result
    task_cells = {k: v for r in read_sheet(1) for k, v in r.items() if v.strip()}
    texts = [r.get('A', '') for r in read_sheet(1) if r.get('A', '').strip()]
    intro, cleaning, tasks = texts[0], next(t for t in texts if t.startswith('Before You Start')), next(t for t in texts if t.startswith('Sheet 2 Task'))
    questions = [{'id': 'REPORT', 'title': 'Build your own analysis report', 'body': intro, 'skills': ['data-modeling'], 'difficulty': 'Medium'}, {'id': 'CLEAN', 'title': 'Clean the five source datasets', 'body': cleaning + '\n\nClarification needed: the source refers to Task 1 for invalid loan dates, but Task 1 concerns card counts. State your assumption explicitly; preserve an audit column. The supplied age buckets also omit age 50; record your chosen boundary.', 'skills': ['data-quality'], 'difficulty': 'Medium'}]
    for part in re.split(r'\n(?=\d+\. )', tasks)[1:]:
        m = re.match(r'(\d+)\.\s*(.*)', part, re.S)
        titles = ['Card orders and deliveries by month', 'Requested and disbursed loans', 'Average and median card delivery time', 'Delivery time parameter', 'Customer age buckets', 'SOM amounts and dynamic versus fixed rankings', 'Top-N age buckets', 'New and repeat loan customer segmentation']
        questions.append({'id': 'BI' + m[1], 'title': titles[int(m[1])-1], 'body': part, 'skills': ['bi-dax'], 'difficulty': 'Medium'})
    references = []
    specs = [
        (2, 'card_transactions', ['timestamp','numeric','text','text','text'], {0}),
        (3, 'card_info', ['text','timestamp','timestamp'], {1,2}),
        (4, 'loans', ['text','text','date','numeric','date','numeric'], {2,4}),
        (5, 'currency', ['text','numeric','date'], {2}),
        (6, 'customers', ['text','date','text','text'], {1})
    ]
    seed += ['CREATE SCHEMA IF NOT EXISTS interview_bi;', 'SET search_path = interview_bi, public;']
    for i, name, types, dates in specs:
        rows = read_sheet(i)
        cols = sorted(rows[0])
        headers = [rows[0].get(c, '').lower() for c in cols]
        csv_path = OUT / (name + '.csv')
        with csv_path.open('w', newline='') as f:
            w = csv.writer(f); w.writerow(headers)
            for row in rows[1:]:
                values = [row.get(c, '') for c in cols]
                for idx in dates:
                    if values[idx]:
                        d = datetime(1899,12,30) + timedelta(days=float(values[idx]))
                        values[idx] = d.isoformat(timespec='seconds') if types[idx] == 'timestamp' else d.date().isoformat()
                if any(values): w.writerow(values)
        seed += [f'CREATE TABLE {name} (' + ', '.join(f'"{h}" {t}' for h,t in zip(headers, types)) + ');', f"COPY {name} FROM '/seed/telegram/{name}.csv' WITH (FORMAT csv, HEADER true);"]
        references.append({'title': name, 'body': f'{len(rows)-1} source rows. Columns: ' + ', '.join('`' + h + '`' for h in headers) + '. Original Excel serial dates converted to ISO dates/timestamps; source inconsistencies preserved for the cleaning task.'})
        shutil.copyfile(csv_path, ASSETS / csv_path.name)
    sets.append({'id': 'telegram-banking-bi', 'title': 'Banking BI / Power Query / DAX assessment', 'track': 'bi', 'intro': 'Original assessment text from Technical Task.xlsx, including the freeform report and eight BI tasks. No inferred answers are supplied.', 'data': 'Runs online: the five datasets are loaded in PostgreSQL in your browser (schema interview_bi) and as CSV files for pandas. Power BI Desktop runs only on Windows; practise DAX at dax.do. The original workbook stays available below.', 'downloads': [asset('Technical Task.xlsx')] + [{'title': n + '.csv', 'url': '/interview-assets/telegram/' + n + '.csv'} for _, n, *_ in specs], 'reference': references, 'questions': questions})

for question_set in sets:
    for question in question_set['questions']:
        classify(question_set['id'], question)

# NorthBank is already present as a canonical question set; retain its original task
# archive without duplicating questions or the 107 MiB dataset in public assets.
northbank_zip = SOURCE / 'NorthBank_Stage1_Tasks.zip'
if northbank_zip.exists():
    with zipfile.ZipFile(northbank_zip) as z:
        for filename in ['TASKS.md', 'DATASET.md']:
            member = next(n for n in z.namelist() if n.endswith('/' + filename))
            if z.read(member) != (ROOT / 'interview/northbank-stage1' / filename).read_bytes():
                raise ValueError('New NorthBank ' + filename + ' differs from the canonical set; review it before replacing questions.')
    asset(northbank_zip.name)
northbank_archive = SOURCE / 'northbank_public.tar.gz'
if northbank_archive.exists():
    dataset_dir = ROOT / 'interview/northbank-stage1/dataset'
    packaged = json.loads((dataset_dir / 'PARTS.json').read_text())
    if csv_contents([northbank_archive]) != packaged['contents']:
        raise ValueError('The supplied NorthBank CSV data differs. Package the replacement explicitly with scripts/package_northbank.py before importing.')
    source_hash = digest(northbank_archive)
    manifest.append({'file':northbank_archive.name, 'sha256':source_hash, 'packagedAs':'interview/northbank-stage1/dataset/northbank_public.tar.gz.part-*', 'csvContentsMatch':True})
    (dataset_dir / 'SOURCES.json').write_text(json.dumps({
        'source_archive':northbank_archive.name, 'source_sha256':source_hash,
        'packaged_sha256':packaged['archive_sha256'],
        'verification':'All seven CSV filenames, byte sizes and SHA-256 hashes match the supplied Telegram archive. Gzip/tar packaging metadata may differ; the existing split archive is retained to avoid duplicate dataset history.'
    },indent=2)+'\n')
(OUT / 'seed.sql').write_text('\n\n'.join(seed) + '\n')
(ROOT / 'public/datasets/telegram').mkdir(parents=True, exist_ok=True)
(ROOT / 'public/datasets/telegram/seed.sql').write_text('\n\n'.join(seed) + '\n')  # the online SQL workspace loads it
(OUT / 'sets.json').write_text(json.dumps(sets, ensure_ascii=False, indent=2) + '\n')
(OUT / 'manifest.json').write_text(json.dumps({'source': 'User-supplied Telegram Desktop files', 'files': manifest}, indent=2) + '\n')
print(f'Imported {len(sets)} sets, {sum(len(s["questions"]) for s in sets)} questions and {len(manifest)} source files.')
