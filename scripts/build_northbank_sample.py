"""Cut the NorthBank public dataset down to a sample that runs in the browser.

python3 scripts/build_northbank_sample.py

The full dataset (2.78 million transactions) needs about 9 GB of memory in
PostgreSQL compiled to WebAssembly, so the online SQL workspace loads a sample
instead. The sample keeps every row of the sampled customers verbatim, so each
sampled account's history, balances and snapshots are exactly as in the full data.

Customers are chosen by customer_id % STEP == 0, plus every customer needed to
keep each edge case the tasks test:
* every account on an AML chain (T8 follows transfers between customers)
* every orphan reversal, and accounts with each other data-quality issue (T1)
* every month-end reconciliation break (T4)
* every customer sharing an idempotency key with a sampled one (R4)
Snapshot and transaction rows whose account does not exist in accounts are kept
(T4 reports them). Transfers to customers outside the sample lose their other
side; T8 is unaffected because whole chains are included.

The script recomputes the rulebook (R3-R8, R10) on the full data and on the
sample, and refuses to write a sample whose issues differ from the full data's
issues for the same accounts. Only the standard library is used.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
import csv
import gzip
import hashlib
import io
import json
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / 'interview/northbank-stage1/dataset'
OUT = ROOT / 'public/datasets/northbank-sample'
STEP = 20
FORCE_PER_ISSUE = 12
TABLES = ['customers', 'accounts', 'merchants', 'fx_rates', 'balance_snapshots', 'aml_alerts', 'transactions']
TASHKENT = timezone(timedelta(hours=5))
DEBITS = {'purchase', 'transfer_out', 'fee'}
MONTH_STARTS = [datetime(2025, m, 1, tzinfo=TASHKENT) for m in range(1, 8)]  # Jan 1 .. Jul 1
MONTH_ENDS = ['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30', '2025-05-31', '2025-06-30']


class Parts(io.RawIOBase):
    """The six archive parts read as one stream."""
    def __init__(self, paths):
        self.files = [open(p, 'rb') for p in paths]
    def readable(self):
        return True
    def readinto(self, buffer):
        while self.files:
            n = self.files[0].readinto(buffer)
            if n:
                return n
            self.files.pop(0).close()
        return 0


def ts(value):
    if not value:
        return None
    if value.endswith('+00'):
        value += ':00'
    return datetime.fromisoformat(value)


def cents(value):
    whole, _, fraction = value.partition('.')
    sign = -1 if whole.startswith('-') else 1
    return sign * (abs(int(whole)) * 100 + int((fraction + '00')[:2]))


def rows(folder, table):
    with open(folder / (table + '.csv'), newline='') as f:
        yield from csv.DictReader(f)


def ledger(folder, account_filter=None):
    """Recompute the rulebook. Returns per-issue row ids and the T4 exceptions."""
    keep = (lambda a: True) if account_filter is None else account_filter
    accounts = {r['account_id']: r for r in rows(folder, 'accounts')}
    canonical, amount_of = {}, {}
    for r in rows(folder, 'transactions'):
        if not keep(r['account_id']):
            continue
        amount_of[r['txn_id']] = cents(r['amount'])
        if r['status'] != 'posted' or not r['idempotency_key']:
            continue
        order = (ts(r['created_at']), int(r['txn_id']))
        best = canonical.get(r['idempotency_key'])
        if best is None or order < best[0]:
            canonical[r['idempotency_key']] = (order, r['txn_id'], cents(r['amount']))
    issues = defaultdict(set)
    movement = defaultdict(lambda: [0] * 7)  # account -> cents posted before each month start
    transfers = defaultdict(dict)
    for r in rows(folder, 'transactions'):
        if not keep(r['account_id']) or r['status'] != 'posted':
            continue
        key, txn = r['idempotency_key'], r['txn_id']
        if key and canonical[key][1] != txn:
            issues['DUPLICATE_RETRY' if cents(r['amount']) == canonical[key][2] else 'IDEMPOTENCY_CONFLICT'].add(txn)
            continue
        if r['txn_type'] == 'reversal' and r['reversal_of_txn_id'] not in amount_of:
            issues['ORPHAN_REVERSAL'].add(txn)
            continue
        posted, created = ts(r['posted_at']), ts(r['created_at'])
        account = accounts.get(r['account_id'])
        if posted < created:
            issues['POSTED_BEFORE_CREATED'].add(txn)
        if account and account['closed_at'] and posted > ts(account['closed_at']):
            issues['POSTED_AFTER_ACCOUNT_CLOSED'].add(txn)
        if r['txn_type'] == 'reversal' and amount_of[r['reversal_of_txn_id']] != cents(r['amount']):
            issues['REVERSAL_AMOUNT_MISMATCH'].add(txn)
        signed = -cents(r['amount']) if r['txn_type'] in DEBITS else cents(r['amount'])
        for i, start in enumerate(MONTH_STARTS):
            if posted < start:
                movement[r['account_id']][i] += signed
        if r['transfer_group_id'] and r['txn_type'] in ('transfer_out', 'transfer_in'):
            transfers[r['transfer_group_id']][r['txn_type']] = (r['account_id'], posted, cents(r['amount']))
    snapshots = {(r['account_id'], r['month_end']): cents(r['closing_balance'])
                 for r in rows(folder, 'balance_snapshots') if keep(r['account_id'])}
    breaks = set()
    for account_id, account in accounts.items():
        if not keep(account_id):
            continue
        opened, closed = ts(account['opened_at']), ts(account['closed_at'])
        for m, month_end in enumerate(MONTH_ENDS):
            expected = opened < MONTH_STARTS[m + 1] and not (closed and closed < MONTH_STARTS[m])
            balance = cents(account['opening_balance']) + movement[account_id][m + 1]
            found = snapshots.get((account_id, month_end))
            if expected and found is None:
                breaks.add((account_id, month_end, 'MISSING_SNAPSHOT'))
            elif expected and found != balance:
                breaks.add((account_id, month_end, 'MISMATCH'))
            elif not expected and found is not None:
                breaks.add((account_id, month_end, 'UNEXPECTED_SNAPSHOT'))
    for account_id, month_end in snapshots:
        if account_id not in accounts:
            breaks.add((account_id, month_end, 'UNEXPECTED_SNAPSHOT'))
    pairs = {g: (t['transfer_out'], t['transfer_in']) for g, t in transfers.items()
             if 'transfer_out' in t and 'transfer_in' in t}
    return issues, breaks, pairs


def aml_accounts(folder, pairs):
    """Every account reachable by T8's time rules (amounts not filtered, so a superset)."""
    by_sender = defaultdict(list)
    for out, into in pairs.values():
        by_sender[out[0]].append((out, into))
    found = set()
    for alert in rows(folder, 'aml_alerts'):
        start = ts(alert['alert_ts'])
        frontier = [(alert['account_id'], start, start + timedelta(hours=72), {alert['account_id']}, True)]
        found.add(alert['account_id'])
        for _ in range(5):
            following = []
            for account, low, high, path, first in frontier:
                for out, into in by_sender[account]:
                    in_window = (low <= out[1] if first else low < out[1]) and out[1] <= high
                    if in_window and into[0] not in path:
                        found.add(into[0])
                        following.append((into[0], into[1], into[1] + timedelta(hours=24), path | {into[0]}, False))
            frontier = following
    return found


