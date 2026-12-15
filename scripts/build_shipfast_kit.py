#!/usr/bin/env python3
"""Package the ShipFast Week 2 starter kit for download and extract each task's full description.

    python3 scripts/build_shipfast_kit.py "$HOME/Documents/innowise/Dataacademy intern/ShipFast_Week2"

Writes:
  public/downloads/shipfast-week2.zip   the kit as handed out (docs, code stubs, tests, mock API, data)
  public/projects/shipfast-week2.json   for every task in public/deadline-plan.js, the sections of
                                        README.md, TASKS.md and DATASET.md that describe it (verbatim)
                                        and the stub it fills in; the three documents in full and the
                                        code files as handed out, for the in-browser problem set

Only the kit's own files are packaged, and only while every task function still raises
NotImplementedError, so a solution in progress is never published. The zip is reproducible:
fixed timestamps and file order.
"""
from __future__ import annotations

import ast
import hashlib
import json
import pathlib
import re
import sys
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
ZIP_PATH = ROOT / "public" / "downloads" / "shipfast-week2.zip"
JSON_PATH = ROOT / "public" / "projects" / "shipfast-week2.json"
ZIP_ROOT = "ShipFast_Week2"
STAMP = (2026, 12, 14, 0, 0, 0)

# The kit's files; data/events/*.jsonl are added from the folder.
KIT = ["README.md", "TASKS.md", "DATASET.md", "requirements.txt", "docker-compose.yml", ".gitignore",
       "shipfast/__init__.py", "shipfast/parsing.py", "shipfast/cleaning.py", "shipfast/events.py",
       "shipfast/api.py", "shipfast/report.py", "shipfast/load.py", "shipfast/main.py",
       "tests/test_examples.py", "mock_api/server.py", "mock_api/customers.json",
       "data/shipments.csv", "data/carriers.json", "data/cities.json"]
GIVEN = {"load_reference", "read_shipments", "__init__"}  # written by the course, not by the learner
GIVEN_CLASSES = {"ApiError"}

# Which sections describe each task: (file, heading prefix). Each must match exactly one heading.
INTRO = ("DATASET.md", "ShipFast dataset and business rules")
PLAN = {
    "overview": [("README.md", "The story"), ("README.md", "What you'll practise"), ("TASKS.md", "Week 2 tasks"),
                 ("README.md", "Suggested plan"), ("README.md", "What's in this folder")],
    "setup": [("README.md", "Setup"), ("README.md", "What's in this folder")],
    "t1": [("TASKS.md", "T1–T3"), INTRO, ("DATASET.md", "Money")],
    "t2": [("TASKS.md", "T1–T3"), INTRO, ("DATASET.md", "Datetimes"), ("DATASET.md", "Dates")],
    "t3": [("TASKS.md", "T1–T3"), INTRO, ("DATASET.md", "Weight"), ("DATASET.md", "Phone")],
    "t4": [("TASKS.md", "T4 ·"), INTRO, ("DATASET.md", "1. "), ("DATASET.md", "2. ")],
    "t5": [("TASKS.md", "T5 ·"), INTRO, ("DATASET.md", "3. ")],
    "t6": [("TASKS.md", "T6 ·")],
    "t7": [("TASKS.md", "T7 ·"), ("DATASET.md", "4. ")],
    "t8": [("TASKS.md", "T8 ·")],
    "t9": [("TASKS.md", "T9 ·")],
    "t10": [("TASKS.md", "T10 ·")],
    "submit": [("README.md", "How you are graded"), ("README.md", "How to submit"), ("README.md", "Rules")],
}
# The stub each task fills in: (file, functions or None for the whole file).
STUBS = {
    "setup": ("tests/test_examples.py", None),
    "t1": ("shipfast/parsing.py", ["parse_amount"]),
    "t2": ("shipfast/parsing.py", ["parse_datetime", "parse_date"]),
    "t3": ("shipfast/parsing.py", ["normalize_phone", "parse_weight"]),
    "t4": ("shipfast/cleaning.py", None),
    "t5": ("shipfast/events.py", ["read_events"]),
    "t6": ("shipfast/events.py", ["delivery_metrics"]),
    "t7": ("shipfast/api.py", None),
    "t8": ("shipfast/report.py", None),
    "t9": ("shipfast/load.py", None),
    "t10": ("shipfast/main.py", None),
}


def fail(message: str) -> None:
    sys.exit(f"build_shipfast_kit: {message}")


def sections(path: pathlib.Path) -> list[dict]:
    """Split markdown into sections at every heading (outside code fences); body excludes the heading."""
    out, fence = [], False
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.lstrip().startswith("```"):
            fence = not fence
        heading = None if fence else re.match(r"^(#{1,6})\s+(.*)$", line)
        if heading:
            out.append({"source": path.name, "level": len(heading[1]), "title": heading[2].strip(), "lines": []})
        elif out:
            out[-1]["lines"].append(line)
    for s in out:
        body = [l for l in s.pop("lines") if l.strip() != "---"]
        s["markdown"] = "\n".join(body).strip()
    return out


