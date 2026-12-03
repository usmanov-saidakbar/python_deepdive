"""Index the supplied Part 1 transcripts and slides, and package assets for the app.
Large PDFs are stored as 20 MiB parts and restored by Docker; originals stay local.
"""
import hashlib
import json
import re
import shutil
from pathlib import Path
from urllib.parse import quote
ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'telegram-course/part-1-functional'
DEST=ROOT/'public/course-materials/part-1-functional'
CHUNK=20*1024*1024

def build():
    if not SOURCE.exists(): raise SystemExit('Place the supplied course in telegram-course/part-1-functional first.')
    content={str(x['id']):x for x in json.loads((ROOT/'data/content.json').read_text())}
    lessons=[];packed=[]
    for folder in sorted(p for p in SOURCE.iterdir() if p.is_dir()):
        section=int(folder.name.split('.')[0])
        for src in sorted(folder.iterdir()):
            if src.suffix not in ['.txt','.pdf']:continue
            relative=src.relative_to(SOURCE)
            dest=DEST/relative;dest.parent.mkdir(parents=True,exist_ok=True)
            if src.stat().st_size>CHUNK:
                key=hashlib.sha256(str(relative).encode()).hexdigest()[:16]
                parts=ROOT/'public/course-materials/.packed'/key;parts.mkdir(parents=True,exist_ok=True)
                h=hashlib.sha256();i=0
                with src.open('rb') as f:
                    for block in iter(lambda:f.read(CHUNK),b''):
                        (parts/f'part-{i:04d}').write_bytes(block);h.update(block);i+=1
                (parts/'target').write_text('part-1-functional/'+str(relative)+'\n')
                (parts/'sha256').write_text(h.hexdigest()+'\n')
                packed.append('/public/course-materials/part-1-functional/'+str(relative))
                # Keep the readable file locally; Git and Docker use its checked parts.
                shutil.copy2(src,dest)
            else:shutil.copy2(src,dest)
            if src.suffix!='.txt':continue
            match=re.match(r'(\d+)-(\d+)[._ ]+(.*)',src.stem)
            if not match:raise ValueError('Unknown lesson filename: '+src.name)
            transcript_id,number,title=match.groups();video=content.get(str(int(transcript_id)-1))
            if video is None:raise ValueError('No synced video for '+src.name)
            normalize=lambda s:re.sub(r'[^a-z0-9]','',s.lower().replace('🎬',''))
            if normalize(video['title'])!=normalize(number+'. '+title):raise ValueError('Video title differs for '+src.name)
            slides=sorted(p for p in folder.glob('*.pdf') if re.match(r'\d+-'+number+r'[._ ]',p.name))
            lessons.append({'id':'p1-'+transcript_id,'course':'Python Deep Dive · Part 1','section':section,'sectionTitle':folder.name.split('. ',1)[-1], 'number':int(number),'title':title,'videoId':video['id'],'videoUrl':video['link'],'transcript':'/course-materials/part-1-functional/'+quote(str(relative),safe='/'), 'slides':[{'title':'Lesson slides','url':'/course-materials/part-1-functional/'+quote(str(p.relative_to(SOURCE)),safe='/')} for p in slides], 'minutes':20})
    lessons.sort(key=lambda x:(x['section'],x['number']))
    (ROOT/'data/course-lessons.json').write_text(json.dumps({'course':'part-1-functional','lessons':lessons},ensure_ascii=False,indent=2)+'\n')
    (ROOT/'public/course-materials/packed-files.json').write_text(json.dumps(packed,indent=2)+'\n')
    for name in ['.gitignore','.dockerignore']:
        path=ROOT/name;s=path.read_text();marker='# Generated large course assets (restored from checked parts)'
        if marker in s:s=s[:s.index(marker)].rstrip()+'\n'
        s+='\n'+marker+'\n'+('\n'.join(packed)+'\n' if name=='.gitignore' else '\n'.join(p.lstrip('/') for p in packed)+'\n')
        if name=='.gitignore' and '/telegram-course/' not in s:s+='/telegram-course/\n'
        path.write_text(s)
    print(f'Indexed {len(lessons)} lessons; {len(packed)} large PDF(s) stored in {CHUNK//1024//1024} MiB parts.')

if __name__=='__main__':build()
