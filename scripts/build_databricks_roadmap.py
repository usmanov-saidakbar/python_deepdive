#!/usr/bin/env python3
"""Build a day-by-day roadmap's JSON from its Markdown file.

    python3 scripts/build_databricks_roadmap.py ../databricks-2-week-roadmap.md
    python3 scripts/build_databricks_roadmap.py ../web-apis-roadmap.md data/apis-roadmap.json
    python3 scripts/build_databricks_roadmap.py ../block-m-roadmap.md data/block-m-roadmap.json
    python3 scripts/build_databricks_roadmap.py ../aws-roadmap.md data/aws-roadmap.json
    python3 scripts/build_databricks_roadmap.py ../production-roadmap.md data/production-roadmap.json

The first writes data/databricks-roadmap.json (the default output); a second argument names another
output file. The page script public/day-roadmap.js shows the JSON: the Databricks roadmap on the
Databricks page, the Web APIs roadmap on apis.html, the Block M roadmap on data-warehouse.html, the AWS
roadmap on aws.html, the Production roadmap on production.html. Nothing is rewritten: every line of the Markdown ends up in the JSON
in its own words, split into blocks the page can render and tick off.

Block types inside a day or an overview section:
  {"t": "label", "text": "Learn"}                      a bold label line such as **Learn**
  {"t": "p", "text": "...", "id": "d7-9"}              a paragraph; "id" only if it is a task
  {"t": "list", "ordered": false, "items": [{"text": "...", "id": "d1-1"}]}
      A list item may carry "must": ["...", "..."], the points its topic must cover: lines "  + ..." right under it
      in the Markdown. They are not tasks and get no id, so adding or changing them never moves a saved tick. A point
      that starts with "Docs: " is a question whose answer the learner looks up on the official page.
  {"t": "image", "alt": "...", "src": "/roadmap-images/x.png", "pins": [{"n": 1, "x": 26, "y": 44, "text": "..."}]}
  {"t": "quote", "lines": ["...", "..."]}               lines that start with "> ", never a task

A quote holds a text copied word for word, such as a graded task from the Innowise LMS. Each "> " line
stays its own line, with its spaces, and nothing in it becomes a task or a list.

An image is a line ![alt](folder/file.png) next to the Markdown file. The file is copied to
public/roadmap-images/. Lines right after it of the form **Pin 1 (26%, 44%):** text become numbered
pins on the picture, at that x and y (percent of its width and height): the tip of the pin sits there.
In a plain Markdown viewer they still read as a caption.

Task ids are numbered per day in reading order (d3-1, d3-2, ...), tracker ids per tracker
(t1-1, ...). Ticks are stored by id, so reordering lines in the Markdown moves ticks.

A "## Day N: title" heading starts a day (Day 0 is the setup; Days 1 to 14 are the roadmap). The five
Databricks courses are not days of their own: each is split into "**Course 3, part 1 of 3 — ...**" blocks
inside the days it belongs to. Each day has a "key" that its task ids and its notes box are saved under:
"d<N>", unless the Markdown gives one in a comment under the heading:

  ## Day 3: Understand Delta Lake
  <!-- key: d3 -->

A "# Week N: title" or "# Stage N: title" heading groups the days below it; the page shows it above each
day's tasks. The AWS roadmap uses stages, because its first part is 8 days long.

A day that is renumbered or moved keeps the key it was saved under, so ticks and notes already stored
stay on the right content. Keys must be unique.

A day also says how long it takes, in a comment under the heading: <!-- minutes: 360 -->. Today's daily plan
(public/track-plan.js) schedules one roadmap day per study day with that many minutes.

And how much AI may help on it, in <!-- ai: teach -->, <!-- ai: try --> or <!-- ai: off --> (public/ai-mode.js): AI
teaches, the learner tries first, or AI stays closed during the hands-on part. Every day but Day 0 has one.
"""
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "databricks-roadmap.json"
IMAGES = ROOT / "public" / "roadmap-images"

HEADING = re.compile(r"^(#{1,2}) (.+)$")
QUOTE_LINE = re.compile(r"^> ?(.*)$")
LIST_ITEM = re.compile(r"^(\s*)([-*]|\d+\.)\s+(.*)$")
MUST_LINE = re.compile(r"^  \+ (\S.*)$")
CHECK_ITEM = re.compile(r"^\[( |x)\]\s+(.*)$")
CHECKBOX_LINE = re.compile(r"^\s*[-*]\s+\[( |x)\]\s")
LABEL_ONLY = re.compile(r"^\*\*([^*]+)\*\*$")
LABEL_TASK = re.compile(r"^\*\*(Review|Optional build|Check yourself):\*\*\s+\S")
TRACKER_DAY = re.compile(r"^(.*\S)\s+—\s+(Days? [\d, and–]+(?:, optional)?)$")
IMAGE_LINE = re.compile(r"^!\[([^\]]*)\]\(([^)\s]+)\)$")
PIN_LINE = re.compile(r"^\*\*Pin (\d+) \((\d+(?:\.\d+)?)%, (\d+(?:\.\d+)?)%\):\*\*\s+(.+)$")
KEY_LINE = re.compile(r"^<!-- key: ([a-z0-9]+) -->$")
MINUTES_LINE = re.compile(r"^<!-- minutes: (\d+) -->$")
AI_LINE = re.compile(r"^<!-- ai: (teach|try|off) -->$")
DAY_TITLE = re.compile(r"^Day (\d+): (.+)$")
WEEK_TITLE = re.compile(r"^(?:Week|Stage) \d+: ")


