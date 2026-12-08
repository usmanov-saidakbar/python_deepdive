"""Builds data/interview-questions.json for the Interview Questions tab (/interview.html).

Run from the repo root:  python3 scripts/build_interview_questions.py

Every question set lives in a folder under interview/. The text is copied from that folder's own
files, never retyped, and the page renders it as Markdown:
- the questions come from TASKS.md (one "## T<n> — title" section each),
- the reference box (tables, schema, rulebook, source systems) from DATASET.md and sql/00_schema.sql,
- the answer format from the "Submission contract" at the top of TASKS.md.

To add a set, drop its folder under interview/ and add an entry to SETS below.
"""
import json
import os
import re
import sys
from question_levels import classify, RUBRIC

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "interview-questions.json")
REPO_TREE = "https://github.com/usmanov-saidakbar/python_deepdive/tree/main/"

SETS = [
    {
        "id": "northbank-stage1",
        "folder": "interview/northbank-stage1",
        "title": "NorthBank Payments: Data Engineering selection, Stage 1 (Advanced SQL)",
        "intro": (
            "Ten SQL tasks on one PostgreSQL 16 database of a digital bank: 2.78 million transactions "
            "with duplicated gateway retries, untrusted device clocks, a corrupted merchant hierarchy "
            "and balances that don't reconcile. The Ledger Rulebook (R1–R12) is the only definition of "
            "correct, and answers were graded on a hidden dataset with extra edge cases, so write "
            "from the rules, not from what the public data looks like."
        ),
        "data": (
            "The data is in the repo as six chunks that join back into one archive. In the folder, run "
            "`./restore_data.sh && docker compose up -d`, then connect with "
            "`psql postgresql://intern:intern@localhost:5432/northbank`. Put your own objects in the "
            "schema `work`."
        ),
    }
]


def read(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as f:
        return f.read()


def sections(text, level="## "):
    """Splits Markdown into [(heading, body)] on lines that start with `level`."""
    parts = re.split(r"^" + re.escape(level) + r"(.*)$", text, flags=re.M)
    return [(parts[i].strip(), parts[i + 1]) for i in range(1, len(parts), 2)]


def clean(body):
    """Trims blank lines and the `---` rule that separates sections."""
    body = re.sub(r"\n-{3,}\s*$", "", body.strip())
    return body.strip()


def check_tables(name, md):
    """The page splits table rows on `|`, so every row of a table must have the same cell count."""
    counts = []
    for line in md.split("\n") + [""]:
        if line.startswith("|"):
            counts.append(len(line.strip().strip("|").split("|")))
        elif counts:
            if len(set(counts)) != 1:
                sys.exit(f"{name}: table rows differ in cell count {counts}")
            counts = []


def build_set(cfg):
    folder = cfg["folder"]
    tasks_md = read(f"{folder}/TASKS.md")
    dataset_md = read(f"{folder}/DATASET.md")
    schema_sql = read(f"{folder}/sql/00_schema.sql").strip()

    # Questions: "T1 — The canonical ledger …", in file order.
    questions = []
    for heading, body in sections(tasks_md):
        m = re.match(r"(T\d+) — (.+)$", heading)
        if not m:
            continue
        md = clean(body)
        check_tables(m.group(1), md)
        questions.append({"id": m.group(1), "title": m.group(2), "body": md})
    if not questions:
        sys.exit(f"{folder}: no '## T<n> — title' sections found in TASKS.md")

    # Answer format: the "Submission contract" section of TASKS.md.
    contract = next((clean(b) for h, b in sections(tasks_md) if h.startswith("Submission contract")), "")

    # Reference: pieces of DATASET.md, plus the schema file as it is.
    by_heading = {h: b for h, b in sections(dataset_md)}

    def part(prefix):
        for h, b in by_heading.items():
            if h.startswith(prefix):
                return clean(b)
        sys.exit(f"{folder}: DATASET.md has no '## {prefix}…' section")

    getting_started = part("1.")
    table_start = getting_started.index("| Table |")
    tables = getting_started[table_start:]  # the table list and the sentence on the period
    rules = part("3.")
    if "R12" not in rules:
        sys.exit(f"{folder}: the rulebook section lost its rules")
    column_notes = "\n".join(l for l in part("2.").split("\n") if l.startswith("*"))

    reference = [
        {"title": "Tables", "body": tables},
        {"title": "Schema (PostgreSQL)", "body": "```sql\n" + schema_sql + "\n```"},
        {"title": "Column notes", "body": column_notes},
        {"title": "Ledger Rulebook (R1–R12)", "body": rules},
        {"title": "What the source systems do", "body": part("4.")},
    ]
    if contract:
        reference.append({"title": "Answer format", "body": contract})
    for r in reference:
        check_tables(r["title"], r["body"])

    return {
        "id": cfg["id"],
        "title": cfg["title"],
        "intro": cfg["intro"],
        "data": cfg["data"],
        "dataUrl": REPO_TREE + folder,
        "reference": reference,
        "questions": questions,
    }


def main():
    sets = [build_set(cfg) for cfg in SETS]
    sets[0]["track"] = "sql"
    sets[0]["data"] = "Runs online: the NorthBank workspace loads a sample of the dataset into PostgreSQL in your browser (schema nb), with one editor per task file. The full dataset also loads automatically in the Docker stack."
    for q in sets[0]["questions"]:
        classify("northbank-stage1", q)
    original_tasks = "NorthBank_Stage1_Tasks.zip"
    if os.path.exists(os.path.join(ROOT, "public", "interview-assets", "telegram", original_tasks)):
        sets[0]["downloads"] = [{"title": "Original task archive (.zip)", "url": "/interview-assets/telegram/" + original_tasks}]
    imported = os.path.join(ROOT, "interview", "telegram", "sets.json")
    if os.path.exists(imported):
        with open(imported, encoding="utf-8") as f:
            sets.extend(json.load(f))
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"sets": sets, "classificationRubric": RUBRIC}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for s in sets:
        print(f"{s['id']}: {len(s['questions'])} questions, {len(s['reference'])} reference blocks")
    print(f"wrote {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
