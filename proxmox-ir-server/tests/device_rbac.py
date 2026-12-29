"""Role matrix and account linking, using only a disposable database and mock IR."""
import os
import secrets
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def run(tmp):
    passwords = {name: secrets.token_urlsafe(16) for name in ('admin', 'manager', 'viewer')}
    secret = secrets.token_urlsafe(24)
    redirect = 'https://oauth-redirect.googleusercontent.com/r/mock-project'
    os.environ.update(DB_PATH=str(tmp/'matrix.db'), IR_ADAPTER='mock', IR_ALLOW_BASIC='true',
                      ADMIN_PASSWORD=passwords['admin'], GOOGLE_PROJECT_ID='mock-project',
                      OAUTH_CLIENT_ID='matrix', OAUTH_CLIENT_SECRET=secret)
    from app.core.db import Database
    legacy = Database(os.environ['DB_PATH'])
    with legacy._connect() as conn:
        conn.execute('ALTER TABLE devices DROP COLUMN owner')
    from app.main import app, db
    assert {d['owner'] for d in db.list_devices()} == {'admin'}
    with TestClient(app, base_url='https://testserver') as c:
        def call(user, method, path, status=200, body=None):
            r = c.request(method, path, auth=(user,passwords[user]), headers={'X-IR-UI':'1'}, json=body)
            assert r.status_code == status, (user, method, path, r.status_code)
            return r

        assert c.get('/console/me').json()['username'] is None
        assert c.post('/console/login', json={'password':passwords['admin']}).status_code == 403
        for actor, name, role in [('admin','manager','admin'), ('manager','viewer','user')]:
            call(actor,'POST','/console/accounts',body=dict(username=name,password=passwords[name],role=role))
        for user in passwords:
            call(user,'GET','/about')
            assert call(user,'GET','/console/me').json()['username'] == user
        for user, name in [('admin','Owner Lamp'),('manager','Shared Fan')]:
            dev = call(user,'POST','/api/v1/devices',body=dict(name=name,category='FAN')).json()['device']
            assert dev['owner'] == user
            did = dev['id']
            call(user,'POST',f'/api/v1/devices/{did}/buttons',body=dict(label='Speed-2'))
            call(user,'POST',f'/api/v1/devices/{did}/buttons/speed_2/learn')
            call(user,'POST',f'/api/v1/devices/{did}/buttons/speed_2/google-mapping',body={'shortcut':True})
        for source in ('preset:fan','copy:manager~shared_fan'):
            did=call('manager','POST','/studio/starters',body=dict(name=source.replace(':',' '),room='Test',source=source)).json()['id']
            assert db.get_device(did)['owner']=='manager'
        same=call('manager','POST','/api/v1/devices',body=dict(name='Owner Lamp',category='TV')).json()['device']
        assert same['id'] != 'owner_lamp' and same['owner']=='manager'
        call('manager','DELETE','/api/v1/devices/'+same['id'])
        call('manager','POST','/studio/starters',404,dict(name='Other copy',room='Test',source='copy:owner_lamp'))
        call('manager','POST','/console/access',body=dict(username='viewer',member=True,devices=['manager~shared_fan']))
        for who, allowed, hidden in [('admin','owner_lamp','manager~shared_fan'),('manager','manager~shared_fan','owner_lamp'),('viewer','manager~shared_fan','owner_lamp')]:
            devices = call(who,'GET','/api/v1/devices').json()['devices']
            assert allowed in {d['id'] for d in devices} and hidden not in {d['id'] for d in devices}
            call(who,'GET','/studio/layout/'+allowed)
            call(who,'GET','/studio/layout/'+hidden,404)
            call(who,'POST',f'/api/v1/devices/{allowed}/buttons/speed_2/send')
            call(who,'POST',f'/api/v1/devices/{hidden}/buttons/speed_2/send',404)
            # Exercise the optional server-rendered slot even on JS-only templates.
            from unittest.mock import patch
            with patch('app.main.controller_html', side_effect=lambda text,*args,**kw: text+'<!--REMOTE_LIBRARY-->'):
                page = call(who,'GET','/controller').text
            assert f'data-library-id="{hidden}"' not in page
            if who == 'viewer':
                assert {d['id'] for d in devices} == {allowed}
                assert all('raw_pulses_us' not in b and 'frequency_hz' not in b for d in devices for b in d['buttons'])
                call(who,'GET','/exports/learned.json',403)
                call(who,'GET','/remote-library',403)
                call(who,'GET','/console/google/discovery',403)
                call(who,'POST','/api/v1/devices/manager~shared_fan/buttons/speed_2/learn',403)
                call(who,'POST','/studio/layout/manager~shared_fan',403,{'buttons':[]})
                call(who,'GET','/console/access',403)
            else:
                assert f'data-library-id="{allowed}"' in page
                for path in ('/exports/learned.json','/remote-library','/console/google/discovery','/studio/starters'):
                    text=call(who,'GET',path).text
                    assert hidden not in text and allowed in text
                filename=allowed.replace('~','_')+'.ir'
                call(who,'GET',f'/exports/file/{allowed}/{filename}')
                call(who,'GET',f'/exports/flipper/{hidden}',404)
                call(who,'POST',f'/api/v1/devices/{hidden}/rename',404,{'name':'Elsewhere'})
            for path in ('/api/v1/audit','/console/google','/studio/ai'):
                call(who,'GET',path,200 if who=='admin' else 403)
            call(who,'GET','/api/v1/audit/',403)
            call(who,'GET','/unregistered',403)

        def link(name):
            r=c.post('/oauth/authorize',data=dict(username=name,password=passwords[name],client_id='matrix',redirect_uri=redirect),follow_redirects=False)
            assert r.status_code==302
            code=parse_qs(urlsplit(r.headers['location']).query)['code'][0]
            r=c.post('/oauth/token',auth=('matrix',secret),data=dict(grant_type='authorization_code',code=code,redirect_uri=redirect)); r.raise_for_status()
            return r.json()

        def google(tok,intent,payload=None,status=200):
            r=c.post('/api/v1/google/fulfillment',headers={'authorization':'Bearer '+tok['access_token']},json={'requestId':'test','inputs':[{'intent':'action.devices.'+intent,'payload':payload or {}}]})
            assert r.status_code==status,(intent,r.status_code)
            return r.json().get('payload',{})

        tokens={name:link(name) for name in passwords}
        for who,allowed,hidden in [('admin','owner_lamp','manager~shared_fan'),('manager','manager~shared_fan','owner_lamp'),('viewer','manager~shared_fan','owner_lamp')]:
            tok=tokens[who]; sync=google(tok,'SYNC'); assert sync['agentUserId']==who
            ids={d['id'] for d in sync['devices']}; assert allowed in ids and hidden not in ids
            for scene in (False,True):
                targets=[{'id':f'btn::{did}::speed_2' if scene else did} for did in (allowed,hidden)]
                states=google(tok,'QUERY',{'devices':targets})['devices']; assert states[targets[1]['id']]['errorCode']=='deviceNotFound' and states[targets[0]['id']]['status']=='SUCCESS'
                cmd='ActivateScene' if scene else 'SetFanSpeed'
                results=google(tok,'EXECUTE',{'commands':[{'devices':targets,'execution':[{'command':'action.devices.commands.'+cmd,'params':{'fanSpeed':'2'}}]}]})['commands']
                assert [x['status'] for x in results]==['SUCCESS','ERROR'] and results[1]['errorCode']=='deviceNotFound'
        call('manager','POST','/console/access',body=dict(username='viewer',member=True,devices=[]))
        assert google(tokens['viewer'],'SYNC')['devices']==[]
        assert call('viewer','GET','/api/v1/devices').json()['devices']==[]
        google(tokens['viewer'],'DISCONNECT'); google(tokens['viewer'],'SYNC',status=401)
        def refresh(name):
            return c.post('/oauth/token',auth=('matrix',secret),data=dict(grant_type='refresh_token',refresh_token=tokens[name]['refresh_token']))
        assert refresh('viewer').status_code==400
        assert refresh('manager').status_code==200
        google(tokens['admin'],'SYNC')
        for who in passwords:
            assert c.post('/console/login',headers={'X-IR-UI':'1'},json={'username':who,'password':passwords[who]}).status_code==200
            assert c.get('/console/me').json()['username']==who
            assert c.post('/console/password',headers={'X-IR-UI':'1'},json={'password':passwords[who],'new_password':secrets.token_urlsafe(20)}).status_code==200
            assert c.post('/console/logout',headers={'X-IR-UI':'1'}).status_code==200
            assert c.get('/console/me').json()['username'] is None


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(dir=ROOT) as directory:
        run(Path(directory))
    print('PASS: device role matrix, ownership migration, scoped Google linking and disconnect (mock IR).')