def raises_not_implemented(node: ast.AST) -> bool:
    for n in ast.walk(node):
        if isinstance(n, ast.Raise) and n.exc is not None:
            target = n.exc.func if isinstance(n.exc, ast.Call) else n.exc
            if isinstance(target, ast.Name) and target.id == "NotImplementedError":
                return True
    return False


def check_untouched(src: pathlib.Path) -> None:
    """Refuse to package if any learner function has code instead of `raise NotImplementedError`."""
    for rel in KIT:
        if not rel.startswith("shipfast/"):
            continue
        tree = ast.parse((src / rel).read_text(encoding="utf-8"))
        for cls in [n for n in tree.body if isinstance(n, ast.ClassDef)]:
            if cls.name in GIVEN_CLASSES:
                continue
            for fn in [n for n in cls.body if isinstance(n, ast.FunctionDef)]:
                if not raises_not_implemented(fn):
                    fail(f"{rel}: {cls.name}.{fn.name} is no longer a stub. Package only the untouched kit.")
        for fn in [n for n in tree.body if isinstance(n, ast.FunctionDef)]:
            if fn.name not in GIVEN and not raises_not_implemented(fn):
                fail(f"{rel}: {fn.name} is no longer a stub. Package only the untouched kit.")


def stub(src: pathlib.Path, rel: str, names: list[str] | None) -> str:
    text = (src / rel).read_text(encoding="utf-8")
    if names is None:
        return text.strip()
    tree = ast.parse(text)
    found = {n.name: ast.get_source_segment(text, n) for n in tree.body if isinstance(n, ast.FunctionDef)}
    missing = [n for n in names if n not in found]
    if missing:
        fail(f"{rel}: no function {', '.join(missing)}")
    return "\n\n\n".join(found[n] for n in names)


def main() -> None:
    if len(sys.argv) != 2:
        fail(__doc__.strip().splitlines()[2].strip())
    src = pathlib.Path(sys.argv[1]).expanduser().resolve()
    missing = [rel for rel in KIT if not (src / rel).is_file()]
    if missing:
        fail(f"not the ShipFast Week 2 kit (missing {', '.join(missing)})")
    check_untouched(src)
    events = sorted(p.relative_to(src).as_posix() for p in (src / "data" / "events").glob("*.jsonl"))
    if not events:
        fail("no data/events/*.jsonl files")
    files = sorted(KIT + events)

    ZIP_PATH.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel in files:
            info = zipfile.ZipInfo(f"{ZIP_ROOT}/{rel}", date_time=STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, (src / rel).read_bytes())
    with zipfile.ZipFile(ZIP_PATH) as z:
        bad = z.testzip()
        if bad:
            fail(f"zip check failed at {bad}")
        if sorted(n.removeprefix(ZIP_ROOT + "/") for n in z.namelist()) != files:
            fail("zip contents differ from the kit list")

    docs = {name: sections(src / name) for name in ("README.md", "TASKS.md", "DATASET.md")}

    def pick(name: str, prefix: str) -> dict:
        hits = [s for s in docs[name] if s["title"].startswith(prefix)]
        if len(hits) != 1:
            fail(f"{name}: {len(hits)} headings start with {prefix!r}")
        return {k: hits[0][k] for k in ("source", "title", "markdown")}

    parts = {key: [pick(*sel) for sel in plan] for key, plan in PLAN.items()}
    for key, (rel, names) in STUBS.items():
        parts[key].append({"source": rel, "title": "The stub you fill in", "code": stub(src, rel, names)})

    data = {
        "project": "shipfast-week2",
        "note": "Built by scripts/build_shipfast_kit.py from the ShipFast Week 2 starter kit; text is verbatim.",
        "zip": {"url": "/downloads/shipfast-week2.zip", "bytes": ZIP_PATH.stat().st_size,
                "sha256": hashlib.sha256(ZIP_PATH.read_bytes()).hexdigest(), "folder": ZIP_ROOT, "files": files},
        "overview": parts.pop("overview"),
        "tasks": parts,
        "docs": [{"id": name.split(".")[0].lower(), "title": name, "markdown": (src / name).read_text(encoding="utf-8")}
                 for name in ("README.md", "DATASET.md", "TASKS.md")],
        "files": {rel: (src / rel).read_text(encoding="utf-8") for rel in KIT
                  if rel.startswith("shipfast/") or rel.startswith("tests/")},
    }
    JSON_PATH.parent.mkdir(parents=True, exist_ok=True)
    JSON_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{ZIP_PATH.relative_to(ROOT)}: {len(files)} files, {ZIP_PATH.stat().st_size / 1e6:.1f} MB")
    print(f"{JSON_PATH.relative_to(ROOT)}: {len(data['tasks'])} tasks")


if __name__ == "__main__":
    main()
