"""Create a clean source snapshot without private .env files or old Git history.

python3 scripts/export_for_github.py /path/to/new-empty-directory
The original working tree and its Git history are preserved.
"""
from pathlib import Path
import argparse
import json
import shutil
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('destination',type=Path)
args=parser.parse_args()
destination=args.destination.expanduser().resolve()
if destination==ROOT or ROOT in destination.parents:
    sys.exit('Choose a destination outside the source repository.')
if destination.exists():sys.exit('Destination already exists; choose a new directory to preserve existing files.')
raw=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z'],cwd=ROOT)
files=[]
for name in sorted(set(v.decode() for v in raw.split(b'\0') if v)):
    path=ROOT/name
    if not path.is_file():continue
    if path.name=='.env' or path.name.startswith('.env.') and path.name!='.env.example':continue
    if '__pycache__' in path.parts or path.suffix=='.pyc' or path.name=='.DS_Store':continue
    if path.is_symlink():sys.exit('Review symlinks before exporting: '+name)
    if path.stat().st_size>25*1024*1024:sys.exit('Split large file before export: '+name)
    files.append(name)
destination.mkdir(parents=True)
for name in files:
    target=destination/name;target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(ROOT/name,target)
print(f'Exported {len(files)} source files to {destination}. No .git history or private .env files copied.')
print('Run docker compose up --build -d from that directory. Initialize a new Git repository there when ready to publish.')
