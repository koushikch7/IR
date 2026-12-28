from __future__ import annotations
import html
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.adapters.bluetooth_adapter import BluetoothTransportAdapter
from app.adapters.elksmart_adapter import ElkSmartUSBAdapter
from app.core.db import Database, owned_device_id
from app.services.google_smarthome import (
    build_query_payload,
    build_sync_payload,
    fire_button,
    handle_execute,
)
from app.services.oauth_server import OAuthService

DB_PATH = os.getenv("DB_PATH", "/data/ir_studio.db")
CONFIG_PATH = os.getenv("CONFIG_PATH", "config/usb_pids.yaml")
IR_ADAPTER_MODE = os.getenv("IR_ADAPTER", "elksmart").lower()
AUTOMATION_API_KEY = os.getenv("AUTOMATION_API_KEY", "").strip()

db = Database(DB_PATH)
transceiver = ElkSmartUSBAdapter(
    transceiver_id="living-room-usb",
    config_path=CONFIG_PATH,
    force_mock=(IR_ADAPTER_MODE == "mock"),
)
bluetooth = BluetoothTransportAdapter()
oauth = OAuthService(db)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await transceiver.connect()
    import asyncio
    from contextlib import suppress
    watcher=asyncio.create_task(transceiver.monitor())
    try: yield
    finally:
        watcher.cancel()
        with suppress(asyncio.CancelledError): await watcher
        await transceiver.close()


app = FastAPI(title="Ocrustar AI IR Server", version="1.0.0", lifespan=lifespan)

allowed_origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://127.0.0.1:8080,http://localhost:8080").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)

STATIC_DIR = Path(__file__).parent / "static"
if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")
    return slug or "custom_btn"


# Browser Basic auth is used only over an SSH-forwarded socket or HTTPS.
from starlette.routing import Match
from app import accounts
from collections import deque
from time import monotonic
from urllib.parse import urlsplit
from app.console import install
identity=install(app,oauth,DB_PATH)
failures = deque(maxlen=10)
from app.site_shell import controller_html
from app.public_site import PUBLIC, install as install_public_site
install_public_site(app,identity)

# Keys are registered route templates, never URL prefixes. Unknown method/route
# combinations (including unmatched slash variants) never reach the router.
VIEW = {
    ('POST','/api/v1/devices/{device_id}/confirm-shutdown'),
    ('GET','/controller'), ('GET','/about'), ('GET','/api/v1/devices'),
    ('GET','/studio/layout/{did}'), ('POST','/api/v1/devices/{device_id}/buttons/{key_slug}/send'),
    ('POST','/console/password'), ('POST','/console/logout'),
}
MANAGE = {
    ('POST','/api/v1/devices/{device_id}/buttons/{key}/google-mapping'),
    ('GET','/console/access'), ('POST','/console/access'), ('POST','/console/accounts'),
    ('GET','/console/google/discovery'), ('GET','/studio/starters'), ('POST','/studio/starters'),
    ('POST','/studio/suggest'), ('POST','/studio/layout/{did}'), ('GET','/remote-library'),
    ('GET','/exports/learned.json'), ('GET','/exports/file/{did}/{filename}'), ('GET','/exports/flipper/{did}'),
    ('POST','/api/v1/devices'), ('DELETE','/api/v1/devices/{device_id}'),
    ('POST','/api/v1/devices/{device_id}/rename'), ('POST','/api/v1/devices/{device_id}/buttons'),
    ('POST','/api/v1/devices/{device_id}/buttons/{key_slug}/learn'),
    ('POST','/api/v1/devices/{device_id}/buttons/{key}/duplicate'),
    ('POST','/api/v1/devices/{device_id}/buttons/{key}/rename'),
    ('DELETE','/api/v1/devices/{device_id}/buttons/{key}'),
    ('GET','/healthz'), ('GET','/readyz'),
}
OWNER = {('GET','/api/v1/audit'), ('GET','/console/google'), ('POST','/console/google'),
         ('GET','/studio/ai'), ('POST','/studio/ai'), ('GET','/api/v1/bluetooth/scan')}
