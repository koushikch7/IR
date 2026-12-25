"""Read-only, point-in-time library views. No token, account or device-control tables exported."""
import json,sqlite3,re
from xml.etree import ElementTree as ET
from app.core.capture import usable
from pathlib import Path
from contextlib import closing
from html import escape
from urllib.parse import quote
from fastapi import HTTPException
from fastapi.responses import HTMLResponse,JSONResponse,Response

def library(path):
    with closing(sqlite3.connect(Path(path).resolve().as_uri()+'?mode=ro',uri=True)) as c:
        c.row_factory=sqlite3.Row;c.execute('BEGIN');devices=[dict(x) for x in c.execute('SELECT id,name,room,category,brand,model FROM devices ORDER BY name COLLATE NOCASE')];lookup={d['id']:d for d in devices}
        for d in devices:d['buttons']=[]
        for r in c.execute('''SELECT b.device_id,b.key_slug,b.label,b.group_name,b.action_hint,b.frequency_hz,b.raw_pulses_json,b.expose_as_google_action,p.r,p.c FROM buttons b LEFT JOIN remote_positions p ON p.button_id=b.id WHERE b.learned=1 ORDER BY p.r IS NULL,p.r,p.c,b.label'''):
            d=lookup[r['device_id']];d['buttons'].append(dict(key=r['key_slug'],label=r['label'],group=r['group_name'],action_hint=r['action_hint'],frequency_hz=r['frequency_hz'],raw_pulses_us=json.loads(r['raw_pulses_json']),voice=bool(r['expose_as_google_action']),row=r['r'],col=r['c']))
    return {'format':'ir-console.learned-remotes','version':1,'devices':devices}

def render(path):
    chunks=[]
    for d in library(path)['devices']:
        did=escape(d['id'],quote=True);name=escape(d['name']);buttons=d['buttons'];placed=[];other=[]
        for b in buttons:
            style=f' style="grid-row:{int(b["row"])};grid-column:{int(b["col"])}"' if b['row'] and b['col'] else ''
            pulses=usable(b['raw_pulses_us']); label=escape(b['label']);target=escape(b['key'],quote=True)
            if pulses:
                control=f'<button type="button" data-send-device="{did}" data-send-key="{target}"{style}>{label}'+(' (recovered frame)' if len(pulses)!=len(b['raw_pulses_us']) else '')+'</button>'
            else:
                control=f'<button type="button" data-repair-device="{did}" data-repair-key="{target}"{style}>{label} · Re-learn</button>'
            (placed if style else other).append(control)
        ok=sum(bool(usable(b['raw_pulses_us'])) for b in buttons); slug=re.sub(r'[^a-zA-Z0-9_-]','_',d['id']); links=' · '.join(f'<a download="{slug}.{ext}" href="/exports/file/{quote(d["id"],safe="")}/{slug}.{ext}">{title} (.{ext})</a>' for title,ext in [('Flipper Zero','ir'),('LIRC','lircd.conf'),('IRPLUS','irplus')]) if ok else 'Re-learn at least one button to enable mobile downloads.'
        chunks.append(f'<details class="remote-card" data-library-id="{did}"><summary>{name} · {len(buttons)} saved · {len(buttons)-ok} need re-learning</summary><p>{links}</p><small>Mobile files include {ok} usable signals. Full JSON keeps every original capture.</small>'+('<div class="grid">'+''.join(placed)+'</div>' if placed else '')+('<div class="commands">'+''.join(other)+'</div>' if other else '')+'</details>')
    return ''.join(chunks) or '<p>No configured remotes.</p>'

def install(app,path):
    @app.get('/remote-library',response_class=HTMLResponse)
    def panel():return render(path)
    @app.get('/exports/learned.json')
    def download():return JSONResponse(library(path),headers={'Content-Disposition':'attachment; filename="learned-remotes.json"'})
    @app.get('/exports/flipper/{did}')
    def old_flipper(did:str):return export(did,re.sub(r'[^A-Za-z0-9_-]','_',did)+'.ir')
    @app.get('/exports/file/{did}/{filename}')
    def export(did:str,filename:str):
        d=next((d for d in library(path)['devices'] if d['id']==did),None)
        slug=re.sub(r'[^A-Za-z0-9_-]','_',did)
        if not d or filename not in [slug+x for x in ('.ir','.lircd.conf','.irplus')]:raise HTTPException(404,'Unknown download')
        keys=[(b,usable(b['raw_pulses_us'])) for b in d['buttons'] if usable(b['raw_pulses_us'])]
        if not keys:raise HTTPException(409,'No usable signals: re-learn a button first. Full JSON backup remains available.')
        if filename.endswith('.ir'):
            lines=['Filetype: IR signals file','Version: 1','#']
            for b,p in keys:lines.extend(['name: '+' '.join(b['label'].splitlines()).replace('#','＃'),'type: raw',f'frequency: {b["frequency_hz"]}','duty_cycle: 0.330000','data: '+' '.join(map(str,p)),'#'])
            content='\n'.join(lines)+'\n'
        elif filename.endswith('.irplus'):
            root=ET.Element('irplus');dev=ET.SubElement(root,'device',{'manufacturer':d['brand'] or 'Learned','model':d['name'],'format':'WINLIRC_RAW'})
            for b,p in keys:ET.SubElement(dev,'button',{'label':b['label']}).text=' '.join(map(str,p))
            content=ET.tostring(root,encoding='utf-8',xml_declaration=True)
        else:
            lines=[]; groups={}
            for b,p in keys:
                gap=p[-1] if len(p)%2==0 else 40000
                groups.setdefault((b['frequency_hz'],gap),[]).append((b,p[:-1] if len(p)%2==0 else p))
            for i,((freq,gap),items) in enumerate(groups.items()):
                lines.extend(['begin remote',f'  name {slug}'+(f'_{i+1}' if len(groups)>1 else ''),'  flags RAW_CODES',f'  frequency {freq}',f'  gap {gap}','  begin raw_codes'])
                for b,p in items:
                    lines.append('    name '+re.sub(r'[\s#]+','_',b['label']));lines.extend('      '+' '.join(map(str,p[n:n+8])) for n in range(0,len(p),8))
                lines.extend(['  end raw_codes','end remote',''])
            content='\n'.join(lines)+'\n'
        return Response(content,media_type='application/octet-stream',headers={'Content-Disposition':f'attachment; filename="{filename}"','X-Content-Type-Options':'nosniff'})
