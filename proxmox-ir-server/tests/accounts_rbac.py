"""Run with PYTHONPATH=. python tests/accounts_rbac.py. Uses temporary data only."""
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sqlite3
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app import accounts, console


class AccountsTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'mock.db'
        with sqlite3.connect(self.path) as db:
            db.execute("CREATE TABLE devices(id TEXT PRIMARY KEY,name TEXT,owner TEXT DEFAULT 'admin')")
            db.executemany('INSERT INTO devices VALUES (?,?,?)', [('a','Lamp','admin'),('b','TV','bob'),('c','Fan','bob')])
        self.old,self.pw,self.bpw,self.upw=[secrets.token_hex(12) for _ in range(4)]
        salt=secrets.token_bytes(16)
        self.path.with_suffix('.settings.json').write_text(json.dumps(dict(salt=salt.hex(),hash=accounts.digest(self.pw,salt).hex())))
        self.app,self.oauth=self.install()
        self.owner=self.client(self.app);self.user=self.client(self.app);self.bob=self.client(self.app)
        self.assertEqual(self.owner.post('/console/login',json={'password':self.pw}).status_code,200)
        for name,pw,role in [('bob',self.bpw,'admin'),('eve',self.upw,'user')]:
            self.assertEqual(self.create(self.owner,name,pw,role),200)
        for c,n,p in [(self.bob,'bob',self.bpw),(self.user,'eve',self.upw)]:
            self.assertEqual(c.post('/console/login',json=dict(username=n,password=p)).status_code,200)

    def install(self,basic=False):
        app=FastAPI();db=SimpleNamespace(_connect=lambda:sqlite3.connect(self.path),list_devices=lambda:[])
        oauth=SimpleNamespace(db=db,verify_admin_password=lambda pw:hmac.compare_digest(pw,self.old),project_id='',client_id='',client_secret='')
        with patch.dict(os.environ,IR_ALLOW_BASIC=str(basic)): who=console.install(app,oauth,self.path)
        @app.middleware('http')
        async def resolve(request,call_next):
            request.state.identity=who(request)
            return await call_next(request)
        return app,oauth

    def client(self,app):
        c=TestClient(app,base_url='https://testserver');self.addCleanup(c.close);return c

    def create(self,c,n,p,r):return c.post('/console/accounts',json=dict(username=n,password=p,role=r)).status_code
    def grant(self,c,devices,member=True):return c.post('/console/access',json=dict(username='eve',member=member,devices=devices)).status_code

    def test_group_isolation(self):
        self.assertEqual(accounts.allowed_device_ids(self.path,'eve'),set())
        self.assertEqual(accounts.allowed_device_ids(self.path,'admin'),{'a'})
        self.assertEqual(accounts.owned_device_ids(self.path,'bob'),{'b','c'})
        self.assertEqual(self.grant(self.owner,['a']),200);self.assertEqual(self.grant(self.bob,['b']),200)
        self.assertEqual(self.grant(self.bob,['c','a']),400)
        self.assertEqual(accounts.allowed_device_ids(self.path,'eve'),{'a','b'})
        self.assertEqual(self.grant(self.bob,['c']),200)
        view=self.owner.get('/console/access').json()
        self.assertEqual(view['devices'],[{'id':'a','name':'Lamp'}]);self.assertEqual(view['grants'],{'eve':['a']})
        self.assertEqual(view['members'],['eve']);self.assertIn({'username':'eve','role':'user'},view['users'])
        self.assertEqual(self.grant(self.owner,[],False),200)
        self.assertEqual(accounts.allowed_device_ids(self.path,'eve'),{'c'})
        self.assertEqual(self.bob.get('/console/access').json()['grants'],{'eve':['c']})

    def test_role_checks(self):
        self.assertEqual(self.create(self.bob,'guest',self.upw,'user'),200)
        self.assertEqual(self.create(self.bob,'second',self.upw,'admin'),403)
        self.assertEqual(self.create(self.bob,'eve',self.bpw,'user'),409)
        self.assertEqual(self.create(self.owner,'admin',self.bpw,'admin'),409)
        self.assertTrue(self.oauth.verify_login('eve',self.upw))
        self.assertEqual(self.create(self.user,'other',self.upw,'user'),403)
        self.assertEqual(self.grant(self.user,[]),403)
        for route in ('/console/access','/studio/ai','/console/google','/console/google/discovery'):
            self.assertEqual(self.user.get(route).status_code,403)
        self.assertEqual(self.bob.post('/console/google',json=dict(project='project',client='abc',secret='',password=self.pw)).status_code,403)
        self.assertEqual(self.owner.get('/console/google').status_code,200)

    def test_sessions(self):
        other=self.client(self.install()[0]);token=self.user.cookies.get('__Host-irsession')
        other.cookies.set('__Host-irsession',token)
        self.assertEqual(other.get('/console/me').json(),{'username':'eve','role':'user'})
        with sqlite3.connect(self.path) as db:
            self.assertTrue(db.execute('SELECT 1 FROM account_sessions WHERE fingerprint=?',(hashlib.sha256(token.encode()).digest(),)).fetchone())
            self.assertNotIn(token.encode(),self.path.read_bytes())
        new=secrets.token_hex(12)
        self.assertEqual(self.user.post('/console/password',json=dict(username='admin',password=self.upw,new_password=new)).status_code,200)
        self.assertEqual(other.get('/console/me').json(),{'username':None,'role':None})
        self.assertTrue(self.oauth.verify_login('eve',new));self.assertFalse(self.oauth.verify_login('eve',self.upw))
        self.assertTrue(self.oauth.verify_admin_password(self.pw));self.assertFalse(self.oauth.verify_admin_password(self.old))
        self.assertEqual(self.oauth.account_identity('bob'),{'username':'bob','role':'admin'});self.assertIsNone(self.oauth.account_identity('missing'))
        self.assertEqual(self.owner.get('/console/me').json()['role'],'owner')
        with sqlite3.connect(self.path) as db: db.execute('UPDATE account_sessions SET expires=0 WHERE username=?',('admin',))
        self.assertIsNone(self.owner.get('/console/me').json()['role'])

    def test_proxy_and_basic(self):
        auth=('admin',self.pw);legacy=self.client(self.install(True)[0]);token=self.user.cookies.get('__Host-irsession')
        self.assertEqual(legacy.get('/console/me',auth=auth).json()['role'],'owner')
        legacy.cookies.set('__Host-irsession',token)
        self.assertEqual(legacy.get('/console/me',auth=auth).json()['role'],'user')
        self.assertEqual(self.user.post('/console/logout',auth=auth).status_code,200)
        self.assertIsNone(self.user.get('/console/me',auth=auth).json()['role'])
        self.assertIsNone(legacy.get('/console/me').json()['role'])

    def test_owner_rotation_and_discovery(self):
        new=secrets.token_hex(12)
        self.assertEqual(self.owner.post('/console/password',json=dict(password=self.pw,new_password=new)).status_code,200)
        _,fresh=self.install()
        self.assertTrue(fresh.verify_admin_password(new));self.assertFalse(fresh.verify_admin_password(self.pw))
        self.assertEqual(self.user.get('/console/me').json()['role'],'user')
        self.oauth.db.list_devices=lambda:[dict(id=d,name=d,room='test',category='TV',google_type='TV',buttons=[]) for d in ('a','b')]
        self.app.state.last_google_sync={'appliances':2}
        for client, expected in [(self.owner,'a'),(self.bob,'b')]:
            view=client.get('/console/google/discovery').json()
            self.assertEqual([d['id'] for d in view['appliances']],[expected]);self.assertIsNone(view['last_sync'])

    def test_throttle(self):
        for _ in range(10): self.oauth.verify_login('bob',self.old)
        self.assertFalse(self.oauth.verify_login('bob',self.bpw))
        self.assertEqual(self.bob.post('/console/login',json=dict(username='bob',password=self.bpw)).status_code,429)


if __name__=='__main__': unittest.main()