LINK = {('GET','/oauth/authorize'), ('POST','/oauth/authorize'), ('POST','/oauth/token'),
        ('POST','/api/v1/google/fulfillment')}

def device_ids(who):
    lookup = accounts.allowed_device_ids if who['role']=='user' else accounts.owned_device_ids
    return lookup(DB_PATH,who['username'])

def matched_route(routes, scope):
    for route in routes:
        match, child = route.matches(scope)
        if match == Match.FULL:
            if hasattr(route, 'original_router'):
                # FastAPI 0.168 keeps included APIRouters in the route tree.
                return matched_route(route.original_router.routes, scope)
            return (scope['method'], route.path), child.get('path_params', {})
    return None, {}

@app.middleware('http')
async def private_ui(request, call_next):
    path, method = request.url.path, request.method
    if method in ('GET','HEAD') and path in PUBLIC: return await call_next(request)
    key, params = matched_route(app.routes, request.scope)
    if key in LINK:
        if not oauth.project_id or not oauth.client_secret or not oauth.client_id:
            return JSONResponse({'detail':'Google linking not configured'}, status_code=503)
        if key == ('POST','/oauth/authorize'):
            while failures and monotonic()-failures[0]>60: failures.popleft()
            if len(failures)>=10: return JSONResponse({'detail':'Try later'},status_code=429)
            failures.append(monotonic())
        return await call_next(request)
    who = request.state.identity = identity(request)
    auth_route = key in {('GET','/console/me'), ('POST','/console/login')}
    if not who and not auth_route:
        if key in {('GET','/controller'), ('GET','/about')}:
            return HTMLResponse(controller_html((STATIC_DIR/'login.html').read_text(),login=True),headers={'Cache-Control':'no-store'})
        return JSONResponse({'detail':'Sign in required'},status_code=401)
    origin=request.headers.get('origin')
    if method not in ('GET','HEAD') and (request.headers.get('X-IR-UI')!='1' or (origin and urlsplit(origin).netloc!=request.headers.get('host'))):
        return JSONResponse({'detail':'Invalid control request'},status_code=403)
    if not auth_route:
        role = who['role']
        asset = key in {('GET','/static'),('HEAD','/static')} and path in {
            '/static/'+name for name in ('access.js','console.js','studio.js','design.css','responsive.css','handbook.css','remote.svg')}
        if not (asset or key in VIEW or (role in ('owner','admin') and key in MANAGE) or (role=='owner' and key in OWNER)):
            return JSONResponse({'detail':'Forbidden'},status_code=403)
        request.state.device_ids = device_ids(who)
        did = params.get('device_id',params.get('did'))
        if did is not None and did not in request.state.device_ids:
            return JSONResponse({'detail':'Unknown device'},status_code=404)
    result=await call_next(request);result.headers['Cache-Control']='no-store';return result

