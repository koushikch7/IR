from __future__ import annotations
from typing import Any
import re
from app.services.projector_macro import power_key,send_confirm,send_one
from app.core.db import Database
from app.core.capture import usable
from app.core.ports import IRTransceiverPort


def _clamp(val: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(val)))


def native(dev):
    """Advertise only one-way operations backed by a learned, voice-enabled key."""
    keys={}; speeds={}
    for b in dev.get('buttons',[]):
        if not (b.get('learned') and b.get('expose_as_google_action') and usable(b['raw_pulses_us'])): continue
        label=b['label'].casefold().replace(' ',''); hint=b['action_hint']; key=b['key_slug']
        if hint=='VOL_UP' or label in ('volume+','vol+','volumeup'):keys['up']=key
        if hint=='VOL_DOWN' or label in ('volume-','vol-','volumedown'):keys['down']=key
        m=re.fullmatch(r'speed[-_]?([1-9])',label)
        if m:speeds[m[1]]=key
        if hint in ('POWER_ON','POWER_OFF'):keys[hint]=key
    traits=[];attrs={}
    if dev['category'] in ('TV','SPEAKER') and 'up' in keys and 'down' in keys:
        traits.append('action.devices.traits.Volume');attrs.update(volumeMaxLevel=100,volumeCanMuteAndUnmute=False,levelStepSize=1,commandOnlyVolume=True)
    if dev['category']=='FAN' and speeds:
        traits.append('action.devices.traits.FanSpeed');attrs.update(commandOnlyFanSpeed=True,availableFanSpeeds={'ordered':True,'speeds':[{'speed_name':n,'speed_values':[{'lang':'en','speed_synonym':['speed '+n,n]}]} for n in sorted(speeds)]})
    if 'POWER_ON' in keys and 'POWER_OFF' in keys:
        traits.append('action.devices.traits.OnOff');attrs['commandOnlyOnOff']=True
    modes={b['action_hint'][3:]:b['key_slug'] for b in dev['buttons'] if b.get('learned') and b.get('expose_as_google_action') and usable(b['raw_pulses_us']) and b['action_hint'] in ('EQ:movie','EQ:music','EQ:news','EQ:sports')}
    if dev['category']=='SPEAKER' and len(modes)>=2:
        traits.append('action.devices.traits.Modes');attrs.update(commandOnlyModes=True,availableModes=[{'name':'sound_mode','name_values':[{'lang':'en','name_synonym':['sound mode','equalizer']}],'settings':[{'setting_name':m,'setting_values':[{'lang':'en','setting_synonym':[m]}]} for m in sorted(modes)],'ordered':False}]); keys.update({'mode:'+m:k for m,k in modes.items()})
    return traits,attrs,keys,speeds


def build_sync_payload(request_id: str, user_id: str, db: Database, ids=None) -> dict[str, Any]:
    sync_devices: list[dict[str, Any]] = []
    for dev in db.list_devices(ids):
        buttons = dev.get("buttons", [])
        traits,attrs,_,_=native(dev)
        if traits:
            sync_devices.append({'id':dev['id'],'type':dev['google_type'],'traits':traits,'name':{'name':dev['name']},'roomHint':dev['room'],'attributes':attrs,'willReportState':False})
        if power_key(dev):
            sync_devices.append({'id':'macro::'+dev['id']+'::confirm_shutdown','type':'action.devices.types.SCENE','traits':['action.devices.traits.Scene'],'name':{'name':dev['name']+' Confirm Shutdown'},'attributes':{'sceneReversible':False},'roomHint':dev['room'],'willReportState':False})
        # Expose only explicitly selected shortcuts, not every button marked expose_as_google_action as its own actionable Google Home SCENE
        # Example: "Hey Google, activate boAt Speaker Bass Up" / "Projector Keystone Up" / "Ceiling Fan Timer 2H"
        for btn in buttons:
            if not btn.get("voice_shortcut") or not btn.get("expose_as_google_action") or not btn.get("learned") or not usable(btn["raw_pulses_us"]):
                continue
            scene_name = f"{dev['name']} {btn['label']}"
            sync_devices.append(
                {
                    "id": f"btn::{dev['id']}::{btn['key_slug']}",
                    "type": "action.devices.types.SCENE",
                    "traits": ["action.devices.traits.Scene"],
                    "name": {"name": scene_name, "defaultNames": [scene_name], "nicknames": [scene_name]},
                    "willReportState": False,
                    "roomHint": dev["room"],
                    "deviceInfo": {
                        "manufacturer": "Ocrustar IR",
                        "model": f"Button ({btn['group_name']})",
                        "hwVersion": dev["transport"],
                        "swVersion": "1.0.0",
                    },
                    "attributes": {"sceneReversible": False},
                }
            )

    return {"requestId": request_id, "payload": {"agentUserId": user_id, "devices": sync_devices}}


