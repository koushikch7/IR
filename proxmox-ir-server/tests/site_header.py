"""The shared header is correct at first paint; public responses never cache account identity."""
import os,sys,tempfile,re,secrets
from pathlib import Path
from html.parser import HTMLParser
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
class Markup(HTMLParser):
    def __init__(self):super().__init__();self.ids={};self.active=[];self.links=[]
    def handle_starttag(self,t,attrs):
        a=dict(attrs)
        if a.get('id'):assert a['id'] not in self.ids;self.ids[a['id']]=a
        if t=='a':self.links.append(a['href']);self.active+=([a['href']] if a.get('aria-current')=='page' else [])
with tempfile.TemporaryDirectory() as tmp:
    pw=secrets.token_urlsafe(28);os.environ.update(DB_PATH=tmp+'/test.db',ADMIN_PASSWORD=pw,IR_ADAPTER='mock',IR_ALLOW_BASIC='false',GOOGLE_PROJECT_ID='test-project',OAUTH_CLIENT_ID='testclient',OAUTH_CLIENT_SECRET=secrets.token_urlsafe(30));from app.main import app
    with TestClient(app,base_url='https://testserver') as c:
        paths={'/':'/','/home':'/','/privacy':'/privacy','/controller':'/controller','/about':'/controller','/guide':None,'/oauth/authorize?client_id=testclient&redirect_uri=https://oauth-redirect.googleusercontent.com/r/test-project':'/controller'}
        for signed in [False,True,False]:
            if signed:c.post('/console/login',json={'username':'admin','password':pw},headers={'X-IR-UI':'1'}).raise_for_status()
            else:c.cookies.clear()
            for path,active in paths.items():
                r=c.get(path);r.raise_for_status();doc=r.text;assert 'no-store' in r.headers['cache-control'];headers=re.findall(r'<header class="ir-mast">.*?</header>',doc,re.S);assert len(headers)==1;p=Markup();p.feed(headers[0]);assert p.active==([active] if active else []);assert '/guide#accessibility' in p.links;assert p.ids['siteTheme']['role']=='switch';login=('id="login-form"' in doc);assert ('siteLogout' in p.ids)==signed and ('siteLogin' in p.ids)==(not signed and not login);assert ('id="siteIdentity">admin<' in headers[0])==signed;assert doc.count('/brand/theme.css')==doc.count('/brand/header.js')==1;assert doc.index('/brand/header.js')<doc.index('rel="stylesheet"');skip=re.search(r'class="shell-skip" href="#([\w-]+)"',doc)[1];assert 'id="'+skip+'"' in doc
        assert c.get('/api/v1/devices').status_code==401
    print('PASS: first-response role/action/username, selected tabs, public privacy/cache isolation, accessibility and skip links, one early theme bootstrap across all page states.')