class CreateDeviceBody(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    room: str = Field(default="Living Room", max_length=40)
    category: str = Field(pattern="^(TV|SPEAKER|FAN|AC_UNIT|SETTOP)$")
    brand: str = Field(default="", max_length=40)
    model: str = Field(default="", max_length=40)
    transport: str = Field(default="ir_usb", pattern="^(ir_usb|bluetooth)$")
    bluetooth_mac: str | None = None
    has_discrete_power: bool = False


class UpsertButtonBody(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    group_name: str = Field(default="custom", max_length=24)
    action_hint: str = Field(default="CUSTOM", max_length=40)
    expose_as_google_action: bool = True


GOOGLE_TYPES = {
    "TV": "action.devices.types.TV",
    "SPEAKER": "action.devices.types.SPEAKER",
    "FAN": "action.devices.types.FAN",
    "AC_UNIT": "action.devices.types.AC_UNIT",
    "SETTOP": "action.devices.types.SETTOP",
}


from app.remote_library import install as install_library, render as render_library
install_library(app,DB_PATH)
from app.presets import install as install_presets
install_presets(app,db)

@app.get("/controller", response_class=HTMLResponse)
async def serve_pwa(request:Request):
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        return HTMLResponse("<h1>Ocrustar IR Server running</h1>")
    return HTMLResponse(controller_html(index_file.read_text(encoding="utf-8"),request.state.identity).replace("<!--REMOTE_LIBRARY-->",render_library(DB_PATH,request.state.device_ids) if request.state.identity["role"] != "user" else ""))


@app.get('/about',response_class=HTMLResponse)
async def about(request:Request):
    return HTMLResponse(controller_html((STATIC_DIR/'handbook.html').read_text(encoding='utf-8'),request.state.identity,target='guide'))

@app.get("/healthz")
async def healthz():
    return {"status": "ok", "service": "ocustar-ir-server"}


@app.get("/readyz")
async def readyz(request:Request):
    ir_health = await transceiver.health_check()
    bt_health = await bluetooth.health_check()
    return {
        "status": "ready",
        "ir_hardware": ir_health.__dict__,
        "bluetooth_future": bt_health.__dict__,
        "device_count": len(request.state.device_ids),
    }


@app.get("/api/v1/devices")
async def api_list_devices(request:Request):
    from app.core.capture import usable
    devices=db.list_devices(request.state.device_ids)
    from app.services.projector_macro import power_key
    for dev in devices:
        dev['confirm_shutdown']=bool(power_key(dev))
        for b in dev['buttons']:
            raw=b.get('raw_pulses_us') or []
            clean=usable(raw) if b.get('learned') else []
            b['replayable']=bool(b.get('learned') and clean)
            if request.state.identity['role']=='user':
                b.pop('raw_pulses_us',None)
                b.pop('frequency_hz',None)
            if not b.get('learned'):
                b['capture_state']='unlearned'
            elif not clean:
                b['capture_state']='invalid'
            elif len(clean)!=len(raw):
                b['capture_state']='recovered_nec'
            else:
                b['capture_state']='usable'
    return {"devices": devices}


@app.post("/api/v1/devices")
async def api_create_device(body: CreateDeviceBody, request: Request):
    dev_id = owned_device_id(request.state.identity["username"], _slugify(body.name))
    if db.get_device(dev_id):
        raise HTTPException(status_code=409, detail=f"Device '{dev_id}' already exists.")
    dev = db.create_device(
        {
            "id": dev_id,
            "owner": request.state.identity["username"],
            "name": body.name.strip(),
            "room": body.room.strip(),
            "category": body.category,
            "google_type": GOOGLE_TYPES[body.category],
            "brand": body.brand.strip(),
            "model": body.model.strip(),
            "transport": body.transport,
            "bluetooth_mac": body.bluetooth_mac,
            "has_discrete_power": body.has_discrete_power,
            "state": {"on": False},
        }
    )
    db.log_audit("ui", "ADD_DEVICE", f"Created {dev['name']} ({dev['transport']})")
    return {"device": dev}


class RenameDevice(BaseModel):
    name: str = Field(min_length=1, max_length=60)

@app.post('/api/v1/devices/{device_id}/rename')
def rename_device(device_id: str, body: RenameDevice, request: Request):
    name=body.name.strip()
    if not name: raise HTTPException(400,'Name cannot be blank')
    with db._lock, db._connect() as conn:
        if conn.execute('SELECT 1 FROM devices WHERE lower(name)=lower(?) AND id<>? AND owner=?',(name,device_id,request.state.identity['username'])).fetchone():
            raise HTTPException(409,'Device name already in use')
        if not conn.execute('UPDATE devices SET name=? WHERE id=?',(name,device_id)).rowcount:
            raise HTTPException(404,'Unknown device')
    return {'id':device_id,'name':name}

class ButtonName(BaseModel):
    name: str = Field(min_length=1,max_length=40)


def edit_button_name(device_id,key,name,duplicate):
    import secrets,time
    label=name.strip()
    if not label or not label.isprintable():raise HTTPException(400,'Enter a printable button name')
    with db._lock,db._connect() as conn:
        conn.execute('BEGIN IMMEDIATE')
        row=conn.execute('SELECT * FROM buttons WHERE device_id=? AND key_slug=?',(device_id,key)).fetchone()
        if not row:raise HTTPException(404,'Unknown control')
        others=conn.execute('SELECT label,key_slug FROM buttons WHERE device_id=?',(device_id,))
        if any(r['label'].casefold()==label.casefold() and (duplicate or r['key_slug']!=key) for r in others):raise HTTPException(409,'That remote already has a control with this name')
        if duplicate:
            new_key='key_'+secrets.token_hex(8)
            conn.execute('INSERT INTO buttons (id,device_id,key_slug,label,group_name,action_hint,expose_as_google_action,frequency_hz,raw_pulses_json,learned,quality_score,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',(f'{device_id}:{new_key}',device_id,new_key,label,row['group_name'],row['action_hint'],row['expose_as_google_action'],row['frequency_hz'],row['raw_pulses_json'],row['learned'],row['quality_score'],time.time()))
        else:
            new_key=key;conn.execute('UPDATE buttons SET label=?,updated_at=? WHERE id=?',(label,time.time(),row['id']))
    return {'key':new_key,'label':label}

@app.post('/api/v1/devices/{device_id}/buttons/{key}/duplicate')
def duplicate_button(device_id:str,key:str,body:ButtonName):return edit_button_name(device_id,key,body.name,True)

@app.post('/api/v1/devices/{device_id}/buttons/{key}/rename')
def rename_button(device_id:str,key:str,body:ButtonName):return edit_button_name(device_id,key,body.name,False)

class GoogleMapping(BaseModel):
    shortcut: bool
    sound_mode: str | None=None

@app.post('/api/v1/devices/{device_id}/buttons/{key}/google-mapping')
def button_mapping(device_id:str,key:str,body:GoogleMapping):
    dev=db.get_device(device_id);b=db.get_button(device_id,key)
    if not dev or not b:raise HTTPException(404,'Unknown control')
    hint=b['action_hint']
    if body.sound_mode is not None:
        if dev['category']!='SPEAKER' or body.sound_mode not in ('','movie','music','news','sports'):raise HTTPException(400,'Invalid speaker sound mode')
        if body.sound_mode and any(x['learned'] and x['key_slug']!=key and x['action_hint']=='EQ:'+body.sound_mode for x in dev['buttons']):raise HTTPException(409,'Mode already assigned to another button')
        hint='EQ:'+body.sound_mode if body.sound_mode else ('CUSTOM' if hint.startswith('EQ:') else hint)
    with db._lock,db._connect() as c:c.execute('UPDATE buttons SET voice_shortcut=?,action_hint=? WHERE device_id=? AND key_slug=?',(int(body.shortcut),hint,device_id,key))
    return {'ok':True}

@app.post('/api/v1/devices/{device_id}/confirm-shutdown')
async def confirm_shutdown(device_id:str):
    from app.services.projector_macro import power_key, send_confirm
    from app.core.capture import usable
    dev=db.get_device(device_id);key=power_key(dev) if dev else None
    if not key:raise HTTPException(409,'No eligible projector shutdown sequence')
    b=key
    try:await send_confirm(transceiver,b['raw_pulses_us'],b['frequency_hz'])
    except Exception:raise HTTPException(503,'Sequence interrupted; check projector before trying again')
    return {'ok':True,'simulated':IR_ADAPTER_MODE=='mock'}

@app.delete('/api/v1/devices/{device_id}/buttons/{key}')
def delete_control(device_id:str,key:str):
    if not db.delete_button(device_id,key):raise HTTPException(404,'Unknown button')
    return {'deleted':True}

@app.delete("/api/v1/devices/{device_id}")
async def api_delete_device(device_id: str, request: Request):
    if not db.delete_device(device_id):
        raise HTTPException(status_code=404, detail="Device not found.")
    db.log_audit("ui", "DELETE_DEVICE", device_id)
    return {"deleted": True}


@app.post("/api/v1/devices/{device_id}/buttons")
async def api_upsert_button(device_id: str, body: UpsertButtonBody, request: Request):
    if not db.get_device(device_id):
        raise HTTPException(status_code=404, detail="Device not found.")
    slug = _slugify(body.label)
    btn = db.upsert_button(
        device_id=device_id,
        key_slug=slug,
        label=body.label.strip(),
        group_name=body.group_name.strip(),
        action_hint=body.action_hint.strip(),
        expose_as_google_action=body.expose_as_google_action,
    )
    db.log_audit("ui", "UPSERT_BUTTON", f"{device_id}:{slug}")
    return {"button": btn}


@app.post("/api/v1/devices/{device_id}/buttons/{key_slug}/send")
async def api_send_button(device_id: str, key_slug: str, request: Request):
    try:
        res = await fire_button(device_id, key_slug, db, transceiver, actor="ui")
        return res
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/v1/devices/{device_id}/buttons/{key_slug}/learn")
async def api_learn_button(device_id: str, key_slug: str, request: Request):
    dev = db.get_device(device_id)
    existing = db.get_button(device_id, key_slug)
    if not dev or not existing:
        raise HTTPException(status_code=404, detail="Device or button not found.")
    try:
        signal = await transceiver.receive_raw(timeout_s=8.0)
        if any(t <= 0 for t in signal.raw_pulses_us):
            raise ValueError("Capture contains zero-length pulses. Previous signal kept. Aim the original remote at the dongle, away from bright lights, and press once.")
        if signal.quality_status == "fail" or not signal.raw_pulses_us:
            raise ValueError("Poor capture; previous button preserved")
        btn = db.upsert_button(
            device_id=device_id,
            key_slug=key_slug,
            label=existing["label"],
            group_name=existing["group_name"],
            action_hint=existing["action_hint"],
            expose_as_google_action=existing["expose_as_google_action"],
            frequency_hz=signal.frequency_hz,
            raw_pulses_us=signal.raw_pulses_us,
            learned=True,
            quality_score=signal.quality_score,
        )
        db.log_audit("ui", "LEARN_IR", f"{device_id}:{key_slug} score={signal.quality_score}")
        return {
            "button": btn,
            "quality_score": signal.quality_score,
            "quality_status": signal.quality_status,
            "capture_state": "usable",
            "issues": signal.issues,
            "simulated": signal.simulated,
        }
    except Exception as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/api/v1/bluetooth/scan")
async def api_bt_scan():
    if not bluetooth.enabled:
        return {"enabled": False, "devices": [], "note": "Set BLUETOOTH_ENABLED=true when BlueZ is mounted."}
    return {"enabled": True, "devices": await bluetooth.scan_devices()}


@app.get("/api/v1/audit")
async def api_audit():
    return {"entries": db.list_audit(40)}


# --- Google Home OAuth 2.0 + PKCE Endpoints ---
@app.get("/oauth/authorize", response_class=HTMLResponse)
async def oauth_authorize_form(
    request: Request,
    client_id: str = "",
    redirect_uri: str = "",
    state: str = "",
    code_challenge: str = "",
    code_challenge_method: str = "S256",
):
    if not oauth.is_redirect_allowed(redirect_uri):
        raise HTTPException(status_code=400, detail="Redirect URI is not allowed for this Google Home project.")
    safe = html.escape
    return HTMLResponse(controller_html(
        f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <title>IR Console · Link Google Home</title>
        <style>
        *{{box-sizing:border-box}}body{{font:15px/1.5 system-ui,-apple-system,sans-serif;background:var(--bg);color:var(--ink);display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}}
        .card{{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:28px;max-width:400px;width:100%}}
        small{{display:block;font-size:11px;font-weight:700;letter-spacing:.08em;color:var(--accent);margin-bottom:6px}}
        h1{{font-size:22px;margin:0 0 8px;letter-spacing:-.02em}}p{{font-size:14px;color:var(--ink-soft);margin:0 0 18px}}
        label{{display:block;font-size:13px;font-weight:600;margin-bottom:6px}}
        input,button{{width:100%;font:inherit;padding:11px 12px;border-radius:8px}}
        input{{background:var(--input-bg);color:var(--ink);border:1px solid var(--line-strong);margin-bottom:16px}}
        button{{background:var(--accent);color:#06201b;border:none;font-weight:600;cursor:pointer;min-height:44px}}
        @media(prefers-color-scheme:light){{button{{color:#ffffff}}}}
        button:hover{{background:var(--accent-hover)}}
        input:focus-visible,button:focus-visible{{outline:2px solid var(--accent);outline-offset:2px}}
        </style></head>
        <body class="consent-page"><!--SITE_HEADER--><main class="card" id="main" tabindex="-1"><small>IR Console · Google Home</small><h1>Link your account</h1>
        <p>Enter your controller credentials to allow Google Home to control eligible appliances and voice-enabled buttons.</p>
        <form method="post" action="/oauth/authorize">
        <input type="hidden" name="client_id" value="{safe(client_id)}">
        <input type="hidden" name="redirect_uri" value="{safe(redirect_uri)}">
        <input type="hidden" name="state" value="{safe(state)}">
        <input type="hidden" name="code_challenge" value="{safe(code_challenge)}">
        <input type="hidden" name="code_challenge_method" value="{safe(code_challenge_method)}">
        <label for="username">Username</label>
        <input id="username" name="username" required autocomplete="username">
        <label for="pw">Password</label>
        <input id="pw" type="password" name="password" required autocomplete="current-password">
        <button type="submit">Authorize Google Home</button></form><p><a href="/privacy" target="_blank" rel="noopener">Privacy policy</a></p></main></body></html>""",identity(request)),headers={"Cache-Control":"private, no-store","Vary":"Cookie, Authorization"}
    )


@app.post("/oauth/authorize")
async def oauth_authorize_submit(
    client_id: str = Form(...),
    redirect_uri: str = Form(...),
    state: str = Form(""),
    code_challenge: str = Form(""),
    code_challenge_method: str = Form("S256"),
    password: str = Form(...),
    username: str = Form("admin"),
):
    if not oauth.is_redirect_allowed(redirect_uri):
        raise HTTPException(status_code=400, detail="Disallowed redirect_uri.")
    if client_id != oauth.client_id: raise HTTPException(400,"Unknown client")
    if not oauth.verify_login(username,password):
        raise HTTPException(status_code=401, detail="Invalid credentials.")
    code = oauth.create_auth_code(client_id, redirect_uri, code_challenge or None, code_challenge_method or None, subject=username)
    db.log_audit("oauth", "AUTHORIZE", f"Issued code for {client_id}")
    from urllib.parse import quote
    sep = "&" if "?" in redirect_uri else "?"
    return RedirectResponse(url=f"{redirect_uri}{sep}code={quote(code, safe='')}&state={quote(state, safe='')}", status_code=302)


@app.post("/oauth/token")
async def oauth_token(request: Request):
    # Google supports client_secret_post and client_secret_basic. Never log values.
    from urllib.parse import unquote_plus
    import base64, binascii, logging
    headers={"Cache-Control":"no-store", "Pragma":"no-cache"}
    def error(kind,reason,status=400):
        logging.getLogger("uvicorn.error").warning("OAuth token exchange rejected: %s",reason)
        return JSONResponse({"error":kind},status_code=status,headers=headers)
    if request.headers.get('content-type','').split(';')[0].lower().strip()!='application/x-www-form-urlencoded':
        return error('invalid_request','expected form encoding')
    f=await request.form(); grant=f.get('grant_type',''); cid=f.get('client_id',''); secret=f.get('client_secret',''); auth=request.headers.get('authorization','')
    if auth:
        try:
            scheme,encoded=auth.split(' ',1)
            if scheme.lower()!='basic':raise ValueError
            pair=base64.b64decode(encoded,validate=True).decode('utf-8'); aid,asecret=map(unquote_plus,pair.split(':',1))
            if secret or (cid and cid!=aid):return error('invalid_request','conflicting client authentication methods')
            cid,secret=aid,asecret
        except (ValueError,binascii.Error,UnicodeError):return error('invalid_client','invalid Basic client authentication',401)
    if not cid or not secret:return error('invalid_client','missing client authentication',401)
    if not cid.isascii() or not secret.isascii() or not oauth.verify_client(cid,secret):return error('invalid_client','client authentication rejected',401)
    try:
        if grant=='authorization_code':
            if not f.get('code') or not f.get('redirect_uri'):return error('invalid_request','missing code or redirect URI')
            tokens=oauth.exchange_code(f['code'],cid,secret,f['redirect_uri'],f.get('code_verifier') or None)
        elif grant=='refresh_token':
            if not f.get('refresh_token'):return error('invalid_request','missing refresh token')
            tokens=oauth.refresh(f['refresh_token'],cid,secret)
        else:return error('unsupported_grant_type','unsupported or missing grant type')
    except (PermissionError,UnicodeError):return error('invalid_grant','grant invalid, expired or binding mismatch')
    return JSONResponse(tokens,headers=headers)


# --- Google Smart Home Fulfillment API ---
@app.post("/api/v1/google/fulfillment")
async def google_fulfillment(request: Request):
    try:
        user_id = oauth.verify_bearer(request.headers.get("Authorization"))
    except PermissionError as exc:
        return JSONResponse(status_code=401, content={"error": str(exc)})

    who = oauth.account_identity(user_id)
    if not who: return JSONResponse({'error':'Unknown account'},status_code=401)
    visible = device_ids(who)
    body: dict[str, Any] = await request.json()
    request_id = str(body.get("requestId", ""))
    inputs = body.get("inputs") or []
    if not inputs:
        raise HTTPException(status_code=400, detail="Missing Smart Home inputs array.")

    intent = inputs[0].get("intent", "")
    payload = inputs[0].get("payload") or {}

    if intent == "action.devices.SYNC":
        reply=build_sync_payload(request_id, user_id, db, visible)
        import logging, datetime
        listing=reply['payload']['devices']; scenes=sum(d['type']=='action.devices.types.SCENE' for d in listing)
        appliances=len(listing)-scenes
        app.state.last_google_sync={'username':user_id,'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'appliances':appliances,'scenes':scenes}
        logging.getLogger('uvicorn.error').info('Google SYNC: %d appliances, %d scenes',appliances,scenes)
        return reply

    if intent == "action.devices.QUERY":
        ids = [str(d.get("id", "")) for d in payload.get("devices", [])]
        return build_query_payload(request_id, ids, db,(await transceiver.health_check()).connected, visible)

    if intent == "action.devices.EXECUTE":
        return await handle_execute(request_id, payload.get("commands", []), db, transceiver, visible)

    if intent == "action.devices.DISCONNECT":
        db.disconnect(user_id)
        db.log_audit("google-home", "DISCONNECT", "Revoked linked account tokens")
        return {}

    raise HTTPException(status_code=400, detail=f"Unsupported intent: {intent}")