def build_query_payload(request_id, target_ids, db, online=True, ids=None):
    advertised={d['id'] for d in build_sync_payload('', '', db, ids)['payload']['devices']}
    states={k:({'online':online,'status':'SUCCESS' if online else 'OFFLINE'} if k in advertised else {'online':False,'status':'ERROR','errorCode':'deviceNotFound'}) for k in target_ids}
    return {'requestId':request_id,'payload':{'devices':states}}


async def fire_button(
    device_id: str,
    key_slug: str,
    db: Database,
    transceiver: IRTransceiverPort,
    actor: str = "ui",
) -> dict[str, Any]:
    dev = db.get_device(device_id)
    if not dev:
        raise KeyError(f"Device not found: {device_id}")
    btn = db.get_button(device_id, key_slug)
    if not btn:
        raise KeyError(f"Button not found: {device_id}:{key_slug}")

    if not btn.get("learned"):
        raise ValueError("Learn this button first")
    pulses = usable(btn["raw_pulses_us"])
    if not pulses: raise ValueError("Invalid stored signal: re-learn this button from the physical remote.")
    tx = await send_one(transceiver,pulses,btn["frequency_hz"])
    st = dict(dev["state"])
    hint = btn["action_hint"]

    if hint == "POWER_ON":
        st["on"] = True
    elif hint == "POWER_OFF":
        st["on"] = False
    elif hint == "POWER_TOGGLE":
        st["on"] = not bool(st.get("on", False))
    elif hint == "VOL_UP":
        st["volume"] = _clamp(int(st.get("volume", 35)) + 5, 0, 100)
        st["muted"] = False
    elif hint == "VOL_DOWN":
        st["volume"] = _clamp(int(st.get("volume", 35)) - 5, 0, 100)
        st["muted"] = False
    elif hint == "MUTE_TOGGLE":
        st["muted"] = not bool(st.get("muted", False))
    elif hint == "BASS_UP":
        st["bass"] = _clamp(int(st.get("bass", 5)) + 1, 0, 10)
    elif hint == "BASS_DOWN":
        st["bass"] = _clamp(int(st.get("bass", 5)) - 1, 0, 10)
    elif hint == "TREBLE_UP":
        st["treble"] = _clamp(int(st.get("treble", 5)) + 1, 0, 10)
    elif hint == "TREBLE_DOWN":
        st["treble"] = _clamp(int(st.get("treble", 5)) - 1, 0, 10)
    elif hint.startswith("INPUT:"):
        st["input"] = hint.split(":", 1)[1]
    elif hint.startswith("FAN_SPEED:"):
        st["fan_speed"] = hint.split(":", 1)[1]
    elif hint.startswith("EQ:"):
        st["eq"] = hint.split(":", 1)[1]
    elif hint.startswith("TOGGLE:"):
        field = hint.split(":", 1)[1]
        st[field] = not bool(st.get(field, False))

    db.update_device_state(device_id, st)
    db.log_audit(actor, "TX_BUTTON", f"{dev['name']} -> {btn['label']} (sim={tx.simulated})")
    return {"ok": tx.ok, "simulated": tx.simulated, "latency_ms": tx.latency_ms, "state": st, "button": btn["label"]}


def _find_button_by_hint(dev: dict[str, Any], hint_prefix: str) -> dict[str, Any] | None:
    for b in dev.get("buttons", []):
        if b["action_hint"] == hint_prefix:
            return b
    return None


