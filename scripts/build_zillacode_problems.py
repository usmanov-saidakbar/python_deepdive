#!/usr/bin/env python3
"""Write data/zillacode-problems.json: Zillacode's 52 problems in the order the daily plan gives them.

Usage: python3 scripts/build_zillacode_problems.py <path to a clone of github.com/davidzajac1/zillacode>

The list is copied from Zillacode's own problem table (frontend/src/pages/questions.jsx): number,
title, industry, topics and difficulty. Nothing is written by hand. The daily plan solves them after
the Spark course and before the Databricks roadmap, easiest first (Easy, then Medium, then Hard, each
by number), four a day. Zillacode runs on your own computer (docker compose up in the clone), so each
problem links to the local app: http://localhost:5173/ide/<number>.
"""
import json
import pathlib
import re
import sys

LOCAL_APP = "http://localhost:5173"
ORDER = {"Easy": 0, "Medium": 1, "Hard": 2}
# Planning time per problem, by difficulty.
MINUTES = {"Easy": 20, "Medium": 35, "Hard": 50}
ROW = re.compile(r'createData\(\s*(\d+),\s*"([^"]*)",\s*"([^"]*)",\s*\[(.*?)\],\s*"(\w+)",?\s*\)', re.S)
TOPIC = re.compile(r'topic:\s*"([^"]*)"')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    table = pathlib.Path(sys.argv[1]) / "frontend" / "src" / "pages" / "questions.jsx"
    rows = ROW.findall(table.read_text(encoding="utf-8"))
    problems = []
    for number, title, industry, topics, difficulty in rows:
        if difficulty not in ORDER:
            sys.exit(f"Problem {number}: unknown difficulty {difficulty!r}")
        problems.append({
            "number": int(number),
            "title": title,
            "industry": industry,
            "topics": TOPIC.findall(topics),
            "difficulty": difficulty,
            "minutes": MINUTES[difficulty],
            "url": f"{LOCAL_APP}/ide/{number}",
        })
    numbers = [p["number"] for p in problems]
    if not problems or len(set(numbers)) != len(numbers):
        sys.exit(f"{table}: no problems, or a problem number repeats")
    problems.sort(key=lambda p: (ORDER[p["difficulty"]], p["number"]))
    out = pathlib.Path(__file__).resolve().parent.parent / "data" / "zillacode-problems.json"
    data = {
        "source": "https://github.com/davidzajac1/zillacode (frontend/src/pages/questions.jsx)",
        "app": LOCAL_APP,
        "problems": problems,
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    counts = {d: sum(p["difficulty"] == d for p in problems) for d in ORDER}
    print(f"{out.relative_to(out.parent.parent)}: {len(problems)} problems {counts}")


if __name__ == "__main__":
    main()
