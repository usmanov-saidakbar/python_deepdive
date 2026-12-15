"""In-browser support for the ShipFast Week 2 problem set (runs in Pyodide, next to the unzipped kit).

- A stand-in for `requests`: calls go to the kit's own mock partner API (mock_api/server.py,
  unchanged) inside this process, or to a scripted server in the T7 checks.
- A stand-in for `psycopg`: there is no PostgreSQL server in a browser, so T9 runs on your computer.
- The checks for each task. They come from the public tests, the examples and rules in
  DATASET.md and TASKS.md, and the numbers TASKS.md gives for the public data. They are practice
  checks: the mentor grades with many more hidden tests on a different dataset.

    import _lms_harness; _lms_harness.run("t1")   ->  JSON: [{"name", "ok", "message", "ms"}, ...]
"""
from __future__ import annotations

import datetime as dt
import gc
import importlib
import json
import math
import os
import pathlib
import shutil
import sys
import tempfile
import time
import traceback
import types
import urllib.parse
from decimal import Decimal

KIT = pathlib.Path(__file__).resolve().parent
TZ = dt.timedelta(hours=5)
if str(KIT) not in sys.path:
    sys.path.insert(0, str(KIT))


# ------------------------------------------------------------------ requests stand-in
class _CaseInsensitive(dict):
    def __init__(self, data=None):
        super().__init__()
        for k, v in dict(data or {}).items():
            self[k] = v

    def __setitem__(self, key, value):
        super().__setitem__(str(key).lower(), value)

    def __getitem__(self, key):
        return super().__getitem__(str(key).lower())

    def get(self, key, default=None):
        return super().get(str(key).lower(), default)

    def __contains__(self, key):
        return super().__contains__(str(key).lower())


