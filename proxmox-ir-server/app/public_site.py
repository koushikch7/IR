"""Public, read-only service information. Fixed paths only; no app DB access."""
from html import escape
from pathlib import Path
import os,re
from fastapi import HTTPException,Request
from fastapi.responses import FileResponse,HTMLResponse
ROOT=Path(__file__).parent/'site'
from app.site_shell import document
ASSETS={'/brand/'+f:ROOT/'brand'/f for f in ('logo.svg','icon-32.png','icon-144.png','icon-180.png','icon-192.png','icon-512.png')}
ASSETS.update({'/favicon.ico':ROOT/'brand/favicon.ico','/brand/public.css':ROOT/'public.css','/brand/responsive.css':ROOT.parent/'static/responsive.css'})
ASSETS['/brand/header.css']=ROOT/'header.css'
ASSETS['/brand/header.js']=ROOT/'header.js'
ASSETS['/brand/theme.css']=ROOT/'theme.css'
PUBLIC=frozenset(ASSETS)|{'/','/home','/privacy','/guide'}

def public_page(page,who=None):
    assert page in ('home','privacy','guide')
    title={'home':'Company and product','privacy':'Privacy policy','guide':'About & guide'}[page];body=(ROOT/(page+'.html')).read_text();operator=escape(os.getenv('PUBLIC_OPERATOR_NAME','The administrator of this IR Console installation'));mail=os.getenv('PUBLIC_PRIVACY_EMAIL','').strip();contact=(f'Contact the operator at <a href="mailto:{escape(mail,quote=True)}">{escape(mail)}</a>.' if re.fullmatch(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}',mail) else 'Contact the administrator who gave you access to this installation. A dedicated public privacy contact has not yet been published.');body=body.replace('{{OPERATOR}}',operator).replace('{{CONTACT}}','<!--email_off-->'+contact+'<!--/email_off-->')
    return HTMLResponse(document(f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="IR Console learns infrared remote buttons for browser and optional Google Home control. Learn how it works and how data is used."><title>{title} · IR Console</title><link rel="stylesheet" href="/brand/public.css?v=shell2"></head><body class="public-site"><!--SITE_HEADER--><main class="public-main" id="main" tabindex="-1">{body}</main><footer class="public-foot"><span>IR Console · Infrared remote control</span><a href="/privacy#contact">Privacy contact</a></footer></body></html>''',page,who),headers={'Cache-Control':'private, no-store','Vary':'Cookie, Authorization','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'})

def install(app,identity):
    @app.api_route('/',methods=['GET','HEAD'],include_in_schema=False)
    @app.api_route('/home',methods=['GET','HEAD'],include_in_schema=False)
    def home(request:Request):return public_page('home',identity(request))
    @app.api_route('/privacy',methods=['GET','HEAD'],include_in_schema=False)
    def privacy(request:Request):return public_page('privacy',identity(request))
    @app.api_route('/guide',methods=['GET','HEAD'],include_in_schema=False)
    def guide(request:Request):return public_page('guide',identity(request))
    @app.api_route('/favicon.ico',methods=['GET','HEAD'],include_in_schema=False)
    @app.api_route('/brand/{asset}',methods=['GET','HEAD'],include_in_schema=False)
    def asset_file(request:Request):
        p=ASSETS.get(request.url.path)
        if not p or not p.is_file():raise HTTPException(404)
        return FileResponse(p,headers={'X-Content-Type-Options':'nosniff'})
