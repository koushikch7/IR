"""Test real discovery/execute routes using synthetic IR, including shutdown delivery."""
import os,sys,tempfile,secrets
from pathlib import Path
from unittest.mock import AsyncMock,patch
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as t:
 pw=secrets.token_hex(20);os.environ.update(DB_PATH=t+'/test.db',IR_ADAPTER='mock',IR_ALLOW_BASIC='true',ADMIN_PASSWORD=pw,GOOGLE_PROJECT_ID='sm-test',OAUTH_CLIENT_ID='testcli',OAUTH_CLIENT_SECRET=secrets.token_hex(20));from app.main import app,db,oauth,transceiver
 with TestClient(app) as c:
  c.auth=('admin',pw);h={'X-IR-UI':'1'};v=[580,1600,580,560,580,1600];target='key_00e375136364';db.upsert_button('projector',target,'Power','power','CUSTOM',True,38000,v,True,100)
  for m in ('movie','music'):
   db.upsert_button('boat-speaker',m,m,'audio','CUSTOM',True,38000,v,True,100);r=c.post(f'/api/v1/devices/boat-speaker/buttons/{m}/google-mapping',headers=h,json={'sound_mode':m,'shortcut':False});r.raise_for_status()
  tok=oauth.issue_tokens('admin','testcli')['access_token'];c.auth=None
  def req(intent,body,rid='id'):
   return c.post('/api/v1/google/fulfillment',headers={'Authorization':'Bearer '+tok},json={'requestId':rid,'inputs':[{'intent':'action.devices.'+intent,'payload':body}]}).json()['payload']
  ents={d['id']:d for d in req('SYNC',{})['devices']};assert 'action.devices.traits.Modes' in ents['boat-speaker']['traits'];assert ents['boat-speaker']['attributes']['commandOnlyModes'];assert 'btn::boat-speaker::movie' not in ents;mid='macro::projector::confirm_shutdown';assert mid in ents
  def execute(device,cmd,params,rid):return req('EXECUTE',{'commands':[{'devices':[{'id':device}],'execution':[{'command':'action.devices.commands.'+cmd,'params':params}]}]},rid)['commands'][0]['status']
  with patch.object(transceiver,'send_raw',AsyncMock(return_value=SimpleNamespace(ok=True,simulated=True,latency_ms=1))) as tx:
   assert execute('boat-speaker','SetModes',{'updateModeSettings':{'sound_mode':'music'}},'m')=='SUCCESS';assert execute(mid,'ActivateScene',{},'shutdown')=='SUCCESS' and tx.await_count==3;assert execute(mid,'ActivateScene',{},'shutdown')=='ERROR' and tx.await_count==3
 print('PASS: optional sound presets, no duplicate scenes, shutdown twice only and duplicate request suppressed')
