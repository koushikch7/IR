"""Single-worker admin console. State is private to the service account."""
import secrets, hashlib, json, os, tempfile, time, hmac
import base64
from typing import Literal
from collections import deque
from app import accounts
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, SecretStr, StrictBool

class Login(BaseModel):
    password: SecretStr
class Credentials(Login):
    username: str = Field(default="admin", min_length=1, max_length=64)
class Create(Credentials):
    username: str = Field(min_length=1,max_length=64)
    role: Literal["admin","user"]
class Access(BaseModel):
    username: str = Field(min_length=1,max_length=64)
    member: StrictBool
    devices: list[str] = Field(max_length=4096)
class Rotate(Login):
    new_password: SecretStr
class Google(Login):
    project: str = Field(pattern=r'^[a-z][a-z0-9-]{4,28}[a-z0-9]$')
    client: str = Field(min_length=3,max_length=128,pattern=r'^[A-Za-z0-9._-]+$')
    secret: SecretStr

def install(app,oauth,dbpath):
    path=Path(dbpath).with_suffix('.settings.json'); state=json.loads(path.read_text()) if path.exists() else {}; attempts=deque(); bootstrap=oauth.verify_admin_password
    accounts.initialize(dbpath)
    allow_basic=os.environ.get("IR_ALLOW_BASIC", "false").lower()=="true"
    def save(**changes):
        data={**state,**changes}; fd,tmp=tempfile.mkstemp(dir=path.parent)
        try:
            with os.fdopen(fd,'w') as f: json.dump(data,f);f.flush();os.fsync(f.fileno())
            os.replace(tmp,path);state.update(changes)
        finally:
            Path(tmp).unlink(missing_ok=True)
    def legacy_owner(pw):
        if len(pw)>256:return False
        if 'hash' not in state:return bootstrap(pw)
        return hmac.compare_digest(hashlib.scrypt(pw.encode(),salt=bytes.fromhex(state['salt']),n=16384,r=8,p=1).hex(),state['hash'])
    def verify_login(username,password):
        now=time.monotonic()
        while attempts and now-attempts[0]>=60: attempts.popleft()
        if len(attempts)>=10: return False
        ok=accounts.verify(dbpath,username,password,legacy_owner)
        if not ok: attempts.append(now)
        return ok
    oauth.verify_login=verify_login
    oauth.account_identity=lambda username: accounts.account_identity(dbpath,username)
    oauth.verify_admin_password=lambda pw: verify_login('admin',pw)
    def confirm_password(username,password):
        if not verify_login(username,password.get_secret_value()):
            if len(attempts)>=10: raise HTTPException(429,'Too many attempts. Try in a minute.')
            raise HTTPException(403,'Incorrect credentials')
    def confirm(password): confirm_password('admin',password)
    def identity(request):
        who=accounts.session_identity(dbpath,request.cookies.get('__Host-irsession',''))
        if who or not allow_basic: return who
        try:
            scheme,encoded=request.headers.get('authorization','').split(' ',1)
            if scheme.lower()!='basic': return None
            name,pw=base64.b64decode(encoded,validate=True).decode().split(':',1)
        except (ValueError,UnicodeError): return None
        return oauth.account_identity(name) if verify_login(name,pw) else None
    def current(request):
        if hasattr(request.state,'identity'): return request.state.identity
        return identity(request)
    def require(request,*roles):
        who=current(request)
        if not who: raise HTTPException(401,'Sign in required')
        if roles and who['role'] not in roles: raise HTTPException(403,'Insufficient permission')
        return who
    def session(username,new_password=None):
        token=accounts.issue(dbpath,username,new_password)
        resp=JSONResponse({'ok':True})
        resp.set_cookie('__Host-irsession',token,max_age=8*3600,secure=True,httponly=True,samesite='strict',path='/')
        return resp
    def apply():
        if 'google' in state: oauth.project_id,oauth.client_id,oauth.client_secret=state['google'];oauth.jwt_secret=state['signing']
    apply()
    @app.post('/console/login')
    async def login(body:Credentials):
        confirm_password(body.username,body.password)
        return session(body.username)
    @app.get('/console/me')
    async def me(request:Request): return current(request) or {'username':None,'role':None}
    @app.get('/console/access')
    async def access(request:Request): return accounts.access(dbpath,require(request,'owner','admin')['username'])
    @app.post('/console/accounts')
    async def create(request:Request,body:Create):
        accounts.create(dbpath,require(request,'owner','admin'),body.username,body.password.get_secret_value(),body.role)
        return {'ok':True}
    @app.post('/console/access')
    async def change_access(request:Request,body:Access):
        accounts.set_access(dbpath,require(request,'owner','admin')['username'],body.username,body.member,body.devices)
        return {'ok':True}
    @app.post('/console/password')
    async def rotate(request:Request,body:Rotate):
        username=require(request)['username'];confirm_password(username,body.password)
        pw=body.new_password.get_secret_value()
        if pw==body.password.get_secret_value(): raise HTTPException(400,'Choose a different password')
        return session(username,pw)
    @app.post('/console/logout')
    async def logout(request: Request):
        accounts.revoke(dbpath,request.cookies.get('__Host-irsession',''))
        resp=JSONResponse({'ok':True})
        resp.delete_cookie('__Host-irsession',secure=True,httponly=True,samesite='strict',path='/')
        return resp
    @app.get('/console/google')
    async def status(request:Request):
        require(request,"owner")
        return {'project':oauth.project_id,'client':oauth.client_id,'configured':bool(oauth.project_id and oauth.client_id and oauth.client_secret)}
    @app.get('/console/google/discovery')
    async def google_discovery(request:Request):
        who=require(request,"owner","admin")
        visible=accounts.owned_device_ids(dbpath,who["username"])
        from app.core.capture import usable
        from app.services.google_smarthome import native
        appliances=[]; scenes=[]; counts={'appliances':0,'scenes':0,'unlearned':0,'invalid':0,'recovered':0,'voice_off':0}
        for dev in oauth.db.list_devices():
            if dev["id"] not in visible: continue
            traits,attrs,keys,speeds=native(dev)
            buttons=dev.get('buttons',[])
            hints=[]
            if dev['category'] in ('TV','SPEAKER') and 'action.devices.traits.Volume' not in traits:
                missing=[]
                if 'up' not in keys: missing.append('Volume Up')
                if 'down' not in keys: missing.append('Volume Down')
                hints.append('Learn and enable Voice on ' + ' and '.join(missing) + ' to expose a Volume control.')
            if dev['category']=='FAN' and 'action.devices.traits.FanSpeed' not in traits:
                hints.append('Add buttons labeled Speed-1 through Speed-9 (learned with Voice enabled) to expose Fan Speed.')
            if 'action.devices.traits.OnOff' not in traits:
                hints.append('Native On/Off requires separate discrete Power On and Power Off codes; single Power toggles remain scenes.')
            eligible_scenes=0
            for b in buttons:
                raw=b.get('raw_pulses_us') or []
                clean=usable(raw)
                if not b.get('learned'):
                    counts['unlearned']+=1
                elif not clean:
                    counts['invalid']+=1
                elif len(clean)!=len(raw):
                    counts['recovered']+=1
                if not b.get('expose_as_google_action'):
                    counts['voice_off']+=1
                elif b.get('learned') and clean and b.get('voice_shortcut'):
                    eligible_scenes+=1
                    counts['scenes']+=1
                    scenes.append({
                        'id':f"btn::{dev['id']}::{b['key_slug']}",
                        'device_id':dev['id'],
                        'device_name':dev['name'],
                        'label':b['label'],
                        'group':b.get('group_name','custom'),
                        'recovered':len(clean)!=len(raw),
                        'phrase':f"Hey Google, activate {dev['name']} {b['label']}",
                    })
            from app.services.projector_macro import power_key
            if power_key(dev):
                eligible_scenes+=1;counts['scenes']+=1;scenes.append({'id':'macro::'+dev['id']+'::confirm_shutdown','device_id':dev['id'],'device_name':dev['name'],'label':'Confirm Shutdown','group':'sequence','recovered':False,'phrase':'Hey Google, activate '+dev['name']+' Confirm Shutdown'})
            if traits:
                counts['appliances']+=1
            appliances.append({
                'id':dev['id'],
                'name':dev['name'],
                'room':dev['room'],
                'category':dev['category'],
                'google_type':dev['google_type'],
                'eligible':bool(traits),
                'traits':[t.rsplit('.',1)[-1] for t in traits],
                'speed_names':sorted(speeds),
                'missing_hints':hints,
                'scene_count':eligible_scenes,
                'total_buttons':len(buttons),
            })
        last_sync=getattr(app.state,'last_google_sync',None)
        if not last_sync or last_sync.get('username')!=who['username']: last_sync=None
        return {'last_sync':last_sync,'appliances':appliances,'scenes':scenes,'summary':counts}
    @app.post('/console/google')
    async def google(request:Request,body:Google):
        require(request,"owner")
        confirm(body.password);secret=body.secret.get_secret_value().strip()
        if not secret and [body.project,body.client]==list(state.get('google',[])[:2]) and oauth.client_secret: return {'ok':True}
        if not secret:raise HTTPException(400,'Enter a client secret for the first save or a different project/client. Use Generate secret to create one.')
        if not 8<=len(secret)<=256 or not secret.isascii() or not secret.isprintable() or any(x.isspace() for x in secret):raise HTTPException(400,'Use a random ASCII client secret of 8–256 characters')
        save(google=[body.project,body.client,secret],signing=secrets.token_hex(32));apply();oauth.db.revoke_all_tokens();return {'ok':True}
    from app.studio import install as install_studio
    def studio_settings(request:Request):
        if request.url.path.rstrip("/")=="/studio/ai": require(request,"owner")
    router=APIRouter(dependencies=[Depends(studio_settings)])
    install_studio(router,oauth.db,state,save,confirm)
    app.include_router(router)
    return identity
