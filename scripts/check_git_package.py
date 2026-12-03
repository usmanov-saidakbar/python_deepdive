"""Check tracked and unignored files and existing Git history before pushing."""
from pathlib import Path
import subprocess
import sys
ROOT=Path(__file__).resolve().parents[1]
raw=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z'],cwd=ROOT)
files=sorted(set(p.decode() for p in raw.split(b'\0') if p))
issues=[];largest=[]
for name in files:
    path=ROOT/name
    if not path.is_file():continue
    size=path.stat().st_size
    largest.append((size,name))
    if size>25*1024*1024:issues.append(f'{name}: {size:,} bytes exceeds this package\'s 25 MiB ceiling')
    if path.name=='.env' or path.name.startswith('.env.') and path.name!='.env.example':issues.append(name+': private environment file must not be tracked')
objects=subprocess.Popen(['git','rev-list','--objects','--all'],cwd=ROOT,stdout=subprocess.PIPE)
checked=subprocess.run(['git','cat-file','--batch-check=%(objecttype) %(objectsize) %(rest)'],cwd=ROOT,stdin=objects.stdout,capture_output=True,text=True,check=True)
objects.stdout.close()
if objects.wait()!=0:sys.exit('Could not inspect Git history')
for line in checked.stdout.splitlines():
    if line.startswith('blob ') and int(line.split(' ',2)[1])>100*1024*1024:issues.append('Oversized object in Git history: '+line)
if issues:sys.exit('\n'.join(issues))
size,name=max(largest,default=(0,''))
print(f'Git package OK: {len(files)} files; largest {size:,} bytes ({name}); no oversized history objects or tracked private .env files.')
