"""Offline acceptance test. Only temporary mock state; no network or hardware."""
import os,tempfile,secrets,httpx,base64,json
from unittest.mock import patch
from fastapi.testclient import TestClient
from html.parser import HTMLParser
class Tags(HTMLParser):
 def __init__(self):super().__init__();self.ids=[]
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if 'id' in a:self.ids.append(a['id'])
with tempfile.TemporaryDirectory() as tmp:
 pw=secrets.token_hex(24);os.environ.update(DB_PATH=tmp+'/ir.db',ADMIN_PASSWORD=pw,IR_ADAPTER='mock',GOOGLE_PROJECT_ID='test-project',OAUTH_CLIENT_ID='testclient',OAUTH_CLIENT_SECRET=secrets.token_hex(20))
 from app.main import app,db,oauth
 with TestClient(app,base_url='https://testserver') as c:
  h={'X-IR-UI':'1'}; c.post('/console/login',headers=h,json={'password':pw}).raise_for_status();t=Tags();t.feed(c.get('/controller').text);assert len(t.ids)==len(set(t.ids));assert set('studio batch grid rows remoteLibrary scenePreview about aiform scan organize'.split())<=set(t.ids)
  def post(path,**v):return c.post(path,headers=h,json=v)
  assert post('/studio/suggest',labels=['Mute']).status_code==409
  key=secrets.token_urlsafe(26);post('/studio/ai',password=pw,key=key,model='gemini-2.5-flash').raise_for_status();assert key not in c.get('/studio/ai').text
  items=[{'label':'Mute','group':'volume','row':1,'col':2},{'label':'Volume +','group':'volume','row':2,'col':3}];out={'candidates':[{'content':{'parts':[{'text':json.dumps({'buttons':items})}]}}]};sent=[]
  async def fake(self,url,**kw):sent.append(kw['json']['contents'][0]['parts'][1]);assert url.startswith('https://generativelanguage.googleapis.com/');return httpx.Response(200,json=out)
  with patch.object(httpx.AsyncClient,'post',fake):
   assert post('/studio/suggest',labels=['Mute','Volume +']).json()['buttons']==items;assert post('/studio/suggest',image=base64.b64encode(b'\xff\xd8\xffsample').decode()).json()['buttons']==items;assert 'inlineData' in sent[-1]
  dev=post('/api/v1/devices',name='Demo remote',category='TV').json()['device']['id'];path='/studio/layout/'+dev;items[1]['voice']=False;r=post(path,buttons=items);r.raise_for_status();buttons=r.json()['buttons'];ids=[b['key'] for b in buttons];assert len(set(ids))==2 and not any(b['learned'] for b in buttons);assert post(path,buttons=[items[0],items[0]]).status_code==400;assert c.get(path).json()['buttons']==buttons
  for k in ids:post(f'/api/v1/devices/{dev}/buttons/{k}/learn').raise_for_status()
  saved=c.get(path).json()['buttons'];assert all(b['learned'] for b in saved);saved[0]['label']='Silence';r=post(path,buttons=saved);assert r.json()['buttons'][0]['key']==ids[0] and r.json()['buttons'][0]['learned'];assert db.get_button(dev,ids[0])['raw_pulses_us']
  post(f'/api/v1/devices/{dev}/buttons/{ids[0]}/google-mapping',shortcut=True).raise_for_status()
  tok=oauth.issue_tokens('admin','testclient')['access_token'];sync=c.post('/api/v1/google/fulfillment',headers={'Authorization':'Bearer '+tok},json={'requestId':'studio-test','inputs':[{'intent':'action.devices.SYNC'}]}).json()['payload']['devices'];assert [(d['name']['name'],d['id']) for d in sync]==[('Demo remote Silence',f'btn::{dev}::{ids[0]}')];assert c.get('/studio/ai').json()['configured'];print('PASS: manual layout, validated label/image suggestion contracts, duplicate rollback, two sequential mock captures, persistent positions, rename preserves signal and stable ID, learned+enabled scene discovery, About and studio controls')
