"""Create a NEW device atomically. Templates contain labels only. Clones copy valid signals."""
import re,time
from fastapi import HTTPException,Request
from pydantic import BaseModel,Field
from app.core.capture import usable
from app.core.db import owned_device_id
import json

PROFILES={
 'tv':('TV','TV', ['Power','Input','Home','Back','Menu','Up','Left','OK','Right','Down','Volume+','Mute','Volume-','Channel+','Channel-']),
 'projector':('Projector','TV',['Power','Input','Menu','Back','Up','Left','OK','Right','Down','Brightness','Volume+','Volume-']),
 'soundbar':('Soundbar / speaker','SPEAKER',['Power','Input','Volume+','Mute','Volume-','Bass Up','Bass Down','Movie','Music']),
 'fan':('Ceiling fan','FAN',['Power','Speed-1','Speed-2','Speed-3','Speed-4','Speed-5','Boost','Timer']),
}
class Create(BaseModel):
    source:str=Field(min_length=1,max_length=160)
    name:str=Field(min_length=1,max_length=60)
    room:str=Field(min_length=1,max_length=40)

def group(label):
    if label=='Power':return 'power','POWER_TOGGLE'
    if label in ('Volume+','Volume-','Mute'):return 'volume',{'Volume+':'VOL_UP','Volume-':'VOL_DOWN','Mute':'MUTE_TOGGLE'}[label]
    if label.startswith('Speed-'):return 'fan','FAN_SPEED:'+label[-1]
    if label in ('Left','Right','Up','Down','OK','Back','Menu','Home'):return 'navigation','CUSTOM'
    return 'custom','CUSTOM'

def install(app,db):
    @app.get('/studio/starters')
    def catalog(request:Request):
        out=[dict(id='preset:'+key,label=v[0],total=len(v[2]),ready=0) for key,v in PROFILES.items()]
        for d in db.list_devices(request.state.device_ids):
            ready=sum(bool(b['learned'] and usable(b['raw_pulses_us'])) for b in d['buttons'])
            if ready:out.append(dict(id='copy:'+d['id'],label=d['name']+' · learned profile',total=len(d['buttons']),ready=ready))
        return {'profiles':out}
    @app.post('/studio/starters')
    def create(v:Create,request:Request):
        owner=request.state.identity["username"]
        name,room=v.name.strip(),v.room.strip(); did=re.sub('[^a-z0-9]+','_',name.lower()).strip('_'); now=time.time()
        if not did or not room or not name.isprintable() or not room.isprintable():raise HTTPException(400,'Use a printable name and room, with at least one letter A–Z or number in the name.')
        did=owned_device_id(owner,did)
        tab,_,key=v.source.partition(':')
        with db._lock,db._connect() as c:
            c.execute('BEGIN IMMEDIATE')
            if c.execute('SELECT 1 FROM devices WHERE owner=? AND (id=? OR lower(name)=lower(?))',(owner,did,name)).fetchone():raise HTTPException(409,'That remote already exists. Choose a different name; nothing was overwritten.')
            rows=[];pos=[];brand=model='';discrete=0
            if tab=='preset' and key in PROFILES:
                _,cat,labels=PROFILES[key];typ='action.devices.types.'+cat
                for i,label in enumerate(labels):
                    slug='button_'+str(i+1);g,h=group(label);rows.append((slug,label,g,h,38000,'[]',0,0));pos.append((slug,1+i//3,1+i%3))
            elif tab=='copy':
                src=c.execute('SELECT * FROM devices WHERE id=? AND owner=?',(key,owner)).fetchone()
                if not src:raise HTTPException(404,'Source remote no longer exists')
                cat,typ,brand,model,discrete=[src[x] for x in ('category','google_type','brand','model','has_discrete_power')];
                for b in c.execute('SELECT * FROM buttons WHERE device_id=? ORDER BY id',(key,)):
                    ok=bool(b['learned'] and usable(json.loads(b['raw_pulses_json'])));rows.append((b['key_slug'],b['label'],b['group_name'],b['action_hint'],b['frequency_hz'],b['raw_pulses_json'] if ok else '[]',int(ok),b['quality_score'] if ok else 0))
                pos=[tuple(x) for x in c.execute('SELECT b.key_slug,p.r,p.c FROM remote_positions p JOIN buttons b ON b.id=p.button_id WHERE b.device_id=?',(key,))]
            else:raise HTTPException(400,'Unknown profile')
            c.execute('INSERT INTO devices(id,name,room,category,google_type,brand,model,has_discrete_power,created_at,owner) VALUES(?,?,?,?,?,?,?,?,?,?)',(did,name,room,cat,typ,brand,model,discrete,now,owner))
            c.executemany('INSERT INTO buttons(id,device_id,key_slug,label,group_name,action_hint,frequency_hz,raw_pulses_json,learned,quality_score,expose_as_google_action,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,0,?)',[(did+':'+r[0],did,*r,now) for r in rows]);c.executemany('INSERT INTO remote_positions(button_id,r,c) VALUES(?,?,?)',[(did+':'+k,r,col) for k,r,col in pos]);return {'id':did,'total':len(rows),'ready':sum(r[-2] for r in rows)}
