#!/usr/bin/env python3
"""Build data/databricks-roadmap.json from the 2-week Databricks roadmap (a Markdown file).

    python3 scripts/build_databricks_roadmap.py ../databricks-2-week-roadmap.md

The page (public/databricks-roadmap.js) shows the JSON on the Databricks page as the
"2-week roadmap" view. Nothing is rewritten: every line of the Markdown ends up in the JSON
in its own words, split into blocks the page can render and tick off.

Block types inside a day or an overview section:
  {"t": "label", "text": "Learn"}                      a bold label line such as **Learn**
  {"t": "p", "text": "...", "id": "d7-9"}              a paragraph; "id" only if it is a task
  {"t": "list", "ordered": false, "items": [{"text": "...", "id": "d1-1"}]}

Task ids are numbered per day in reading order (d3-1, d3-2, ...), tracker ids per tracker
(t1-1, ...). Ticks are stored by id, so reordering lines in the Markdown moves ticks.

Each day also has a "key" that its task ids and its notes box are saved under (see day_key).
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "databricks-roadmap.json"

HEADING = re.compile(r"^(#{1,2}) (.+)$")
LIST_ITEM = re.compile(r"^(\s*)([-*]|\d+\.)\s+(.*)$")
CHECK_ITEM = re.compile(r"^\[( |x)\]\s+(.*)$")
CHECKBOX_LINE = re.compile(r"^\s*[-*]\s+\[( |x)\]\s")
LABEL_ONLY = re.compile(r"^\*\*([^*]+)\*\*$")
LABEL_TASK = re.compile(r"^\*\*(Review|Optional build|Check yourself):\*\*\s+\S")
TRACKER_DAY = re.compile(r"^(.*\S)\s+—\s+(Days? [\d, and–]+(?:, optional)?)$")
DAY_TITLE = re.compile(r"^Day (\d+): (.+)$")
WEEK_TITLE = re.compile(r"^Week \d+: ")


def day_key(number):
    """What a day's ticks and notes are saved under.

    The Databricks course day was added in front of the original Day 1-14, which became Day 2-15.
    Those days keep the keys they were saved under before (d1 ... d14), so ticks and notes already
    stored stay on the right content: Day 2 is still "d1", Day 15 "d14". Day 0 is "d0", the course
    day is "dc".
    """
    if number == 0:
        return "d0"
    if number == 1:
        return "dc"
    return f"d{number - 1}"


def blocks_from(lines):
    """Turn the lines of one section into blocks (labels, paragraphs, lists)."""
    blocks = []
    paragraph = []

    def flush():
        if paragraph:
            blocks.append({"t": "p", "text": " ".join(paragraph)})
            paragraph.clear()

    for raw in lines:
        line = raw.rstrip()
        if not line.strip() or line.strip() == "---":
            flush()
            continue
        item = LIST_ITEM.match(line)
        if item:
            flush()
            ordered = item.group(2)[0].isdigit()
            text = CHECK_ITEM.sub(r"\2", item.group(3))
            last = blocks[-1] if blocks else None
            if last and last["t"] == "list" and last["ordered"] == ordered:
                last["items"].append({"text": text})
            else:
                blocks.append({"t": "list", "ordered": ordered, "items": [{"text": text}]})
            continue
        label = LABEL_ONLY.match(line.strip())
        if label:
            flush()
            blocks.append({"t": "label", "text": label.group(1)})
            continue
        paragraph.append(line.strip())
    flush()
    return blocks


def number_tasks(blocks, prefix):
    """Give every task (list item or labelled paragraph) a stable id, in reading order."""
    count = 0
    for block in blocks:
        if block["t"] == "list":
            for item in block["items"]:
                count += 1
                item["id"] = f"{prefix}-{count}"
        elif block["t"] == "p" and LABEL_TASK.match(block["text"]):
            count += 1
            block["id"] = f"{prefix}-{count}"
    return count


def split_sections(lines):
    """Split the file into (level, title, body lines) at each '#' or '##' heading."""
    sections = []
    current = [0, "", []]
    for line in lines:
        match = HEADING.match(line)
        if match:
            sections.append(current)
            current = [len(match.group(1)), match.group(2).strip(), []]
        else:
            current[2].append(line)
    sections.append(current)
    return sections


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "databricks-2-week-roadmap.md"
    lines = source.read_text(encoding="utf-8").splitlines()

    overview = []
    days = []
    trackers = []
    week = ""
    in_trackers = False
    title = ""

    for level, heading, body in split_sections(lines):
        if level == 0:
            continue
        if level == 1:
            if WEEK_TITLE.match(heading):
                week = heading
                in_trackers = False
            elif heading == "Progress trackers":
                # Its sections with [ ] boxes are trackers; the rest (things to watch for,
                # further study) are overview text, like the sections before the days.
                in_trackers = True
                trackers_intro = blocks_from(body)
                week = ""
            else:
                title = heading
                overview.append({"heading": "", "blocks": blocks_from(body)})
            continue
        # level 2
        day_match = DAY_TITLE.match(heading)
        if day_match:
            blocks = blocks_from(body)
            number = int(day_match.group(1))
            key = day_key(number)
            number_tasks(blocks, key)
            days.append({"day": number, "key": key, "title": day_match.group(2), "week": week, "blocks": blocks})
        elif in_trackers and any(CHECKBOX_LINE.match(line) for line in body):
            blocks = blocks_from(body)
            index = len(trackers) + 1
            items = []
            for block in blocks:
                if block["t"] != "list":
                    continue
                for item in block["items"]:
                    entry = {"text": item["text"], "id": f"t{index}-{len(items) + 1}"}
                    match = TRACKER_DAY.match(item["text"])
                    if match:
                        entry["text"], entry["when"] = match.group(1), match.group(2)
                    items.append(entry)
            trackers.append({"title": heading, "items": items})
        else:
            overview.append({"heading": heading, "blocks": blocks_from(body)})

    if not days or not trackers:
        sys.exit("No days or trackers found: is this the roadmap file?")

    data = {
        "title": title,
        "overview": overview,
        "days": days,
        "trackers": trackers,
        "trackersIntro": [b["text"] for b in trackers_intro if b["t"] == "p"],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tasks = sum(1 for d in days for b in d["blocks"] for _ in (b["items"] if b["t"] == "list" else [b] if b.get("id") else []))
    print(f"{OUT.relative_to(ROOT)}: {len(days)} days, {tasks} day tasks, {sum(len(t['items']) for t in trackers)} tracker items")


if __name__ == "__main__":
    main()
