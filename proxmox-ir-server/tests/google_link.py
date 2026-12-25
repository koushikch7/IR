"""Account linking on an isolated temporary DB. Never use production credentials."""
import os,sys,tempfile,secrets
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as t:
    sec=secrets.token_urlsafe(32);pw=secrets.token_urlsafe(24);cid='ir-test-client'; project='ir-demo-test';redirect='https://oauth-redirect.googleusercontent.com/r/'+project
    os.environ.update(DB_PATH=t+'/test.db',ADMIN_PASSWORD=pw,IR_ADAPTER='mock',GOOGLE_PROJECT_ID=project,OAUTH_CLIENT_ID=cid,OAUTH_CLIENT_SECRET=sec)
    from app.main import app
    with TestClient(app,base_url='https://testserver') as c:
        for mode in ('header','form'):
            r=c.post('/oauth/authorize',data=dict(client_id=cid,redirect_uri=redirect,state='teststate',password=pw),follow_redirects=False);assert r.status_code==302
            args=parse_qs(urlsplit(r.headers['location']).query);assert args['state']==['teststate'];fields=dict(grant_type='authorization_code',code=args['code'][0],redirect_uri=redirect)
            assert c.post('/oauth/token',auth=(cid,'wrong'),data=fields).status_code==401
            def token(data):
                return c.post('/oauth/token',auth=(cid,sec),data=data) if mode=='header' else c.post('/oauth/token',data=dict(data,client_id=cid,client_secret=sec))
            r=token(fields);assert r.status_code==200 and r.headers['cache-control']=='no-store';tok=r.json();assert token(fields).json()['error']=='invalid_grant';renew=token(dict(grant_type='refresh_token',refresh_token=tok['refresh_token']));assert renew.status_code==200
            r=c.post('/api/v1/google/fulfillment',headers={'Authorization':'Bearer '+renew.json()['access_token']},json={'requestId':'test','inputs':[{'intent':'action.devices.SYNC'}]});assert r.status_code==200 and 'devices' in r.json()['payload'];print(mode,'password redirect, token exchange, refresh, and SYNC passed')
        assert c.post('/oauth/token',auth=(cid,sec),data=dict(grant_type='refresh_token',client_secret='ambiguous')).status_code==400