def blocks_from(lines):
    """Turn the lines of one section into blocks (labels, paragraphs, lists)."""
    blocks = []
    paragraph = []
    quote = []

    def flush():
        if paragraph:
            blocks.append({"t": "p", "text": " ".join(paragraph)})
            paragraph.clear()
        if quote:
            blocks.append({"t": "quote", "lines": list(quote)})
            quote.clear()

    for raw in lines:
        line = raw.rstrip()
        if not line.strip() or line.strip() == "---":
            flush()
            continue
        quoted = QUOTE_LINE.match(line)
        if quoted:
            if paragraph:
                flush()
            quote.append(quoted.group(1))
            continue
        if quote:
            flush()
        must = MUST_LINE.match(line)
        if must:
            if paragraph or not blocks or blocks[-1]["t"] != "list":
                sys.exit(f"A '  + ' line must come right under a list item: {line.strip()[:60]}")
            blocks[-1]["items"][-1].setdefault("must", []).append(must.group(1))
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
        image = IMAGE_LINE.match(line.strip())
        if image:
            flush()
            blocks.append({"t": "image", "alt": image.group(1), "src": image.group(2), "pins": []})
            continue
        label = LABEL_ONLY.match(line.strip())
        if label:
            flush()
            blocks.append({"t": "label", "text": label.group(1)})
            continue
        paragraph.append(line.strip())
    flush()
    return attach_pins(blocks)


def attach_pins(blocks):
    """Move "**Pin N (x%, y%):** text" paragraphs onto the image above them."""
    result = []
    for block in blocks:
        pin = PIN_LINE.match(block["text"]) if block["t"] == "p" else None
        if pin:
            image = next((b for b in reversed(result) if b["t"] == "image"), None)
            if image is None or result[-1]["t"] not in ("image",):
                sys.exit(f"A Pin line must come right after its image: {block['text'][:60]}")
            number, x, y, text = pin.groups()
            image["pins"].append({"n": int(number), "x": float(x), "y": float(y), "text": text})
        else:
            result.append(block)
    return result


def publish_images(blocks, folder):
    """Copy each image next to the Markdown file into public/roadmap-images/ and point the block at it."""
    for block in blocks:
        if block["t"] != "image":
            continue
        source = (folder / block["src"]).resolve()
        if not source.is_file():
            sys.exit(f"Image not found: {source}")
        IMAGES.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, IMAGES / source.name)
        block["src"] = f"/roadmap-images/{source.name}"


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
    out = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else OUT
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
            number = int(day_match.group(1))
            keys = [m.group(1) for m in (KEY_LINE.match(line.strip()) for line in body) if m]
            key = keys[0] if keys else f"d{number}"
            minutes = [int(m.group(1)) for m in (MINUTES_LINE.match(line.strip()) for line in body) if m]
            if not minutes:
                sys.exit(f"Day {number} needs a <!-- minutes: N --> line under its heading")
            ai = [m.group(1) for m in (AI_LINE.match(line.strip()) for line in body) if m]
            if len(ai) != (1 if number else 0):
                sys.exit(f"Day {number} needs one <!-- ai: teach, try or off --> line under its heading (Day 0 has none)")
            comments = (KEY_LINE, MINUTES_LINE, AI_LINE)
            blocks = blocks_from([line for line in body if not any(c.match(line.strip()) for c in comments)])
            number_tasks(blocks, key)
            days.append(
                {
                    "number": number,
                    "label": f"Day {number}",
                    "key": key,
                    "title": day_match.group(2),
                    "minutes": minutes[0],
                    **({"ai": ai[0]} if ai else {}),
                    "week": week,
                    "blocks": blocks,
                }
            )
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
    keys = [d["key"] for d in days]
    if len(set(keys)) != len(keys):
        sys.exit(f"Day keys must be unique: {keys}")
    for blocks in [d["blocks"] for d in days] + [part["blocks"] for part in overview]:
        publish_images(blocks, source.resolve().parent)

    data = {
        "title": title,
        "overview": overview,
        "days": days,
        "trackers": trackers,
        "trackersIntro": [b["text"] for b in trackers_intro if b["t"] == "p"],
    }
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    tasks = sum(1 for d in days for b in d["blocks"] for _ in (b["items"] if b["t"] == "list" else [b] if b.get("id") else []))
    print(f"{out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}: {len(days)} days, {tasks} day tasks, {sum(len(t['items']) for t in trackers)} tracker items")


if __name__ == "__main__":
    main()
