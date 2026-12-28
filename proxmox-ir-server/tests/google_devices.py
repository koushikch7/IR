"""Discovery and native commands, with synthetic signals only."""
import asyncio,sys,tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.core.db import Database
from app.services.google_smarthome import build_sync_payload,build_query_payload,handle_execute
with tempfile.TemporaryDirectory() as t:
    db=Database(t+'/test.db');tx=SimpleNamespace(send_raw=AsyncMock(return_value=SimpleNamespace(ok=True,simulated=True,latency_ms=0)))
    for did,labels in [('boat-speaker',['Volume+','Volume-']),('projector',['Volume+','Volume-']),('ceiling-fan',['Speed-2','Speed-3','Power'])]:
        for i,label in enumerate(labels):db.upsert_button(did,'k'+str(i),label,'custom','CUSTOM',True,38000,[500,600,500,600,500,1000+i],True,100)
    def sync(): return {d['id']:d for d in build_sync_payload('1','test',db)['payload']['devices']}
    assert len(sync())==3
    with db._connect() as conn:conn.execute('UPDATE buttons SET voice_shortcut=1 WHERE learned=1')
    s=sync();assert len(s)==10 and s['projector']['type'].endswith('.TV') and s['boat-speaker']['attributes']['commandOnlyVolume'] and s['ceiling-fan']['attributes']['commandOnlyFanSpeed'];assert s['ceiling-fan']['attributes']['availableFanSpeeds']['speeds'][0]['speed_name']=='2'
    assert build_query_payload('q',['ceiling-fan'],db,False)['payload']['devices']['ceiling-fan']=={'online':False,'status':'OFFLINE'}
    def execute(d,cmd,params):return asyncio.run(handle_execute('e',[{'devices':[{'id':d}],'execution':[{'command':'action.devices.commands.'+cmd,'params':params}]}],db,tx))['payload']['commands'][0]['status']
    assert execute('ceiling-fan','SetFanSpeed',{'fanSpeed':'3'})=='SUCCESS';assert tx.send_raw.call_args.args[0][-1]==1001;assert execute('projector','volumeRelative',{'relativeSteps':-2})=='SUCCESS';assert tx.send_raw.call_count==3
    assert execute('ceiling-fan','OnOff',{'on':True})=='ERROR' and tx.send_raw.call_count==3;assert execute('btn::ceiling-fan::k2','ActivateScene',{})=='SUCCESS'
    db.upsert_button('boat-speaker','k0','Volume+','custom','CUSTOM',False);assert 'boat-speaker' not in sync();assert execute('boat-speaker','volumeRelative',{'relativeSteps':1})=='ERROR';print('PASS: appliance discovery, retained scenes, offline query, fan speed, relative volume and exposure restrictions.')
