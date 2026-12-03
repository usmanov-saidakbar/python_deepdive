"""Split a NorthBank archive into regular-Git-friendly 20 MiB parts, or verify them.

python3 scripts/package_northbank.py /path/to/northbank_public.tar.gz
python3 scripts/package_northbank.py --verify

Only the parts and checksum manifests belong in Git. Compose restores them on startup.
"""
from pathlib import Path
import argparse
import hashlib
import io
import json
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'interview/northbank-stage1/dataset'
PART_BYTES = 20 * 1024 * 1024
PREFIX = 'northbank_public.tar.gz.part-'

class PartsReader(io.RawIOBase):
    def __init__(self, parts):
        self.parts = iter(parts)
        self.current = None
    def readable(self): return True
    def readinto(self, buffer):
        if self.current is None:
            next_path = next(self.parts, None)
            if next_path is None: return 0
            self.current = next_path.open('rb')
        size = self.current.readinto(buffer)
        if size: return size
        self.current.close(); self.current = None
        return self.readinto(buffer)
    def close(self):
        if self.current: self.current.close()
        super().close()

def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024), b''): h.update(block)
    return h.hexdigest()

def csv_contents(parts):
    result = {}
    with io.BufferedReader(PartsReader(parts)) as joined, tarfile.open(fileobj=joined, mode='r|gz') as archive:
        for member in archive:
            if not member.isfile(): continue
            name = Path(member.name).name
            if name in result: raise ValueError('Duplicate archive file: ' + name)
            h = hashlib.sha256()
            f = archive.extractfile(member)
            for block in iter(lambda:f.read(1024*1024), b''): h.update(block)
            result[name] = {'bytes':member.size, 'sha256':h.hexdigest()}
    return result

def verify():
    manifest = json.loads((OUT/'PARTS.json').read_text())
    parts = sorted(OUT.glob(PREFIX+'*'))
    if [p.name for p in parts] != [p['file'] for p in manifest['parts']]: raise ValueError('Missing or unexpected archive parts')
    total = hashlib.sha256()
    for path, expected in zip(parts,manifest['parts']):
        if path.stat().st_size != expected['bytes'] or digest(path) != expected['sha256']: raise ValueError('Damaged part: '+path.name)
        with path.open('rb') as f:
            for block in iter(lambda:f.read(1024*1024), b''): total.update(block)
    expected = (OUT/'SHA256SUMS').read_text().split()[0]
    if total.hexdigest() != expected: raise ValueError('Joined archive checksum mismatch')
    if csv_contents(parts) != manifest['contents']: raise ValueError('Dataset contents mismatch')
    print(f"Verified {len(parts)} parts, {sum(p.stat().st_size for p in parts):,} bytes and {len(manifest['contents'])} CSV files.")

def package(archive):
    OUT.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='northbank-parts-') as tmp:
        pending = []
        with archive.open('rb') as f:
            for n in range(26*26):
                block = f.read(PART_BYTES)
                if not block: break
                name = PREFIX + chr(97+n//26) + chr(97+n%26)
                path = Path(tmp)/name;path.write_bytes(block);pending.append(path)
            else: raise ValueError('Too many archive parts')
        content = csv_contents(pending)
        expected = {'customers.csv','accounts.csv','transactions.csv','merchants.csv','fx_rates.csv','balance_snapshots.csv','aml_alerts.csv'}
        if set(content) != expected: raise ValueError('Unexpected dataset CSV files')
        manifest = {'part_bytes':PART_BYTES, 'archive_sha256':digest(archive), 'parts':[], 'contents':content}
        for part in pending:
            manifest['parts'].append({'file':part.name,'bytes':part.stat().st_size,'sha256':digest(part)})
        for part in pending:
            destination=OUT/part.name
            if not destination.exists() or digest(destination)!=digest(part): destination.write_bytes(part.read_bytes())
        for old in OUT.glob(PREFIX+'*'):
            if old.name not in {p.name for p in pending}:old.unlink()
        (OUT/'SHA256SUMS').write_text(manifest['archive_sha256']+'  northbank_public.tar.gz\n')
        (OUT/'PARTS.json').write_text(json.dumps(manifest,indent=2)+'\n')
    verify()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',nargs='?',type=Path)
    parser.add_argument('--verify',action='store_true')
    args=parser.parse_args()
    if args.verify: verify()
    elif args.archive: package(args.archive)
    else: parser.error('Supply an archive path or --verify')
