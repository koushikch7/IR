"""Run inside the Python venv: python tests/editor.py. No live DB or IR."""
import os,sys,tempfile,secrets
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from html.parser import HTMLParser
class SecretField(HTMLParser):
    limits=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='input' and a.get('id')=='gsecret':self.limits=(a.get('minlength'),a.get('maxlength'))
with tempfile.TemporaryDirectory() as t:
    pw=secrets.token_urlsafe(20);os.environ.update(DB_PATH=t+'/test.db',ADMIN_PASSWORD=pw,IR_ADAPTER='mock');from app.main import app,db
    with TestClient(app,base_url='https://testserver') as c:
        c.auth=('admin',pw);h={'X-IR-UI':'1'}
        def post(url,data):return c.post(url,json=data,headers=h)
        p='/api/v1/devices';d=post(p,{'name':'Test remote','category':'TV'}).json()['device']['id'];u=p+'/'+d;lay='/studio/layout/'+d
        items=[dict(label='One',group='power',row=1,col=1),dict(label='Two',group='custom',row=1,col=2)];bs=post(lay,{'buttons':items}).json()['buttons'];key=bs[0]['key'];post(f'{u}/buttons/{key}/learn',{}).raise_for_status();sig=db.get_button(d,key)['raw_pulses_us'];bs[0]['col'],bs[1]['col']=2,1;post(lay,{'buttons':bs}).raise_for_status();post(u+'/rename',{'name':'Renamed'}).raise_for_status();assert db.get_device(d)['name']=='Renamed' and db.get_button(d,key)['raw_pulses_us']==sig and c.get(lay).json()['buttons'][1]['key']==key
        assert post(u+'/rename',{'name':'Projector'}).status_code==409;post(lay,{'buttons':[]}).raise_for_status();assert db.get_button(d,key)['learned'];assert c.delete(f'{u}/buttons/{key}').status_code==403;c.delete(f'{u}/buttons/{key}',headers=h).raise_for_status();assert db.get_button(d,key) is None
        for dev in db.list_devices(): c.delete(p+'/'+dev['id'],headers=h).raise_for_status()
        from app.core.db import Database
        assert not Database(db.db_path).list_devices()
        opts=dict(project='ir-test-project',client='ir-client',password=pw);assert post('/console/google',dict(opts,secret='a'*7)).status_code==400;assert post('/console/google',dict(opts,secret='a'*8)).status_code==200;field=SecretField();field.feed(c.get('/controller').text);assert field.limits==('8','256');print('PASS: rename keeps IDs and pulses, swap persisted, unplace vs delete, CSRF, empty catalog stays empty, 7/8 Google secret boundary.')
