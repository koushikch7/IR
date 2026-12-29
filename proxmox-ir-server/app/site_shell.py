"""Shared document-head assets, navigation and initial authorized chrome (no DB calls)."""
from html import escape
import os
ICONS='''<link rel="icon" type="image/svg+xml" href="/brand/logo.svg"><link rel="icon" sizes="32x32" type="image/png" href="/brand/icon-32.png"><link rel="apple-touch-icon" sizes="180x180" href="/brand/icon-180.png">'''
EARLY='<script src="/brand/header.js?v=company1"></script><link rel="stylesheet" href="/brand/theme.css?v=shell2">'
SHARED_HEAD=ICONS+'<link rel="stylesheet" href="/brand/responsive.css?v=shell2"><link rel="stylesheet" href="/brand/header.css?v=shell2">'

def site_header(page,who=None,*,login=False,target='main'):
    nav=(('home','/','Home'),('app','/controller','Controller'),('privacy','/privacy','Privacy'))
    tabs=''.join(f'<a href="{url}"'+(' aria-current="page"' if key==page else '')+f'>{label}</a>' for key,url,label in nav)
    guide='/about' if who else '/guide'
    account=(f'<span id="siteIdentity">{escape(who["username"])}</span><button type="button" id="siteLogout">Sign out</button>' if who else '' if login else '<a href="/controller" id="siteLogin">Sign in</a>')
    return f'''<a class="shell-skip" href="#{target}">Skip to main content</a><header class="ir-mast"><a class="ir-mark" href="/"><img src="/brand/logo.svg" width="42" height="42" alt="">IR Console</a><nav class="site-tabs" aria-label="Site pages">{tabs}</nav><div class="mast-tools"><a href="{guide}">About &amp; guide</a><a href="/guide#accessibility">Accessibility</a><button type="button" id="siteTheme" role="switch" aria-checked="false"><span class="switch-track" aria-hidden="true"></span>Dark mode</button>{account}</div></header>'''

def document(template,page,who=None,*,login=False,target='main'):
    role=escape(who['role'],quote=True) if who else 'guest';user=escape(who['username'],quote=True) if who else ''
    return (template.replace('<html lang="en">',f'<html lang="en" data-role="{role}" data-user="{user}">',1)
        .replace('<meta charset="utf-8">','<meta charset="utf-8">'+EARLY,1)
         .replace('<!--ENV_BANNER-->', '<aside class="preview-tag">DEV PREVIEW · simulated IR only</aside>' if os.getenv('IR_ADAPTER','elksmart').lower()=='mock' else '')
        .replace('<!--SITE_HEADER-->',site_header(page,who,login=login,target=target),1)
        .replace('</head>',SHARED_HEAD+'</head>',1))

def controller_html(template,who=None,**kw):return document(template,'app',who,**kw)
