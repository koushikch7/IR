from __future__ import annotations
from typing import Any
from app.core.db import Database
from app.core.ports import IRTransceiverPort


def _clamp(val: int, lo: int, hi: int) -> int:
    return max(lo, min(hi, int(val)))


def build_sync_payload(request_id: str, user_id: str, db: Database) -> dict[str, Any]:
    """
    Exports EVERY appliance with native Google Home traits (OnOff, Volume, InputSelector,
    FanSpeed, Modes for EQ/Bass, Toggles for custom toggles) PLUS a dedicated virtual
    action.devices.types.SCENE entity for EVERY button flagged expose_as_google_action=True.
    That ensures 100% of physical & learned remote buttons are actionable via Google Home.
    """
    sync_devices: list[dict[str, Any]] = []
    for dev in db.list_devices():
        buttons = dev.get("buttons", [])
        traits = ["action.devices.traits.OnOff"]
        attributes: dict[str, Any] = {}

        if dev["category"] in ("TV", "SPEAKER"):
            traits.append("action.devices.traits.Volume")
            attributes["volumeMaxLevel"] = 100
            attributes["volumeCanMuteAndUnmute"] = True

        # InputSelector trait for devices with INPUT:* buttons
        inputs = [b["action_hint"].split(":", 1)[1] for b in buttons if b["action_hint"].startswith("INPUT:")]
        if inputs:
            traits.append("action.devices.traits.InputSelector")
            attributes["availableInputs"] = [
                {"key": inp, "names": [{"name_synonym": [inp], "lang": "en"}]} for inp in inputs
            ]

        # FanSpeed trait for FAN devices
        if dev["category"] == "FAN":
            traits.append("action.devices.traits.FanSpeed")
            attributes["availableFanSpeeds"] = {
                "speeds": [
                    {"speed_name": "low", "speed_values": [{"speed_synonym": ["low", "slow"], "lang": "en"}]},
                    {"speed_name": "medium", "speed_values": [{"speed_synonym": ["medium", "normal"], "lang": "en"}]},
                    {"speed_name": "high", "speed_values": [{"speed_synonym": ["high", "fast", "turbo"], "lang": "en"}]},
                ],
                "ordered": True,
            }

        # Modes trait for EQ presets (e.g. boAt speaker eq: movie/music/voice)
        eq_modes = [b["action_hint"].split(":", 1)[1] for b in buttons if b["action_hint"].startswith("EQ:")]
        if eq_modes:
            traits.append("action.devices.traits.Modes")
            attributes["availableModes"] = [
                {
                    "name": "eq",
                    "name_values": [{"name_synonym": ["equalizer", "eq", "sound mode"], "lang": "en"}],
                    "settings": [
                        {"setting_name": m, "setting_values": [{"setting_synonym": [m], "lang": "en"}]}
                        for m in eq_modes
                    ],
                    "ordered": False,
                }
            ]

        # Toggles trait for TOGGLE:* buttons (bass_boost, breeze, light, eco_mode, freeze)
        toggle_keys = [b for b in buttons if b["action_hint"].startswith("TOGGLE:")]
        if toggle_keys:
            traits.append("action.devices.traits.Toggles")
            attributes["availableToggles"] = [
                {
                    "name": b["action_hint"].split(":", 1)[1],
                    "name_values": [{"name_synonym": [b["label"].lower()], "lang": "en"}],
                }
                for b in toggle_keys
            ]

        sync_devices.append(
            {
                "id": dev["id"],
                "type": dev["google_type"],
                "traits": traits,
                "name": {"name": dev["name"], "defaultNames": [dev["name"]], "nicknames": [dev["name"]]},
                "willReportState": False,
                "roomHint": dev["room"],
                "deviceInfo": {
                    "manufacturer": dev["brand"] or "Ocrustar IR",
                    "model": dev["model"] or "Unified Remote",
                    "hwVersion": dev["transport"],
                    "swVersion": "1.0.0",
                },
                "attributes": attributes,
            }
        )

        # Expose every button marked expose_as_google_action as its own actionable Google Home SCENE
        # Example: "Hey Google, activate boAt Speaker Bass Up" / "Projector Keystone Up" / "Ceiling Fan Timer 2H"
        for btn in buttons:
            if not btn.get("expose_as_google_action"):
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


