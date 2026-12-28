"""Duplicating a power toggle must not claim discrete OnOff support."""
import os, secrets, sys, tempfile
from pathlib import Path
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as tmp:
    pw = secrets.token_urlsafe(24)
    os.environ.update(DB_PATH=tmp+'/test.db', ADMIN_PASSWORD=pw, IR_ADAPTER='mock')
    from app.main import app, db
    from app.services.google_smarthome import build_sync_payload
    h = {'X-IR-UI':'1'}
    with TestClient(app, base_url='https://testserver') as c:
        c.auth = ('admin', pw)
        path = '/api/v1/devices/boat-speaker/buttons/'
        c.post(path+'power_toggle/learn', headers=h).raise_for_status()
        old = db.get_button('boat-speaker', 'power_toggle')
        r = c.post(path+'power_toggle/duplicate', headers=h, json={'name':'Second toggle'})
        r.raise_for_status(); key = r.json()['key']; assert key != 'power_toggle'
        new = db.get_button('boat-speaker', key)
        for field in ('action_hint','raw_pulses_us','frequency_hz','learned','expose_as_google_action'):
            assert old[field] == new[field], field
        assert c.post(path+key+'/rename', headers=h, json={'name':old['label']}).status_code == 409
        assert c.post(path+key+'/rename', headers=h, json={'name':'Off shortcut'}).json()['key'] == key
        c.post('/api/v1/devices/boat-speaker/rename', headers=h, json={'name':'Speaker'}).raise_for_status()
        c.post(path+key+'/google-mapping',headers=h,json={'shortcut':True}).raise_for_status()
        entries={x['id']:x for x in build_sync_payload('test','owner',db)['payload']['devices']}
        assert entries['btn::boat-speaker::'+key]['name']['name'] == 'Speaker Off shortcut'
        assert 'action.devices.traits.OnOff' not in entries.get('boat-speaker',{}).get('traits',[])
        assert db.get_button('boat-speaker', 'power_toggle')['raw_pulses_us'] == old['raw_pulses_us']
print('PASS: duplicate retains waveform and toggle semantics; rename preserves IDs and independent scene names.')