def main():
    parts = sorted(DATASET.glob('northbank_public.tar.gz.part-*'))
    manifest = json.loads((DATASET / 'PARTS.json').read_text())
    with tempfile.TemporaryDirectory() as tmp:
        full = Path(tmp)
        digest = hashlib.sha256()
        for p in parts:
            digest.update(p.read_bytes())
        if digest.hexdigest() != manifest['archive_sha256']:
            sys.exit('The dataset parts do not match PARTS.json; run scripts/package_northbank.py --verify.')
        with tarfile.open(fileobj=io.BufferedReader(Parts(parts), 1 << 20), mode='r|gz') as tar:
            for member in tar:
                name = Path(member.name).name
                if member.isfile() and name[:-4] in TABLES and name.endswith('.csv'):
                    with open(full / name, 'wb') as f:
                        f.write(tar.extractfile(member).read())
        print('extracted', sorted(p.name for p in full.iterdir()))

        issues, breaks, pairs = ledger(full)
        owner = {r['account_id']: r['customer_id'] for r in rows(full, 'accounts')}
        account_of = {}
        key_accounts = defaultdict(set)
        for r in rows(full, 'transactions'):
            account_of[r['txn_id']] = r['account_id']
            if r['idempotency_key']:
                key_accounts[r['idempotency_key']].add(r['account_id'])
        forced = defaultdict(set)
        forced['aml_chains'] = {owner[a] for a in aml_accounts(full, pairs) if a in owner}
        forced['reconciliation_breaks'] = {owner[a] for a, _, _ in breaks if a in owner}
        for issue, txns in sorted(issues.items()):
            if issue == 'ORPHAN_REVERSAL':
                forced[issue] = {owner[account_of[t]] for t in txns if account_of[t] in owner}
            elif issue not in ('DUPLICATE_RETRY', 'POSTED_BEFORE_CREATED'):  # common enough to sample by chance
                forced[issue] = {owner[account_of[t]] for t in sorted(txns, key=int)[:FORCE_PER_ISSUE] if account_of[t] in owner}
        chosen = {c for c in (r['customer_id'] for r in rows(full, 'customers')) if int(c) % STEP == 0}
        for group in forced.values():
            chosen |= group
        while True:  # R4: a key shared across accounts must be complete in the sample
            accounts = {a for a, c in owner.items() if c in chosen}
            extra = {owner[a] for keys in key_accounts.values() if len(keys) > 1 and keys & accounts
                     for a in keys if a in owner and owner[a] not in chosen}
            if not extra:
                break
            forced['shared_idempotency_keys'] |= extra
            chosen |= extra
        keep = lambda account_id: account_id in accounts or account_id not in owner

        OUT.mkdir(parents=True, exist_ok=True)
        counts = {}
        for table in TABLES:
            with open(full / (table + '.csv'), newline='') as source:
                header = source.readline()
                columns = next(csv.reader([header]))
                pick = (
                    (lambda r: r['customer_id'] in chosen) if table == 'customers' else
                    (lambda r: keep(r['account_id'])) if 'account_id' in columns and table != 'aml_alerts' else
                    (lambda r: True))
                kept = 0
                with open(OUT / (table + '.csv.gz'), 'wb') as raw, \
                        gzip.GzipFile(table + '.csv', 'wb', 9, raw, mtime=0) as packed, \
                        io.TextIOWrapper(packed, newline='') as target:  # mtime=0: same bytes on every build
                    target.write(header)
                    for line in source:  # rows are copied byte for byte
                        if pick(dict(zip(columns, next(csv.reader([line]))))):
                            target.write(line)
                            kept += 1
                counts[table] = kept
        sample = full / 'sample'
        sample.mkdir()
        for table in TABLES:
            with gzip.open(OUT / (table + '.csv.gz'), 'rb') as src, open(sample / (table + '.csv'), 'wb') as dst:
                dst.write(src.read())
        sample_issues, sample_breaks, _ = ledger(sample)
        full_issues = {k: {t for t in v if keep(account_of[t])} for k, v in issues.items()}
        full_breaks = {b for b in breaks if keep(b[0])}
        if {k: v for k, v in sample_issues.items() if v} != {k: v for k, v in full_issues.items() if v} or sample_breaks != full_breaks:
            sys.exit('The sample changed a sampled account\'s issues; refusing to write a misleading sample.')
        missing = [i for i in ('DUPLICATE_RETRY', 'IDEMPOTENCY_CONFLICT', 'ORPHAN_REVERSAL', 'POSTED_BEFORE_CREATED',
                               'POSTED_AFTER_ACCOUNT_CLOSED', 'REVERSAL_AMOUNT_MISMATCH') if not sample_issues[i]]
        if missing:
            sys.exit('The sample lost an issue type: ' + ', '.join(missing))

    report = {
        'source': 'interview/northbank-stage1/dataset (archive sha256 ' + manifest['archive_sha256'] + ')',
        'built_by': 'scripts/build_northbank_sample.py',
        'rule': f'customers with customer_id % {STEP} = 0, plus the customers listed under forced; all their rows, verbatim',
        'rows': counts,
        'forced_customers': {k: len(v) for k, v in sorted(forced.items())},
        't1_issue_rows_in_sample': {k: len(v) for k, v in sorted(sample_issues.items())},
        't4_breaks_in_sample': len(sample_breaks),
        't4_breaks_in_full_data': len(breaks),
        'files': {t + '.csv.gz': hashlib.sha256((OUT / (t + '.csv.gz')).read_bytes()).hexdigest() for t in TABLES},
        'caveat': 'Transfers between a sampled and an unsampled customer keep only the sampled side, so they are not completed transfers under R11. AML chains are complete.',
    }
    schema = (ROOT / 'interview/northbank-stage1/sql/00_schema.sql').read_text()
    (OUT / 'schema.sql').write_text(schema)
    (OUT / 'manifest.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
