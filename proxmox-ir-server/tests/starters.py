"""Use disposable mock data, never the live or preview database."""
import os,sys,tempfile,secrets
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as t:
    pw=secrets.token_urlsafe(24);os.environ.update(DB_PATH=t+'/test.db',IR_ADAPTER='mock',ADMIN_PASSWORD=pw)
    from app.main import app,db
    from app.services.google_smarthome import build_sync_payload
    with TestClient(app) as c:
        assert c.get('/studio/starters').status_code==401;c.auth=('admin',pw);h={'X-IR-UI':'1'};url='/studio/starters';profiles=c.get(url).json()['profiles'];assert len(profiles)==4
        for i,p in enumerate(profiles):
            req={'name':f'Demo {i}','room':'Test','source':p['id']};assert c.post(url,json=req).status_code==403
            r=c.post(url,json=req,headers=h);r.raise_for_status();v=r.json();assert v['ready']==0 and v['total']==p['total'];rows=c.get('/studio/layout/'+v['id']).json()['buttons'];assert len(rows)==p['total'] and all(not b['learned'] and not b['voice'] for b in rows);assert c.post(url,json=req,headers=h).status_code==409
        did=v['id'];k=rows[0]['key'];c.post(f'/api/v1/devices/{did}/buttons/{k}/learn',headers=h).raise_for_status();before=db.get_device(did);cp=c.post(url,json={'name':'Same model','room':'Kitchen','source':'copy:'+did},headers=h);cp.raise_for_status();clone=cp.json()['id'];assert cp.json()['ready']==1 and clone!=did;assert db.get_button(clone,k)['raw_pulses_us']==db.get_button(did,k)['raw_pulses_us'];assert c.get('/studio/layout/'+clone).json()==c.get('/studio/layout/'+did).json();assert db.get_device(did)==before;assert all(not x['id'].startswith((clone,'btn::'+clone+'::')) for x in build_sync_payload('q','u',db)['payload']['devices']);assert c.post(url,json={'name':'X','room':'T','source':'copy:nope'},headers=h).status_code==404
    print('PASS: four complete starter layouts, mock learn, independent same-model copy, original unchanged, voice default off, duplicate and authorization checks.')
