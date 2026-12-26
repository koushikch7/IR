"""Single-worker admin console. State is private to the service account."""
import secrets, hashlib, json, os, tempfile, time, hmac
from collections import deque
from pathlib import Path
from fastapi import HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field, SecretStr

class Login(BaseModel):
    password: SecretStr
class Rotate(Login):
    new_password: SecretStr
class Google(Login):
    project: str = Field(pattern=r'^[a-z][a-z0-9-]{4,28}[a-z0-9]$')
    client: str = Field(min_length=3,max_length=128,pattern=r'^[A-Za-z0-9._-]+$')
    secret: SecretStr

def install(app,oauth,dbpath):
    path=Path(dbpath).with_suffix('.settings.json'); state=json.loads(path.read_text()) if path.exists() else {}; attempts=deque(); bootstrap=oauth.verify_admin_password
    def save(**changes):
        data={**state,**changes}; fd,tmp=tempfile.mkstemp(dir=path.parent)
        try:
            with os.fdopen(fd,'w') as f: json.dump(data,f);f.flush();os.fsync(f.fileno())
            os.replace(tmp,path);state.update(changes)
        finally:
            Path(tmp).unlink(missing_ok=True)
    def verify(pw):
        if len(pw)>256:return False
        if 'hash' not in state:return bootstrap(pw)
        return hmac.compare_digest(hashlib.scrypt(pw.encode(),salt=bytes.fromhex(state['salt']),n=16384,r=8,p=1).hex(),state['hash'])
    def confirm(pw):
        if not verify(pw.get_secret_value()):raise HTTPException(403,'Incorrect current app password')
    def fingerprint(token):
        return hashlib.sha256(token.encode()).hexdigest()
    def valid_session(req):
        token=req.cookies.get('__Host-irsession','')
        return len(token)==43 and state.get('web_sessions',{}).get(fingerprint(token),0)>time.time()
    def session(resp):
        now=time.time(); token=secrets.token_urlsafe(32)
        active={k:end for k,end in state.get('web_sessions',{}).items() if end>now}
        active[fingerprint(token)]=now+8*3600
        save(web_sessions=active)
        resp.set_cookie('__Host-irsession',token,max_age=8*3600,secure=True,httponly=True,samesite='strict',path='/');return resp
    oauth.verify_admin_password=verify
    def apply():
        if 'google' in state: oauth.project_id,oauth.client_id,oauth.client_secret=state['google'];oauth.jwt_secret=state['signing']
    apply()
    @app.post('/console/login')
    async def login(body:Login):
        now=time.monotonic()
        while attempts and now-attempts[0]>60:attempts.popleft()
        if len(attempts)>=10:raise HTTPException(429,'Too many attempts. Try in a minute.')
        attempts.append(now);confirm(body.password);return session(JSONResponse({'ok':True}))
    @app.post('/console/password')
    async def rotate(body:Rotate):
        confirm(body.password);p=body.new_password.get_secret_value()
        if not 8<=len(p)<=128 or verify(p):raise HTTPException(400,'Choose a different password, 8–128 characters long')
        salt=secrets.token_bytes(16);save(salt=salt.hex(),hash=hashlib.scrypt(p.encode(),salt=salt,n=16384,r=8,p=1).hex(),web_sessions={});return session(JSONResponse({'ok':True}))
    @app.post('/console/logout')
    async def logout(request: Request):
        token=request.cookies.get('__Host-irsession','')
        if token:
            fp=fingerprint(token)
            sessions=dict(state.get('web_sessions',{}))
            if fp in sessions:
                sessions.pop(fp,None)
                save(web_sessions=sessions)
        resp=JSONResponse({'ok':True})
        resp.delete_cookie('__Host-irsession',secure=True,httponly=True,samesite='strict',path='/')
        return resp
    @app.get('/console/google')
    async def status():return {'project':oauth.project_id,'client':oauth.client_id,'configured':bool(oauth.project_id and oauth.client_id and oauth.client_secret)}
    @app.get('/console/google/discovery')
    async def google_discovery():
        from app.core.capture import usable
        from app.services.google_smarthome import native
        appliances=[]; scenes=[]; counts={'appliances':0,'scenes':0,'unlearned':0,'invalid':0,'recovered':0,'voice_off':0}
        for dev in oauth.db.list_devices():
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
                elif b.get('learned') and clean:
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
        return {'last_sync':getattr(app.state,'last_google_sync',None),'appliances':appliances,'scenes':scenes,'summary':counts}
    @app.post('/console/google')
    async def google(body:Google):
        confirm(body.password);secret=body.secret.get_secret_value().strip()
        if not secret and [body.project,body.client]==list(state.get('google',[])[:2]) and oauth.client_secret: return {'ok':True}
        if not secret:raise HTTPException(400,'Enter a client secret for the first save or a different project/client. Use Generate secret to create one.')
        if not 8<=len(secret)<=256 or not secret.isascii() or not secret.isprintable() or any(x.isspace() for x in secret):raise HTTPException(400,'Use a random ASCII client secret of 8–256 characters')
        save(google=[body.project,body.client,secret],signing=secrets.token_hex(32));apply();oauth.db.revoke_all_tokens();return {'ok':True}
    from app.studio import install as install_studio
    install_studio(app,oauth.db,state,save,confirm)
    return valid_session