def _make_requests():
    req = types.ModuleType("requests")
    exc = types.ModuleType("requests.exceptions")

    class RequestException(IOError):
        def __init__(self, *args, response=None, request=None, **kwargs):
            super().__init__(*args)
            self.response, self.request = response, request

    class ConnectionError(RequestException): pass  # noqa: A001,E701
    class HTTPError(RequestException): pass  # noqa: E701
    class Timeout(RequestException): pass  # noqa: E701
    class ConnectTimeout(ConnectionError, Timeout): pass  # noqa: E701
    class ReadTimeout(Timeout): pass  # noqa: E701
    class JSONDecodeError(RequestException, ValueError): pass  # noqa: E701

    for cls in (RequestException, ConnectionError, HTTPError, Timeout, ConnectTimeout, ReadTimeout, JSONDecodeError):
        cls.__module__ = "requests.exceptions"
        setattr(exc, cls.__name__, cls)
        setattr(req, cls.__name__, cls)

    class Response:
        def __init__(self, status, body, headers, url):
            self.status_code, self.url = status, url
            self.text = body if isinstance(body, str) else json.dumps(body)
            self.content = self.text.encode()
            self.headers = _CaseInsensitive({"Content-Type": "application/json", **(headers or {})})
            self.reason = {200: "OK", 400: "Bad Request", 401: "Unauthorized", 404: "Not Found", 429: "Too Many Requests",
                           500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout"}.get(status, "")
            self.ok = status < 400

        def json(self, **kwargs):
            try:
                return json.loads(self.text, **kwargs)
            except ValueError as error:
                raise JSONDecodeError(str(error), response=self) from error

        def raise_for_status(self):
            if self.status_code >= 400:
                raise HTTPError(f"{self.status_code} {self.reason} for url: {self.url}", response=self)

        def __repr__(self):
            return f"<Response [{self.status_code}]>"

    def request(method, url, params=None, headers=None, timeout=None, **kwargs):
        split = urllib.parse.urlsplit(url)
        query = urllib.parse.parse_qsl(split.query) + [(k, str(v)) for k, v in dict(params or {}).items() if v is not None]
        return SERVER.handle(method.upper(), split.path or "/", dict(query), _CaseInsensitive(headers), timeout, url)

    def get(url, params=None, **kwargs):
        return request("GET", url, params=params, **kwargs)

    class Session:
        def __init__(self):
            self.headers, self.params = _CaseInsensitive(), {}

        def request(self, method, url, params=None, headers=None, timeout=None, **kwargs):
            return request(method, url, params={**self.params, **dict(params or {})},
                           headers={**self.headers, **dict(headers or {})}, timeout=timeout)

        def get(self, url, **kwargs):
            return self.request("GET", url, **kwargs)

        def mount(self, *args, **kwargs):
            pass

        def close(self):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            self.close()

    req.exceptions, req.Response, req.Session, req.session = exc, Response, Session, Session
    req.request, req.get, req.__version__ = request, get, "browser stand-in"
    return req, exc


class _Slow(Exception):
    pass


class MockApi:
    """mock_api/server.py from the kit, answering in this process instead of over a socket."""

    def __init__(self, flaky=True, key="dev-key"):
        server = importlib.import_module("mock_api.server")
        customers = json.loads((KIT / "mock_api" / "customers.json").read_text(encoding="utf-8"))
        self.server, self.state = server, server.State(customers, key, flaky, 5.0)
        self.handler = server.make_handler(self.state)
        self.log = []

    def handle(self, method, path, query, headers, timeout, url):
        full = path + ("?" + urllib.parse.urlencode(query) if query else "")
        self.log.append(full)
        out = {}
        h = self.handler.__new__(self.handler)
        h.path, h.headers, h.command = full, headers, method
        h.send = lambda status, body, extra=None: out.update(status=status, body=body, headers=dict(extra or {}))

        class SlowClock:  # the handler's time.sleep(slow_seconds): slower than the client's timeout?
            @staticmethod
            def sleep(seconds):
                raise _Slow()

        real, self.server.time = self.server.time, SlowClock
        try:
            h.do_GET()
        except _Slow:
            if timeout is None or timeout < self.state.slow_seconds:
                raise requests.exceptions.ReadTimeout(f"Read timed out. (read timeout={timeout})")
            h.do_GET()  # waited long enough: the answer arrives
        finally:
            self.server.time = real
        return requests.Response(out["status"], out["body"], out["headers"], url)


class ScriptedServer:
    """T7 checks: answers in a fixed order and records every request."""

    def __init__(self, answers):
        self.answers, self.log = list(answers), []

    def handle(self, method, path, query, headers, timeout, url):
        self.log.append({"method": method, "path": path, "query": query, "headers": headers, "timeout": timeout, "url": url})
        if not self.answers:
            raise AssertionError(f"the check expected fewer requests; this one was not: {method} {url}")
        answer = self.answers.pop(0)
        if callable(answer):
            answer = answer(path, query)
        if answer == "timeout":
            raise requests.exceptions.ReadTimeout("Read timed out.")
        if answer == "connection":
            raise requests.exceptions.ConnectionError("Connection refused.")
        status, body, extra = (answer + ({},))[:3] if isinstance(answer, tuple) else (answer, {}, {})
        return requests.Response(status, body, extra, url)


requests, _ = _make_requests()
sys.modules["requests"], sys.modules["requests.exceptions"] = requests, requests.exceptions
SERVER = None

psycopg = types.ModuleType("psycopg")


def _no_database(*args, **kwargs):
    raise RuntimeError("There is no PostgreSQL server in the browser. Run T9 on your computer: docker compose up -d")


psycopg.connect, psycopg.Error = _no_database, Exception
sys.modules.setdefault("psycopg", psycopg)

# time.sleep inside your code: recorded, never waited on (T7 asks for self.sleep instead).
DIRECT_SLEEPS = []
time.sleep = lambda seconds: DIRECT_SLEEPS.append(seconds)


def fresh(name):
    """Import shipfast.<name> again, so the code you just edited runs."""
    for mod in [m for m in sys.modules if m == "shipfast" or m.startswith("shipfast.")]:
        del sys.modules[mod]
    importlib.invalidate_caches()
    return importlib.import_module("shipfast." + name)


# ------------------------------------------------------------------ check helpers
class Fail(AssertionError):
    pass


def show(value):
    if isinstance(value, float) and math.isnan(value):
        return "NaN"
    return repr(value)


def missing(value):
    try:
        import pandas as pd
        return value is None or bool(pd.isna(value))
    except (TypeError, ValueError, ImportError):
        return value is None


def outcome(fn, *args):
    try:
        return "value", fn(*args)
    except NotImplementedError:
        raise
    except Exception as error:  # noqa: BLE001
        return "error", error


def values(fn, name, cases, same):
    """cases: (input, expected). expected: a value, None, or ValueError."""
    wrong = []
    for given, want in cases:
        kind, got = outcome(fn, given)
        if want is ValueError:
            if kind != "error" or not isinstance(got, ValueError):
                wrong.append(f"{name}({given!r}) should raise ValueError, but {'returned ' + show(got) if kind == 'value' else 'raised ' + type(got).__name__}")
        elif want is None:
            if kind == "error":
                wrong.append(f"{name}({given!r}) should return None, but raised {type(got).__name__}: {got}")
            elif got is not None:
                wrong.append(f"{name}({given!r}) should return None, but returned {show(got)}")
        elif kind == "error":
            wrong.append(f"{name}({given!r}) should return {show(want)}, but raised {type(got).__name__}: {got}")
        elif not same(got, want):
            wrong.append(f"{name}({given!r}) returned {show(got)}, expected {show(want)}")
    if wrong:
        raise Fail(f"{len(wrong)} of {len(cases)} cases are wrong:\n" + "\n".join(wrong[:8]) + ("\n…" if len(wrong) > 8 else ""))
    return f"all {len(cases)} cases right"


def money(got, want):
    return isinstance(got, Decimal) and got == Decimal(want) and got.as_tuple().exponent == -2


def exact_type(kind):
    return lambda got, want: type(got) is kind and got == want


def public_test(name):
    for mod in [m for m in sys.modules if m.startswith("tests")]:
        del sys.modules[mod]
    fresh("parsing")
    try:
        getattr(importlib.import_module("tests.test_examples"), name)()
    except AssertionError as error:
        line = [f for f in traceback.extract_tb(error.__traceback__) if f.filename.endswith("test_examples.py")][-1].line
        raise Fail(f"tests/test_examples.py::{name} failed at:\n    {line}") from None
    return f"tests/test_examples.py::{name} passed"


def frame(df, columns, what):
    import pandas as pd
    if not isinstance(df, pd.DataFrame):
        raise Fail(f"{what} should be a pandas DataFrame, got {type(df).__name__}")
    if list(df.columns) != columns:
        raise Fail(f"{what} columns are {list(df.columns)}\nexpected exactly {columns}")


def records(df):
    return [{k: (None if missing(v) else v) for k, v in row.items()} for row in df.to_dict("records")]


def naive(value):
    return isinstance(value, dt.datetime) and value.tzinfo is None


# ------------------------------------------------------------------ T1–T3
def t1_public():
    return public_test("test_amount")


def t1_rules():
    p = fresh("parsing").parse_amount
    return values(p, "parse_amount", [(given, Decimal(want)) for given, want in [
        ("1 250,50", "1250.50"), ("$12.50", "12.50"), ("125 000", "125000.00"), ("1,250.50", "1250.50"),
        ("1.250,50", "1250.50"), ("12,50", "12.50"), ("12,5", "12.50"), ("125,000", "125000.00"),
        ("1.250.000", "1250000.00"), ("98 000 so'm", "98000.00"), ("5 000 UZS", "5000.00"), ("usd 7", "7.00"),
        ("-12.50", "-12.50"), ("1 250,50", "1250.50"), ("1 250", "1250.00"), ("2 000", "2000.00"),
        (7, "7.00"), (Decimal("3.5"), "3.50"),
    ]], money)


def t1_empty_and_invalid():
    p = fresh("parsing").parse_amount
    return values(p, "parse_amount", [
        (None, None), ("", None), ("   ", None), ("-", None), ("n/a", None), ("NA", None), ("null", None),
        ("None", None), ("N/A", None),
        ("abc", ValueError), ("1.2.3", ValueError), ("12,34,567", ValueError), ("1.250,505", ValueError),
        ("1250.505", ValueError),
    ], money)


def t2_public():
    return public_test("test_datetime")


def t2_datetimes():
    p = fresh("parsing").parse_datetime
    epoch = 1762161725
    from_epoch = dt.datetime(1970, 1, 1) + dt.timedelta(seconds=epoch) + TZ
    cases = [
        ("2026-11-03 14:22", dt.datetime(2026, 11, 3, 14, 22)), ("2026-11-03T14:22:05", dt.datetime(2026, 11, 3, 14, 22, 5)),
        ("03.11.2026 14:22", dt.datetime(2026, 11, 3, 14, 22)), ("03.11.2026 14:22:05", dt.datetime(2026, 11, 3, 14, 22, 5)),
        ("11/03/2026 14:22", dt.datetime(2026, 11, 3, 14, 22)), ("2026-11-03T09:22:05Z", dt.datetime(2026, 11, 3, 14, 22, 5)),
        ("2026-11-03T12:22:05+03:00", dt.datetime(2026, 11, 3, 14, 22, 5)), ("  2026-11-03 14:22  ", dt.datetime(2026, 11, 3, 14, 22)),
        (str(epoch), from_epoch),
        (None, None), ("", None), ("   ", None),
        ("31.11.2026 10:00", ValueError), ("2026-11-03", ValueError), ("hello", ValueError), ("2026-13-01 10:00", ValueError),
        ("12345678", ValueError), ("123456789012", ValueError),
    ]
    return values(p, "parse_datetime", cases, lambda got, want: naive(got) and got == want)


def t2_dates():
    p = fresh("parsing").parse_date
    day = dt.date(2026, 11, 5)
    return values(p, "parse_date", [
        ("2026-11-05", day), ("05.11.2026", day), ("11/05/2026", day), (None, None), ("", None),
        ("2026-02-30", ValueError), ("5 Nov 2026", ValueError), ("2026-11-05 10:00", ValueError),
    ], exact_type(dt.date))


def t3_public():
    return public_test("test_phone_and_weight")


def t3_phones():
    p = fresh("parsing").normalize_phone
    n = "+998901234567"
    return values(p, "normalize_phone", [
        ("+998 90 123 45 67", n), ("90-123-45-67", n), ("8 90 123-45-67", n), ("998901234567", n), ("(90) 123 45 67", n),
        ("n/a", None), ("12345", None), ("+7 701 123 45 67", None), ("", None), (None, None),
    ], lambda got, want: got == want)


def t3_weights():
    p = fresh("parsing").parse_weight
    return values(p, "parse_weight", [
        ("1.5", 1.5), ("1,5", 1.5), ("2.25 kg", 2.25), ("1500g", 1.5), ("0.7KG", 0.7), ("750 g", 0.75), ("2", 2.0),
        ("1234g", 1.234), ("", None), (None, None), ("abc", ValueError), ("1.5 lbs", ValueError), ("kg", ValueError),
    ], lambda got, want: isinstance(got, float) and abs(got - want) < 1e-9)


# ------------------------------------------------------------------ T4
REASONS = {"MISSING_ID", "BAD_DATE", "BAD_WEIGHT", "BAD_COST", "UNKNOWN_CARRIER", "UNKNOWN_CITY", "BAD_STATUS"}


RUN_CACHE = {}


def _clean_public():
    """clean_shipments on data/shipments.csv, once per run (two T4 checks use it)."""
    if "clean" not in RUN_CACHE:
        cleaning = fresh("cleaning")
        carriers, cities = cleaning.load_reference("data")
        raw = cleaning.read_shipments("data/shipments.csv")
        clean, rejects = cleaning.clean_shipments(raw, carriers, cities)
        RUN_CACHE["clean"] = cleaning, raw, clean, rejects
    return RUN_CACHE["clean"]


def t4_rules():
    import pandas as pd
    cleaning = fresh("cleaning")
    carriers, cities = cleaning.load_reference("data")
    code = carriers[0]["code"]
    good = dict(shipment_id="SF-1", customer_phone="90-123-45-67", carrier_code=f" {code.lower()} ", origin_city=" toshkent ",
                dest_city="Bukhara", created_at="2026-11-01 10:00", promised_date="03.11.2026", weight_kg="1,5", cost="125 000",
                currency=" uzs ", status=" In-Transit ", updated_at="2026-11-01 10:00:00")
    rows = [
        {**good, "shipment_id": "  "},                                                        # 1 MISSING_ID
        {**good},                                                                             # 2 SF-1, older version
        {**good, "weight_kg": "0", "updated_at": "2026-11-02 10:00:00"},                      # 3 SF-1 latest: BAD_WEIGHT
        {**good, "shipment_id": "SF-2", "cost": "abc", "updated_at": "2026-11-01 09:00:00"},  # 4 SF-2, loses the tie
        {**good, "shipment_id": "SF-2", "updated_at": "2026-11-01 09:00:00"},                 # 5 SF-2, later row wins
        {**good, "shipment_id": " SF-3 ", "carrier_code": "XXX"},                             # 6 UNKNOWN_CARRIER
        {**good, "shipment_id": "SF-4", "created_at": "31.11.2026 10:00", "weight_kg": "abc"},  # 7 BAD_DATE comes first
        {**good, "shipment_id": "SF-5", "dest_city": "Atlantis"},                             # 8 UNKNOWN_CITY
        {**good, "shipment_id": "SF-6", "status": "shipped"},                                 # 9 BAD_STATUS
        {**good, "shipment_id": "SF-7", "customer_phone": "n/a", "promised_date": "", "status": "Canceled",
         "origin_city": "ТАШКЕНТ"},                                                           # 10 clean
        {**good, "shipment_id": "SF-8", "cost": "-5"},                                        # 11 BAD_COST
    ]
    raw = pd.DataFrame(rows, columns=list(good), dtype=str)
    clean, rejects = cleaning.clean_shipments(raw, carriers, cities)
    frame(clean, cleaning.CLEAN_COLUMNS, "clean")
    frame(rejects, ["row", "shipment_id", "reason"], "rejects")
    got = [(int(r["row"]), r["shipment_id"], r["reason"]) for r in records(rejects)]
    want = [(1, "", "MISSING_ID"), (3, "SF-1", "BAD_WEIGHT"), (6, "SF-3", "UNKNOWN_CARRIER"), (7, "SF-4", "BAD_DATE"),
            (8, "SF-5", "UNKNOWN_CITY"), (9, "SF-6", "BAD_STATUS"), (11, "SF-8", "BAD_COST")]
    if got != want:
        raise Fail(f"rejects on an 11-row example:\n got      {got}\n expected {want}")
    rows_out = records(clean)
    if [r["shipment_id"] for r in rows_out] != ["SF-2", "SF-7"]:
        raise Fail(f"clean shipment_id on the same example: {[r['shipment_id'] for r in rows_out]}, expected ['SF-2', 'SF-7']")
    sf2, sf7 = rows_out
    want2 = {"customer_phone": "+998901234567", "carrier_code": code, "origin_city": "Tashkent", "dest_city": "Bukhara",
             "created_at": dt.datetime(2026, 11, 1, 10, 0), "promised_date": dt.date(2026, 11, 3), "weight_kg": 1.5,
             "cost": Decimal("125000.00"), "currency": "UZS", "status": "in_transit", "updated_at": dt.datetime(2026, 11, 1, 9, 0)}
    bad = [f"{k}: got {show(sf2[k])}, expected {show(v)}" for k, v in want2.items() if not (sf2[k] == v)]
    want7 = {"customer_phone": None, "promised_date": None, "status": "cancelled", "origin_city": "Tashkent"}
    bad += [f"SF-7 {k}: got {show(sf7[k])}, expected {show(v)}" for k, v in want7.items() if not (sf7[k] == v or (v is None and missing(sf7[k])))]
    if bad:
        raise Fail("wrong values in clean (SF-2 is kept from row 5):\n" + "\n".join(bad))
    return "an 11-row example: every reject reason, its order, the latest version, ties, trimming and normalisation"


def t4_public():
    cleaning, raw, clean, rejects = _clean_public()
    frame(clean, cleaning.CLEAN_COLUMNS, "clean")
    frame(rejects, ["row", "shipment_id", "reason"], "rejects")
    by_reason = rejects["reason"].value_counts().to_dict()
    got = {"rows_read": len(raw), "clean": len(clean), "rejected": len(rejects), "BAD_COST": by_reason.get("BAD_COST", 0)}
    want = {"rows_read": 35680, "clean": 28068, "rejected": 1970, "BAD_COST": 257}
    if got != want:
        raise Fail(f"on data/shipments.csv: {got}\nTASKS.md (T10, check yourself) expects {want}")
    return f"28,068 clean and 1,970 rejected, as TASKS.md says · rejects by reason: {dict(sorted(by_reason.items()))}"


def t4_shape():
    cleaning, raw, clean, rejects = _clean_public()
    ids = list(clean["shipment_id"])
    if ids != sorted(ids) or len(set(ids)) != len(ids):
        raise Fail("clean must be sorted by shipment_id, with one row per shipment")
    rows = list(rejects["row"])
    if rows != sorted(rows) or not all(isinstance(r, int) or hasattr(r, "__index__") for r in rows):
        raise Fail("rejects must be sorted by row, and row must be an int")
    if set(rejects["reason"]) - REASONS:
        raise Fail(f"unknown reasons: {sorted(set(rejects['reason']) - REASONS)}")
    first = records(clean.head(200))
    checks = [("created_at", lambda v: naive(v)), ("updated_at", lambda v: naive(v)),
              ("promised_date", lambda v: v is None or (isinstance(v, dt.date) and not isinstance(v, dt.datetime))),
              ("weight_kg", lambda v: isinstance(v, float)), ("cost", lambda v: isinstance(v, Decimal)),
              ("status", lambda v: v in {"created", "in_transit", "delivered", "cancelled", "lost"}),
              ("carrier_code", lambda v: isinstance(v, str) and v == v.upper() == v.strip()),
              ("currency", lambda v: isinstance(v, str) and v == v.upper() == v.strip())]
    for col, ok in checks:
        bad = [r[col] for r in first if not ok(r[col])]
        if bad:
            raise Fail(f"clean.{col} has a value of the wrong type or form: {show(bad[0])} ({type(bad[0]).__name__})")
    return "sorted, one row per shipment, and every column has the type TASKS.md asks for"


# ------------------------------------------------------------------ T5–T6
EVENT_COLUMNS = ["event_id", "shipment_id", "type", "ts"]


def t5_rules():
    events = fresh("events")
    folder = pathlib.Path(tempfile.mkdtemp())
    try:
        e = lambda i, s, t, ts: json.dumps({"event_id": i, "shipment_id": s, "type": t, "ts": ts})  # noqa: E731
        (folder / "2026-01-01.jsonl").write_text("\n".join([
            e("E1", "SF-1", "picked_up", "2026-01-01T10:00:00+03:00"),
            "",
            '{"event_id": "E9", "shipment_id": "SF-9", "type": "deliv',
            "[1, 2]",
            json.dumps({"event_id": "E3", "shipment_id": "SF-3", "type": "delivered"}),
            e("E4", "", "delivered", "2026-01-01T11:00:00Z"),
            e("E5", "SF-5", "delivered", "not-a-time"),
            e("E1", "SF-1", "picked_up", "2026-01-01T10:00:00+03:00"),
        ]) + "\n", encoding="utf-8")
        (folder / "2026-01-02.jsonl").write_text("\n".join([
            e("E1", "SF-1", "delivered", "2026-01-02T09:00:00+05:00"),
            "   ",
            e("E2", "SF-2", "delivered", "2026-01-01T05:00:00Z"),
        ]) + "\n", encoding="utf-8")
        (folder / "notes.txt").write_text(e("E7", "SF-7", "delivered", "2026-01-01T05:00:00Z"), encoding="utf-8")
        df, stats = events.read_events(str(folder))
    finally:
        shutil.rmtree(folder, ignore_errors=True)
    frame(df, EVENT_COLUMNS, "events")
    want_stats = {"files": 2, "lines": 9, "bad_lines": 5, "duplicates": 2, "events": 2}
    if stats != want_stats:
        raise Fail(f"stats on a 2-file example: {stats}\nexpected {want_stats}")
    got = [(r["event_id"], r["ts"]) for r in records(df)]
    want = [("E2", dt.datetime(2026, 1, 1, 10, 0)), ("E1", dt.datetime(2026, 1, 1, 12, 0))]
    if got != want or not all(naive(ts) for _, ts in got):
        raise Fail(f"events on the same example: {got}\nexpected {want} (naive Tashkent time, sorted by ts then event_id)")
    return "blank lines, the 4 kinds of bad line, duplicates across files, time zones, sorting and other files"


def t5_public():
    events = fresh("events")
    df, stats = events.read_events("data/events")
    frame(df, EVENT_COLUMNS, "events")
    if set(stats) != {"files", "lines", "bad_lines", "duplicates", "events"}:
        raise Fail(f"stats keys are {sorted(stats)}; expected exactly files, lines, bad_lines, duplicates, events")
    files = len(list(pathlib.Path("data/events").glob("*.jsonl")))
    problems = []
    if stats["files"] != files:
        problems.append(f"files is {stats['files']}, but data/events has {files} .jsonl files")
    if stats["events"] != len(df):
        problems.append(f"events is {stats['events']}, but the DataFrame has {len(df)} rows")
    if stats["lines"] != stats["bad_lines"] + stats["duplicates"] + stats["events"]:
        problems.append("every non-blank line is bad, a duplicate or an event: lines must equal their sum")
    if df["event_id"].duplicated().any():
        problems.append("event_id must be unique")
    key = list(zip(df["ts"], df["event_id"]))
    if key != sorted(key):
        problems.append("events must be sorted by ts, then event_id")
    if not all(naive(v) for v in df["ts"].head(500)):
        problems.append("ts must be a naive datetime")
    if problems:
        raise Fail("\n".join(problems))
    return f"data/events: {stats}"


METRIC_COLUMNS = ["shipment_id", "delivered_at", "transit_hours", "on_time"]


def t6_rules():
    import pandas as pd
    cleaning, events = fresh("cleaning"), fresh("events")
    D = dt.datetime
    base = dict(customer_phone=None, carrier_code="SWF", origin_city="Tashkent", dest_city="Bukhara", weight_kg=1.0,
                cost=Decimal("1000.00"), currency="UZS", updated_at=D(2026, 11, 1, 10))
    clean = pd.DataFrame([
        {**base, "shipment_id": "A", "created_at": D(2026, 11, 1, 10), "promised_date": dt.date(2026, 11, 3), "status": "delivered"},
        {**base, "shipment_id": "B", "created_at": D(2026, 11, 1, 10), "promised_date": dt.date(2026, 11, 3), "status": "cancelled"},
        {**base, "shipment_id": "C", "created_at": D(2026, 11, 1, 10), "promised_date": dt.date(2026, 11, 4), "status": "in_transit"},
        {**base, "shipment_id": "D", "created_at": D(2026, 11, 1, 10), "promised_date": dt.date(2026, 11, 3), "status": "created"},
        {**base, "shipment_id": "E", "created_at": D(2026, 11, 1, 10), "promised_date": None, "status": "delivered"},
    ], columns=cleaning.CLEAN_COLUMNS)
    ev = pd.DataFrame([
        ("E01", "A", "delivered", D(2026, 11, 1, 8)), ("E02", "A", "in_transit", D(2026, 11, 1, 12)),
        ("E03", "A", "delivered", D(2026, 11, 2, 15)), ("E04", "A", "delivered", D(2026, 11, 2, 12)),
        ("E05", "B", "delivered", D(2026, 11, 2, 10)), ("E06", "C", "delivered", D(2026, 11, 5, 9, 30)),
        ("E07", "E", "delivered", D(2026, 11, 1, 10)), ("E08", "Z", "delivered", D(2026, 11, 1, 11)),
    ], columns=EVENT_COLUMNS).sort_values(["ts", "event_id"]).reset_index(drop=True)
    out = events.delivery_metrics(clean, ev)
    frame(out, METRIC_COLUMNS, "delivery_metrics")
    want = [("A", D(2026, 11, 2, 12), 26.0, True), ("B", None, None, None), ("C", D(2026, 11, 5, 9, 30), 95.5, False),
            ("D", None, None, None), ("E", D(2026, 11, 1, 10), 0.0, None)]
    got = [(r["shipment_id"], r["delivered_at"], r["transit_hours"], r["on_time"]) for r in records(out)]

    def same(g, w):
        return g[0] == w[0] and (g[1] == w[1] or (w[1] is None and g[1] is None)) and \
            (g[2] == w[2] if w[2] is not None else g[2] is None) and (bool(g[3]) == w[3] if w[3] is not None else g[3] is None)
    bad = [f"{w[0]}: got {g[1:]}, expected {w[1:]}" for g, w in zip(got, want) if not same(g, w)]
    if len(got) != len(want) or bad:
        raise Fail("on a 5-shipment example (A: an event before creation and two deliveries; B: cancelled; C: still in_transit "
                   "but delivered late; D: no events; E: delivered at creation, no promised date):\n" + "\n".join(bad or [f"{len(got)} rows, expected 5"]))
    return "earliest valid delivery, events before creation, cancelled, late, missing promised date, rounding"


# ------------------------------------------------------------------ T7
def _client(answers, **kwargs):
    global SERVER
    api = fresh("api")
    SERVER = ScriptedServer(answers)
    sleeps = []
    DIRECT_SLEEPS.clear()
    options = {"timeout": 2.0, "max_retries": 4, "backoff": 0.5, **kwargs}
    return api, api.ApiClient("http://api.test", "k-123", sleep=sleeps.append, **options), sleeps


RATES = {"date": "2026-11-09", "base": "USD", "rates": {"USD": 1.0, "UZS": 12791.3, "KZT": 512.9}}


def _raises(api, fn, status, any_status=False):
    try:
        fn()
    except api.ApiError as error:
        if not any_status and error.status != status:
            raise Fail(f"ApiError.status is {show(error.status)}, expected {show(status)}")
        return
    except NotImplementedError:
        raise
    except Exception as error:  # noqa: BLE001
        raise Fail(f"expected ApiError({status}), but {type(error).__name__} was raised: {error}")
    raise Fail(f"expected ApiError({status}), but nothing was raised")


def _no_direct_sleep():
    if DIRECT_SLEEPS:
        raise Fail(f"your code called time.sleep({DIRECT_SLEEPS[0]}): always wait with self.sleep, the tests replace it")


def t7_requests():
    api, client, sleeps = _client([(200, RATES)])
    body = client.get_json("/rates", params={"date": "2026-11-09"})
    r = SERVER.log[0]
    problems = []
    if body != RATES:
        problems.append(f"returned {show(body)}, expected the parsed JSON body")
    if r["url"].split("?")[0] != "http://api.test/rates":
        problems.append(f"requested {r['url']}, expected http://api.test/rates")
    if r["headers"].get("X-API-Key") != "k-123":
        problems.append("the X-API-Key header is missing or wrong")
    if r["timeout"] != 2.0:
        problems.append(f"timeout was {show(r['timeout'])}, expected 2.0 (the constructor's timeout)")
    if r["query"].get("date") != "2026-11-09":
        problems.append("the date parameter didn't reach the API")
    if problems:
        raise Fail("\n".join(problems))
    return "GET base_url + path with X-API-Key, the timeout and params; 200 returns the JSON"


def t7_retries():
    results = []
    for name, answers, want_sleeps in [
        ("503 then 200", [503, (200, RATES)], [0.5]),
        ("429 with Retry-After: 3, then 200", [(429, {}, {"Retry-After": "3"}), (200, RATES)], [3]),
        ("timeout then 200", ["timeout", (200, RATES)], [0.5]),
        ("connection error, 502, 504, then 200", ["connection", 502, 504, (200, RATES)], [0.5, 1.0, 2.0]),
    ]:
        api, client, sleeps = _client(answers)
        got = client.get_json("/rates")
        if got != RATES:
            raise Fail(f"{name}: returned {show(got)}, expected the JSON of the 200 answer")
        _no_direct_sleep()
        if [float(s) for s in sleeps] != [float(s) for s in want_sleeps]:
            raise Fail(f"{name}: waited {sleeps} with self.sleep, expected {want_sleeps}")
        _no_direct_sleep()
        results.append(name)
    return "retries with backoff * 2**k and Retry-After: " + "; ".join(results)


def t7_give_up():
    api, client, sleeps = _client([500] * 5)
    _raises(api, lambda: client.get_json("/rates"), 500)
    _no_direct_sleep()
    if len(SERVER.log) != 5 or [float(s) for s in sleeps] != [0.5, 1.0, 2.0, 4.0]:
        raise Fail(f"always 500 with max_retries=4: {len(SERVER.log)} requests and waits {sleeps}; expected 5 requests and [0.5, 1.0, 2.0, 4.0]")
    api, client, sleeps = _client(["timeout"] * 5)
    _raises(api, lambda: client.get_json("/rates"), None)
    api, client, sleeps = _client([503], max_retries=0)
    _raises(api, lambda: client.get_json("/rates"), 503)
    for status in (401, 404, 400):
        api, client, sleeps = _client([status])
        _raises(api, lambda: client.get_json("/rates"), status)
        if len(SERVER.log) != 1 or sleeps:
            raise Fail(f"{status} must raise ApiError({status}) at once: there were {len(SERVER.log)} requests")
    _no_direct_sleep()
    return "ApiError after max_retries + 1 requests (status 500, or None after timeouts); 401/404/400 at once"


def t7_rates():
    day = dt.date(2026, 11, 10)
    answer = lambda path, query: (200, {**RATES, "date": query.get("date")}) if query.get("date") == "2026-11-08" else (404, {"error": "no rates"})  # noqa: E731
    api, client, sleeps = _client([answer] * 12)
    try:
        rates = client.get_rates(day)
    except api.ApiError as error:
        raise Fail(f"404 on 10 and 9 November, rates on the 8th: get_rates raised {error} after asking for "
                   f"{[r['query'].get('date') for r in SERVER.log]}") from None
    asked = [r["query"].get("date") for r in SERVER.log]
    if asked != ["2026-11-10", "2026-11-09", "2026-11-08"] or rates != RATES["rates"]:
        raise Fail(f"404 on 10 and 9 November: asked for {asked} and returned {show(rates)}\nexpected to ask 2026-11-10, -09, -08 and return the rates dict")
    again = client.get_rates(day)
    if len(SERVER.log) != 3 or again != rates:
        raise Fail("asking for the same day again sent another request: get_rates must cache")
    if client.get_rate(day, "USD") != 1.0 or len(SERVER.log) != 3:
        raise Fail("get_rate(day, 'USD') must be 1.0 without a request")
    uzs = client.get_rate(day, "UZS")
    if not isinstance(uzs, float) or uzs != 12791.3:
        raise Fail(f"get_rate(day, 'UZS') returned {show(uzs)}, expected 12791.3 (a float)")
    api, client, sleeps = _client([(404, {"error": "no rates"})] * 12)
    _raises(api, lambda: client.get_rates(day), 404, any_status=True)
    asked = [dt.date.fromisoformat(r["query"]["date"]) for r in SERVER.log]
    if min(asked) < day - dt.timedelta(days=7) or len(asked) > 8:
        raise Fail(f"no rates anywhere: asked for {len(asked)} days back to {min(asked)}; go back at most 7 days")
    return "404 falls back day by day (at most 7 back), cache, USD = 1.0 without a request"


def t7_customers():
    pages = {1: ([{"id": 1}, {"id": 2}], 2), 2: ([{"id": 3}], 3), 3: ([{"id": 4}], None)}
    answer = lambda path, query: (200, {"items": pages[int(query.get("page", 1))][0], "page": int(query.get("page", 1)),  # noqa: E731
                                        "next_page": pages[int(query.get("page", 1))][1]})
    api, client, sleeps = _client([answer] * 3)
    got = client.get_all_customers()
    if got != [{"id": 1}, {"id": 2}, {"id": 3}, {"id": 4}]:
        raise Fail(f"3 pages: returned {show(got)}, expected the items of every page in order")
    return "follows next_page until null"


def t7_mock_api():
    global SERVER
    api = fresh("api")
    SERVER = MockApi(flaky=True)
    sleeps = []
    client = api.ApiClient("http://localhost:8000", "dev-key", sleep=sleeps.append)
    customers = client.get_all_customers()
    if len(customers) != 2500:
        raise Fail(f"the kit's mock API has 2,500 customers; got {len(customers)}")
    rate = client.get_rate(dt.date(2026, 11, 15), "UZS")  # a Sunday: falls back to Saturday
    return f"against the kit's mock API (fails on purpose at first): 2,500 customers, UZS rate on Sunday 15 Nov = {rate}, waits {sleeps}"


# ------------------------------------------------------------------ T8
def t8_rules():
    import pandas as pd
    cleaning, report = fresh("cleaning"), fresh("report")
    D = dt.datetime
    carriers = [{"code": "CCC", "name": "Gamma", "active": False}, {"code": "AAA", "name": "Alpha", "active": True},
                {"code": "BBB", "name": "Beta", "active": True}]

    def ship(sid, code, cost, cur, status):
        return {"shipment_id": sid, "customer_phone": None, "carrier_code": code, "origin_city": "Tashkent", "dest_city": "Bukhara",
                "created_at": D(2026, 11, 2, 10), "promised_date": dt.date(2026, 11, 4), "weight_kg": 1.0,
                "cost": Decimal(cost), "currency": cur, "status": status, "updated_at": D(2026, 11, 2, 10)}
    clean = pd.DataFrame([ship("S1", "AAA", "12800.00", "UZS", "delivered"), ship("S2", "AAA", "5.00", "USD", "delivered"),
                          ship("S3", "AAA", "100.00", "USD", "cancelled"), ship("S4", "AAA", "25600.00", "UZS", "in_transit"),
                          ship("S5", "BBB", "512.00", "KZT", "created")], columns=cleaning.CLEAN_COLUMNS)
    metrics = pd.DataFrame([("S1", D(2026, 11, 2, 20), 10.0, True), ("S2", D(2026, 11, 3, 6), 20.0, False),
                            ("S3", D(2026, 11, 2, 12), 2.0, True), ("S4", None, None, None), ("S5", None, None, None)],
                           columns=METRIC_COLUMNS)
    calls = []

    def get_rate(day, currency):
        calls.append((day, currency))
        return {"UZS": 12800.0, "KZT": 512.0, "USD": 1.0}[currency]
    out = report.carrier_report(clean, metrics, carriers, get_rate)
    frame(out, report.REPORT_COLUMNS, "carrier_report")
    want = [("AAA", "Alpha", 3, 2, 0.5, 15.0, 8.0), ("BBB", "Beta", 1, 0, None, None, 1.0), ("CCC", "Gamma", 0, 0, None, None, 0.0)]
    got = [tuple(r[c] for c in report.REPORT_COLUMNS) for r in records(out)]
    bad = [f"{w[0]}: got {g[2:]}, expected {w[2:]}" for g, w in zip(got, want)
           if g[:2] != w[:2] or any((a is None) != (b is None) or (b is not None and abs(float(a) - float(b)) > 1e-9) for a, b in zip(g[2:], w[2:]))]
    if len(got) != 3 or bad:
        raise Fail("3 carriers (AAA: 3 shipments plus 1 cancelled, BBB: 1 undelivered, CCC: none, listed first in carriers.json):\n"
                   + "\n".join(bad or [f"{len(got)} rows, expected 3"]))
    if any(isinstance(d, dt.datetime) or not isinstance(d, dt.date) for d, _ in calls):
        raise Fail("get_rate must be called with created_at.date(), a date")
    return "every carrier sorted, cancelled excluded, on-time rate, mean transit, revenue in USD, carriers with no shipments"


# ------------------------------------------------------------------ T9, T10
def t9_compiles():
    load = fresh("load")
    if not callable(getattr(load, "load_shipments", None)):
        raise Fail("shipfast/load.py has no load_shipments")
    src = (KIT / "shipfast" / "load.py").read_text(encoding="utf-8")
    if "raise NotImplementedError" in src.split("def load_shipments", 1)[-1]:
        load.load_shipments(None, "")
    return "load.py imports. Check the upsert itself on your computer: there is no PostgreSQL server in a browser"


def t10_pipeline():
    global SERVER
    main = fresh("main")
    SERVER = MockApi(flaky=True)
    out = pathlib.Path(tempfile.mkdtemp()) / "out"
    try:
        code = main.main(["--data", "data", "--out", str(out), "--api-url", "http://localhost:8000", "--api-key", "dev-key"])
    except SystemExit as stop:
        code = stop.code
    if code not in (0, None):
        raise Fail(f"main() returned {code}; the program must exit with code 0")
    names = ["clean_shipments.csv", "rejects.csv", "delivery_metrics.csv", "carrier_report.csv", "summary.json"]
    absent = [n for n in names if not (out / n).is_file()]
    if absent:
        raise Fail(f"missing in OUT_DIR: {', '.join(absent)}")
    heads = {"clean_shipments.csv": fresh("cleaning").CLEAN_COLUMNS, "rejects.csv": ["row", "shipment_id", "reason"],
             "delivery_metrics.csv": METRIC_COLUMNS, "carrier_report.csv": fresh("report").REPORT_COLUMNS}
    for name, columns in heads.items():
        header = (out / name).read_text(encoding="utf-8").splitlines()[0].split(",")
        if header != columns:
            raise Fail(f"{name} header is {header}\nexpected {columns}")
    summary = json.loads((out / "summary.json").read_text(encoding="utf-8"))
    want = {"rows_read": 35680, "clean": 28068, "rejected": 1970, "customers": 2500}
    got = {k: summary.get(k) for k in want}
    problems = [] if got == want else [f"summary.json has {got}, TASKS.md expects {want}"]
    reasons = summary.get("rejects_by_reason", {})
    if reasons.get("BAD_COST") != 257 or any(v == 0 for v in reasons.values()):
        problems.append(f"rejects_by_reason is {reasons}: BAD_COST must be 257, and only reasons that occur are listed")
    if set(summary.get("events", {})) != {"files", "lines", "bad_lines", "duplicates", "events"}:
        problems.append("summary.json events must be the T5 stats")
    shutil.rmtree(out.parent, ignore_errors=True)
    if problems:
        raise Fail("\n".join(problems))
    return f"python -m shipfast.main wrote the 5 files; summary.json matches TASKS.md (API requests: {len(SERVER.log)})"


CHECKS = {
    "t1": [("Public test: test_amount", t1_public), ("DATASET.md §5 money examples", t1_rules),
           ("Empty values and invalid amounts", t1_empty_and_invalid)],
    "t2": [("Public test: test_datetime", t2_public), ("Every datetime format, time zones and epochs", t2_datetimes),
           ("Dates", t2_dates)],
    "t3": [("Public test: test_phone_and_weight", t3_public), ("Phones", t3_phones), ("Weights", t3_weights)],
    "t4": [("The rules on an 11-row example", t4_rules), ("The public data: TASKS.md's numbers", t4_public),
           ("Sorting and column types", t4_shape)],
    "t5": [("The rules on a 2-file example", t5_rules), ("The public data: data/events", t5_public)],
    "t6": [("The rules on a 5-shipment example", t6_rules)],
    "t7": [("A request", t7_requests), ("Retries and waits", t7_retries), ("Giving up", t7_give_up),
           ("get_rates and get_rate", t7_rates), ("get_all_customers", t7_customers), ("The kit's mock API", t7_mock_api)],
    "t8": [("The rules on a 3-carrier example", t8_rules)],
    "t9": [("load.py", t9_compiles)],
    "t10": [("The whole pipeline on the public data", t10_pipeline)],
}


def run(task):
    os.chdir(KIT)
    RUN_CACHE.clear()
    results = []
    for name, check in CHECKS[task]:
        started = time.perf_counter()
        try:
            message, ok = check(), True
        except NotImplementedError as error:
            frame_ = traceback.extract_tb(error.__traceback__)[-1]
            where = f"{pathlib.Path(frame_.filename).name}: {frame_.name}()" if "/shipfast/" in frame_.filename else "your code"
            message, ok = f"Not written yet: {where} still raises NotImplementedError.", False
        except Fail as error:
            message, ok = str(error), False
        except Exception:  # noqa: BLE001
            tb = traceback.format_exc().strip().splitlines()
            mine = [i for i, line in enumerate(tb) if "/shipfast/" in line]
            text = "\n".join(tb[mine[0]:] if mine else tb[-6:]).replace(str(KIT) + os.sep, "")
            message, ok = "Your code raised an error:\n" + text, False
        results.append({"name": name, "ok": ok, "message": message, "ms": round((time.perf_counter() - started) * 1000)})
    RUN_CACHE.clear()
    gc.collect()  # a browser tab has little memory: free the DataFrames before the next run
    return json.dumps(results)