def build_query_payload(request_id: str, target_ids: list[str], db: Database) -> dict[str, Any]:
    states: dict[str, Any] = {}
    device_map = {d["id"]: d for d in db.list_devices()}
    for tid in target_ids:
        dev = device_map.get(tid)
        if not dev:
            continue
        st = dev["state"]
        out: dict[str, Any] = {"online": True, "status": "SUCCESS", "on": bool(st.get("on", False))}
        if dev["category"] in ("TV", "SPEAKER"):
            out["currentVolume"] = int(st.get("volume", 35))
            out["isMuted"] = bool(st.get("muted", False))
            if "input" in st:
                out["currentInput"] = st["input"]
        if dev["category"] == "FAN":
            out["currentFanSpeedSetting"] = st.get("fan_speed", "medium")
        states[tid] = out
    return {"requestId": request_id, "payload": {"devices": states}}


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

    tx = await transceiver.send_raw(btn["raw_pulses_us"], btn["frequency_hz"])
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
) -> dict[str, Any]:
    results: list[dict[str, Any]] = []

    for cmd_block in commands:
        target_devices = cmd_block.get("devices", [])
        executions = cmd_block.get("execution", [])

        for target in target_devices:
            tid = str(target.get("id", ""))
            for exe in executions:
                cname = str(exe.get("command", ""))
                params = exe.get("params") or {}

                # Direct virtual button SCENE (makes EVERY custom button actionable via Google Home!)
                if tid.startswith("btn::"):
                    parts = tid.split("::", 2)
                    if len(parts) == 3:
                        try:
                            await fire_button(parts[1], parts[2], db, transceiver, actor="google-home")
                            results.append({"ids": [tid], "status": "SUCCESS"})
                        except Exception:
                            results.append({"ids": [tid], "status": "ERROR", "errorCode": "deviceOffline"})
                        continue

                dev = db.get_device(tid)
                if not dev:
                    results.append({"ids": [tid], "status": "ERROR", "errorCode": "deviceNotFound"})
                    continue

                try:
                    btn = None
                    if cname == "action.devices.commands.OnOff":
                        want_on = bool(params.get("on", True))
                        btn = _find_button_by_hint(dev, "POWER_ON" if want_on else "POWER_OFF") or _find_button_by_hint(
                            dev, "POWER_TOGGLE"
                        )
                    elif cname == "action.devices.commands.volumeRelative":
                        rel = int(params.get("relativeSteps", 1))
                        btn = _find_button_by_hint(dev, "VOL_UP" if rel >= 0 else "VOL_DOWN")
                    elif cname == "action.devices.commands.setVolume":
                        target_vol = int(params.get("volumeLevel", 40))
                        curr_vol = int(dev["state"].get("volume", 40))
                        btn = _find_button_by_hint(dev, "VOL_UP" if target_vol >= curr_vol else "VOL_DOWN")
                    elif cname == "action.devices.commands.mute":
                        btn = _find_button_by_hint(dev, "MUTE_TOGGLE")
                    elif cname == "action.devices.commands.SetInput":
                        btn = _find_button_by_hint(dev, f"INPUT:{params.get('newInput', '')}")
                    elif cname == "action.devices.commands.SetFanSpeed":
                        btn = _find_button_by_hint(dev, f"FAN_SPEED:{params.get('fanSpeed', 'medium')}")
                    elif cname == "action.devices.commands.SetModes":
                        eq_val = (params.get("updateModeSettings") or {}).get("eq")
                        if eq_val:
                            btn = _find_button_by_hint(dev, f"EQ:{eq_val}")
                    elif cname == "action.devices.commands.SetToggles":
                        toggles = params.get("updateToggleSettings") or {}
                        for k in toggles.keys():
                            btn = _find_button_by_hint(dev, f"TOGGLE:{k}")
                            if btn:
                                break

                    if not btn:
                        results.append({"ids": [tid], "status": "ERROR", "errorCode": "functionNotSupported"})
                        continue

                    tx_res = await fire_button(tid, btn["key_slug"], db, transceiver, actor="google-home")
                    results.append({"ids": [tid], "status": "SUCCESS", "states": {"online": True, **tx_res["state"]}})
                except Exception:
                    results.append({"ids": [tid], "status": "ERROR", "errorCode": "hardError"})

    return {"requestId": request_id, "payload": {"commands": results}}
