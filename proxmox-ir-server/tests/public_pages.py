"""Public certification-site boundaries. No network, real accounts, USB or live data."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
import os,tempfile,secrets,struct,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
class Page(HTMLParser):
    def __init__(self):super().__init__();self.assets=[];self.pages=[];self.current=[];self.ids=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
        if tag=='a':
            self.pages.append(a.get('href'));self.current.extend([a.get('href')] if a.get('aria-current')=='page' else [])
        if tag in ('link','img','script'):self.assets.append(a.get('href') or a.get('src'))
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(IR_ADAPTER='mock',DB_PATH=tmp+'/test.db',ADMIN_PASSWORD=secrets.token_urlsafe(20),PUBLIC_OPERATOR_NAME='Example Test Operator',PUBLIC_PRIVACY_EMAIL='privacy@example.invalid')
    from app.main import app
    from app.public_site import ASSETS
    with TestClient(app,base_url='https://testserver') as c:
        for page in ['/','/home','/privacy']:
            r=c.get(page);assert r.status_code==200 and r.headers['content-type'].startswith('text/html');p=Page();p.feed(r.text);assert p.current==['/' if page=='/home' else page];assert set(['/controller','/privacy','/'])<=set(p.pages);assert len(p.ids)==len(set(p.ids));assert all(c.get(url).status_code==200 for url in p.assets if url and url.startswith('/'));assert not any(url and url.startswith('http') for url in p.assets);assert not r.cookies;assert c.head(page).status_code==200;assert c.post(page).status_code==401
        assert 'mailto:privacy@example.invalid' in c.get('/privacy').text
        for u in ASSETS:assert c.head(u).status_code==200,u
        for n in (32,144,180,192,512):
            blob=c.get(f'/brand/icon-{n}.png').content;assert blob[:8]==b'\x89PNG\r\n\x1a\n' and struct.unpack('>II',blob[16:24])==(n,n)
        for path in ['/api/v1/devices','/exports/learned.json','/console/google','/brand/other','/static/index.html','/static/console.js','/remote-library']:assert c.get(path).status_code==401,path
        assert 'login-form' not in c.get('/').text and 'id="login-form"' in c.get('/controller').text;assert 'Example Test Operator' in c.get('/').text and 'mailto:privacy@example.invalid' in c.get('/').text;c.auth=('admin',os.environ['ADMIN_PASSWORD']);dashboard=c.get('/controller').text;assert all(f'data-tab="{tab}"' in dashboard for tab in ('remote','studio','settings'));assert 'aria-label="Site pages"' in dashboard and 'data-tab="privacy"' not in dashboard
        print('PASS: public HTML page tabs, asset-only allowlist, no account/cookie requirement or third-party resources, PNG/ICO route access, protected controller APIs, configurable privacy contact.')