async def handle_execute(
    request_id: str,
    commands: list[dict[str, Any]],
    db: Database,
    transceiver: IRTransceiverPort,
    ids=None,
) -> dict[str, Any]:
    results: list[dict[str, Any]] = []

    for cmd_block in commands:
        target_devices = cmd_block.get("devices", [])
        executions = cmd_block.get("execution", [])

        for target in target_devices:
            tid = str(target.get("id", ""))
            device_id = tid.split('::', 2)[1] if tid.startswith(('btn::','macro::')) else tid
            if ids is not None and device_id not in ids:
                results.append({'ids':[tid], 'status':'ERROR', 'errorCode':'deviceNotFound'})
                continue
            for exe in executions:
                cname = str(exe.get("command", ""))
                params = exe.get("params") or {}

                if tid.startswith('macro::'):
                    success=False;error='functionNotSupported';dev=db.get_device(device_id)
                    key=power_key(dev) if dev else None
                    if key and request_id and tid=='macro::'+device_id+'::confirm_shutdown' and cname=='action.devices.commands.ActivateScene' and not params.get('deactivate'):
                        b=key
                        try:
                            await send_confirm(transceiver,usable(b['raw_pulses_us']),b['frequency_hz'],request_id=request_id);success=True
                        except Exception:error='deviceOffline'
                    results.append({'ids':[tid],'status':'SUCCESS'} if success else {'ids':[tid],'status':'ERROR','errorCode':error});continue
                # Direct virtual button SCENE (makes EVERY custom button actionable via Google Home!)
                if tid.startswith("btn::"):
                    parts = tid.split("::", 2)
                    btn = db.get_button(parts[1], parts[2]) if len(parts) == 3 else None
                    if cname != "action.devices.commands.ActivateScene" or params.get("deactivate") or not btn or not btn.get("voice_shortcut") or not btn.get("expose_as_google_action") or not btn.get("learned"):
                        results.append({"ids": [tid], "status": "ERROR", "errorCode": "functionNotSupported"})
                        continue
                    if len(parts) == 3:
                        try:
                            await fire_button(parts[1], parts[2], db, transceiver, actor="google-home")
                            results.append({"ids": [tid], "status": "SUCCESS"})
                        except Exception:
                            results.append({"ids": [tid], "status": "ERROR", "errorCode": "deviceOffline"})
                        continue

                dev=db.get_device(tid)
                if not dev or not native(dev)[0]:
                    results.append({'ids':[tid],'status':'ERROR','errorCode':'deviceNotFound'});continue
                traits,_,keys,speeds=native(dev); key=None; steps=1
                if cname=='action.devices.commands.volumeRelative' and 'action.devices.traits.Volume' in traits:
                    n=params.get('relativeSteps');
                    if type(n) is int and 0<abs(n)<=5:key=keys['up' if n>0 else 'down'];steps=abs(n)
                elif cname=='action.devices.commands.SetModes' and 'action.devices.traits.Modes' in traits:
                    settings=params.get('updateModeSettings');key=keys.get('mode:'+str(settings['sound_mode'])) if isinstance(settings,dict) and set(settings)=={'sound_mode'} else None
                elif cname=='action.devices.commands.SetFanSpeed' and 'action.devices.traits.FanSpeed' in traits:
                    key=speeds.get(str(params.get('fanSpeed','')))
                elif cname=='action.devices.commands.OnOff' and 'action.devices.traits.OnOff' in traits and type(params.get('on')) is bool:
                    key=keys['POWER_ON' if params['on'] else 'POWER_OFF']
                if not key:
                    results.append({'ids':[tid],'status':'ERROR','errorCode':'functionNotSupported'});continue
                try:
                    for _ in range(steps):await fire_button(tid,key,db,transceiver,actor='google-home')
                    results.append({'ids':[tid],'status':'SUCCESS','states':{'online':True}})
                except Exception:
                    results.append({'ids':[tid],'status':'ERROR','errorCode':'deviceOffline'})

    return {"requestId": request_id, "payload": {"commands": results}}
