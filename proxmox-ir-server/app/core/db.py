from __future__ import annotations
import hashlib
import json
import os
import sqlite3
import threading
import time
from typing import Any

# Placeholder NEC/Samsung-style frame for pre-seeded buttons before the user overwrites them via Learn IR
_SEED_NEC_FRAME = [
    9000, 4500, 560, 560, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
    560, 560, 560, 1690, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
    560, 1690, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560, 560, 560,
    560, 560, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
    560, 1690, 560, 39500,
]

SEED_DEVICES = [
    {
        "id": "projector",
        "name": "Projector",
        "room": "Living Room",
        "category": "TV",  # Maps cleanly to Google TV / Projector volume + input traits
        "google_type": "action.devices.types.TV",
        "brand": "Generic Projector",
        "model": "Learn Remote",
        "transport": "ir_usb",
        "protocol": "NEC",
        "has_discrete_power": 1,
        "state": {"on": False, "volume": 35, "muted": False, "input": "HDMI 1", "eco_mode": False, "freeze": False},
        "buttons": [
            ("power_on", "Power On", "power", "POWER_ON", 1),
            ("power_off", "Power Off", "power", "POWER_OFF", 1),
            ("vol_up", "Volume Up", "volume", "VOL_UP", 1),
            ("vol_down", "Volume Down", "volume", "VOL_DOWN", 1),
            ("mute", "Mute", "volume", "MUTE_TOGGLE", 1),
            ("hdmi_1", "HDMI 1", "input", "INPUT:HDMI 1", 1),
            ("hdmi_2", "HDMI 2", "input", "INPUT:HDMI 2", 1),
            ("menu", "Menu", "navigation", "CUSTOM", 1),
            ("ok", "OK", "navigation", "CUSTOM", 1),
            ("up", "Up", "navigation", "CUSTOM", 1),
            ("down", "Down", "navigation", "CUSTOM", 1),
            ("left", "Left", "navigation", "CUSTOM", 1),
            ("right", "Right", "navigation", "CUSTOM", 1),
            ("back", "Back", "navigation", "CUSTOM", 1),
            ("keystone_up", "Keystone Up", "picture", "CUSTOM", 1),
            ("keystone_down", "Keystone Down", "picture", "CUSTOM", 1),
            ("eco_mode", "Eco Mode", "picture", "TOGGLE:eco_mode", 1),
            ("freeze", "Freeze Frame", "picture", "TOGGLE:freeze", 1),
        ],
    },
    {
        "id": "boat-speaker",
        "name": "boAt Speaker",
        "room": "Living Room",
        "category": "SPEAKER",
        "google_type": "action.devices.types.SPEAKER",
        "brand": "boAt",
        "model": "Soundbar IR",
        "transport": "ir_usb",
        "protocol": "NEC",
        "has_discrete_power": 0,
        "state": {"on": False, "volume": 40, "muted": False, "bass": 5, "treble": 5, "eq": "movie", "bass_boost": False, "input": "Bluetooth"},
        "buttons": [
            ("power_toggle", "Power", "power", "POWER_TOGGLE", 1),
            ("vol_up", "Volume Up", "volume", "VOL_UP", 1),
            ("vol_down", "Volume Down", "volume", "VOL_DOWN", 1),
            ("mute", "Mute", "volume", "MUTE_TOGGLE", 1),
            ("bass_up", "Bass Up", "audio", "BASS_UP", 1),
            ("bass_down", "Bass Down", "audio", "BASS_DOWN", 1),
            ("treble_up", "Treble Up", "audio", "TREBLE_UP", 1),
            ("treble_down", "Treble Down", "audio", "TREBLE_DOWN", 1),
            ("bass_boost", "Bass Boost", "audio", "TOGGLE:bass_boost", 1),
            ("eq_movie", "EQ Movie", "audio", "EQ:movie", 1),
            ("eq_music", "EQ Music", "audio", "EQ:music", 1),
            ("eq_voice", "EQ Voice", "audio", "EQ:voice", 1),
            ("input_bt", "Bluetooth Input", "input", "INPUT:Bluetooth", 1),
            ("input_aux", "AUX Input", "input", "INPUT:AUX", 1),
            ("input_opt", "Optical Input", "input", "INPUT:Optical", 1),
            ("input_hdmi", "HDMI ARC", "input", "INPUT:HDMI ARC", 1),
        ],
    },
    {
        "id": "ceiling-fan",
        "name": "Ceiling Fan",
        "room": "Living Room",
        "category": "FAN",
        "google_type": "action.devices.types.FAN",
        "brand": "BLDC Fan",
        "model": "Learn Remote",
        "transport": "ir_usb",
        "protocol": "NEC",
        "has_discrete_power": 0,
        "state": {"on": False, "fan_speed": "medium", "breeze": False, "light": False},
        "buttons": [
            ("power_toggle", "Power", "power", "POWER_TOGGLE", 1),
            ("speed_low", "Speed Low", "speed", "FAN_SPEED:low", 1),
            ("speed_medium", "Speed Medium", "speed", "FAN_SPEED:medium", 1),
            ("speed_high", "Speed High", "speed", "FAN_SPEED:high", 1),
            ("turbo", "Turbo", "speed", "FAN_SPEED:high", 1),
            ("timer_2h", "Timer 2H", "timer", "CUSTOM", 1),
            ("breeze", "Breeze Mode", "mode", "TOGGLE:breeze", 1),
            ("light_toggle", "Light", "light", "TOGGLE:light", 1),
        ],
    },
]


def owned_device_id(owner: str, slug: str) -> str:
    # Account names and generated slugs cannot contain '~'. Keep existing
    # bootstrap IDs stable, and never recycle an ID across two owners.
    return slug if owner == 'admin' else f'{owner}~{slug}'


class Database:
    """Thread-safe parameterized SQLite WAL store for devices, learned IR buttons, OAuth tokens, and audit logs."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
        self._lock = threading.RLock()
        self.init_schema()
        self.seed_if_empty()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS devices (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    room TEXT NOT NULL DEFAULT 'Living Room',
                    category TEXT NOT NULL,
                    google_type TEXT NOT NULL,
                    brand TEXT NOT NULL DEFAULT '',
                    model TEXT NOT NULL DEFAULT '',
                    transport TEXT NOT NULL DEFAULT 'ir_usb',
                    bluetooth_mac TEXT,
                    protocol TEXT NOT NULL DEFAULT 'RAW',
                    has_discrete_power INTEGER NOT NULL DEFAULT 0,
                    state_json TEXT NOT NULL DEFAULT '{}',
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS buttons (
                    id TEXT PRIMARY KEY,
                    device_id TEXT NOT NULL,
                    key_slug TEXT NOT NULL,
                    label TEXT NOT NULL,
                    group_name TEXT NOT NULL DEFAULT 'custom',
                    action_hint TEXT NOT NULL DEFAULT 'CUSTOM',
                    expose_as_google_action INTEGER NOT NULL DEFAULT 1,
                    frequency_hz INTEGER NOT NULL DEFAULT 38000,
                    raw_pulses_json TEXT NOT NULL DEFAULT '[]',
                    learned INTEGER NOT NULL DEFAULT 0,
                    quality_score INTEGER NOT NULL DEFAULT 0,
                    updated_at REAL NOT NULL,
                    UNIQUE(device_id, key_slug),
                    FOREIGN KEY(device_id) REFERENCES devices(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS oauth_codes (
                    code TEXT PRIMARY KEY,
                    client_id TEXT NOT NULL,
                    redirect_uri TEXT NOT NULL,
                    code_challenge TEXT,
                    code_challenge_method TEXT,
                    expires_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
                    token TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    client_id TEXT NOT NULL,
                    revoked INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    ts REAL NOT NULL,
                    actor TEXT NOT NULL,
                    action TEXT NOT NULL,
                    detail TEXT NOT NULL
                );
                """
            )

            if 'voice_shortcut' not in {r['name'] for r in conn.execute('PRAGMA table_info(buttons)')}:
                conn.execute('ALTER TABLE buttons ADD COLUMN voice_shortcut INTEGER NOT NULL DEFAULT 0')
                # Retain the explicitly requested single Speaker Power voice shortcut.
                conn.execute("UPDATE buttons SET voice_shortcut=1 WHERE device_id='boat-speaker' AND key_slug='power_toggle' AND learned=1 AND expose_as_google_action=1")
            if 'owner' not in {r['name'] for r in conn.execute('PRAGMA table_info(devices)')}:
                conn.execute("ALTER TABLE devices ADD COLUMN owner TEXT NOT NULL DEFAULT 'admin'")
            if 'subject' not in {r['name'] for r in conn.execute('PRAGMA table_info(oauth_codes)')}:
                conn.execute('ALTER TABLE oauth_codes ADD COLUMN subject TEXT')
                # Pre-RBAC refresh tokens carry no verified local account subject.
                conn.execute('UPDATE oauth_refresh_tokens SET revoked=1')

    def seed_if_empty(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute('CREATE TABLE IF NOT EXISTS app_flags (key TEXT PRIMARY KEY)')
            if not conn.execute("INSERT OR IGNORE INTO app_flags VALUES('profiles_initialized')").rowcount: return
            row = conn.execute("SELECT COUNT(*) AS cnt FROM devices").fetchone()
            if row and row["cnt"] > 0:
                return
            now = time.time()
            for dev in SEED_DEVICES:
                conn.execute(
                    """
                    INSERT INTO devices (id, name, room, category, google_type, brand, model, transport, protocol, has_discrete_power, state_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        dev["id"],
                        dev["name"],
                        dev["room"],
                        dev["category"],
                        dev["google_type"],
                        dev["brand"],
                        dev["model"],
                        dev["transport"],
                        dev["protocol"],
                        dev["has_discrete_power"],
                        json.dumps(dev["state"]),
                        now,
                    ),
                )
                for slug, label, grp, hint, expose in dev["buttons"]:
                    btn_id = f"{dev['id']}:{slug}"
                    conn.execute(
                        """
                        INSERT INTO buttons (id, device_id, key_slug, label, group_name, action_hint, expose_as_google_action, frequency_hz, raw_pulses_json, learned, quality_score, updated_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            btn_id,
                            dev["id"],
                            slug,
                            label,
                            grp,
                            hint,
                            expose,
                            38000,
                            json.dumps(_SEED_NEC_FRAME),
                            0,
                            0,
                            now,
                        ),
                    )

    def log_audit(self, actor: str, action: str, detail: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO audit_log (ts, actor, action, detail) VALUES (?, ?, ?, ?)",
                (time.time(), actor[:80], action[:80], detail[:500]),
            )

    def list_audit(self, limit: int = 30) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, ts, actor, action, detail FROM audit_log ORDER BY id DESC LIMIT ?",
                (max(1, min(200, int(limit))),),
            ).fetchall()
            return [dict(r) for r in rows]

    def list_devices(self, ids=None) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            params = tuple(ids or ())
            if ids is not None and not params: return []
            marks = ','.join('?' for _ in params)
            def rows(table, key, order):
                where = f' WHERE {key} IN ({marks})' if ids is not None else ''
                return conn.execute(f'SELECT * FROM {table}{where} ORDER BY {order}', params).fetchall()
            conn.execute('BEGIN')
            dev_rows = rows('devices', 'id', 'created_at')
            btn_rows = rows('buttons', 'device_id', 'group_name, label')

        btns_by_dev: dict[str, list[dict[str, Any]]] = {}
        for b in btn_rows:
            d = dict(b)
            d["raw_pulses_us"] = json.loads(d.pop("raw_pulses_json") or "[]")
            d["expose_as_google_action"] = bool(d["expose_as_google_action"])
            d["learned"] = bool(d["learned"])
            btns_by_dev.setdefault(d["device_id"], []).append(d)

        result = []
        for row in dev_rows:
            item = dict(row)
            item["state"] = json.loads(item.pop("state_json") or "{}")
            item["has_discrete_power"] = bool(item["has_discrete_power"])
            item["buttons"] = btns_by_dev.get(item["id"], [])
            result.append(item)
        return result

    def get_device(self, device_id: str) -> dict[str, Any] | None:
        for d in self.list_devices({device_id}):
            if d["id"] == device_id:
                return d
        return None

    def create_device(self, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO devices (id, name, room, category, google_type, brand, model, transport, bluetooth_mac, protocol, has_discrete_power, state_json, created_at, owner)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload["id"],
                    payload["name"],
                    payload.get("room", "Living Room"),
                    payload["category"],
                    payload["google_type"],
                    payload.get("brand", ""),
                    payload.get("model", ""),
                    payload.get("transport", "ir_usb"),
                    payload.get("bluetooth_mac"),
                    payload.get("protocol", "RAW"),
                    1 if payload.get("has_discrete_power") else 0,
                    json.dumps(payload.get("state", {"on": False})),
                    time.time(), payload.get("owner", "admin"),
                ),
            )
        return self.get_device(payload["id"])  # type: ignore[return-value]

    def upsert_button(
        self,
        device_id: str,
        key_slug: str,
        label: str,
        group_name: str,
        action_hint: str,
        expose_as_google_action: bool,
        frequency_hz: int | None = None,
        raw_pulses_us: list[int] | None = None,
        learned: bool | None = None,
        quality_score: int | None = None,
    ) -> dict[str, Any]:
        btn_id = f"{device_id}:{key_slug}"
        now = time.time()
        with self._lock, self._connect() as conn:
            existing = conn.execute("SELECT * FROM buttons WHERE id = ?", (btn_id,)).fetchone()
            if existing:
                new_freq = frequency_hz if frequency_hz is not None else existing["frequency_hz"]
                new_pulses = json.dumps(raw_pulses_us) if raw_pulses_us is not None else existing["raw_pulses_json"]
                new_learned = (1 if learned else 0) if learned is not None else existing["learned"]
                new_score = quality_score if quality_score is not None else existing["quality_score"]
                conn.execute(
                    """
                    UPDATE buttons
                    SET label = ?, group_name = ?, action_hint = ?, expose_as_google_action = ?,
                        frequency_hz = ?, raw_pulses_json = ?, learned = ?, quality_score = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        label,
                        group_name,
                        action_hint,
                        1 if expose_as_google_action else 0,
                        new_freq,
                        new_pulses,
                        new_learned,
                        new_score,
                        now,
                        btn_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO buttons (id, device_id, key_slug, label, group_name, action_hint, expose_as_google_action, frequency_hz, raw_pulses_json, learned, quality_score, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        btn_id,
                        device_id,
                        key_slug,
                        label,
                        group_name,
                        action_hint,
                        1 if expose_as_google_action else 0,
                        frequency_hz or 38000,
                        json.dumps(raw_pulses_us or _SEED_NEC_FRAME),
                        1 if learned else 0,
                        quality_score or 0,
                        now,
                    ),
                )
            row = conn.execute("SELECT * FROM buttons WHERE id = ?", (btn_id,)).fetchone()
            out = dict(row)
            out["raw_pulses_us"] = json.loads(out.pop("raw_pulses_json") or "[]")
            out["expose_as_google_action"] = bool(out["expose_as_google_action"])
            out["learned"] = bool(out["learned"])
            return out

    def get_button(self, device_id: str, key_slug: str) -> dict[str, Any] | None:
        btn_id = f"{device_id}:{key_slug}"
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM buttons WHERE id = ?", (btn_id,)).fetchone()
            if not row:
                return None
            out = dict(row)
            out["raw_pulses_us"] = json.loads(out.pop("raw_pulses_json") or "[]")
            out["expose_as_google_action"] = bool(out["expose_as_google_action"])
            out["learned"] = bool(out["learned"])
            return out

    def delete_device(self, device_id: str) -> bool:
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM devices WHERE id = ?", (device_id,))
            return cur.rowcount > 0

    def delete_button(self, device_id: str, key_slug: str) -> bool:
        btn_id = f"{device_id}:{key_slug}"
        with self._lock, self._connect() as conn:
            cur = conn.execute("DELETE FROM buttons WHERE id = ?", (btn_id,))
            return cur.rowcount > 0

    def update_device_state(self, device_id: str, new_state: dict[str, Any]) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE devices SET state_json = ? WHERE id = ?",
                (json.dumps(new_state), device_id),
            )

    def save_oauth_code(
        self,
        code: str,
        client_id: str,
        redirect_uri: str,
        code_challenge: str | None,
        code_challenge_method: str | None,
        ttl_s: int = 90,
        subject: str = "admin",
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO oauth_codes (code, client_id, redirect_uri, code_challenge, code_challenge_method, expires_at, subject)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (code, client_id, redirect_uri, code_challenge, code_challenge_method, time.time() + ttl_s, subject),
            )

    def consume_oauth_code(self, code: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM oauth_codes WHERE code = ?", (code,)).fetchone()
            conn.execute("DELETE FROM oauth_codes WHERE code = ?", (code,))
            if not row or row["expires_at"] < time.time():
                return None
            return dict(row)

    def store_refresh_token(self, token: str, user_id: str, client_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "INSERT INTO oauth_refresh_tokens (token, user_id, client_id, revoked, created_at) VALUES (?, ?, ?, 0, ?)",
                (hashlib.sha256(token.encode()).hexdigest(), user_id, client_id, time.time()),
            )

    def rotate_refresh_token(self, old_token: str, new_token: str, client_id: str) -> str | None:
        old_token = hashlib.sha256(old_token.encode()).hexdigest()
        new_token = hashlib.sha256(new_token.encode()).hexdigest()
        with self._lock, self._connect() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT * FROM oauth_refresh_tokens WHERE token = ?", (old_token,)).fetchone()
            if not row:
                return None
            if row["revoked"]:
                # Reuse affects only this account and client.
                conn.execute("UPDATE oauth_refresh_tokens SET revoked = 1 WHERE client_id = ? AND user_id = ?", (row["client_id"],row["user_id"]))
                return None
            if row["client_id"] != client_id:
                return None
            conn.execute("UPDATE oauth_refresh_tokens SET revoked = 1 WHERE token = ?", (old_token,))
            conn.execute(
                "INSERT INTO oauth_refresh_tokens (token, user_id, client_id, revoked, created_at) VALUES (?, ?, ?, 0, ?)",
                (new_token, row["user_id"], client_id, time.time()),
            )
            return str(row["user_id"])

    def active_link(self, fingerprint, subject):
        with self._connect() as conn:
            return bool(conn.execute('SELECT 1 FROM oauth_refresh_tokens WHERE token=? AND user_id=? AND revoked=0', (fingerprint,subject)).fetchone())

    def disconnect(self, subject):
        with self._lock, self._connect() as conn:
            conn.execute('UPDATE oauth_refresh_tokens SET revoked=1 WHERE user_id=?', (subject,))
            conn.execute('DELETE FROM oauth_codes WHERE subject=?', (subject,))

    def revoke_all_tokens(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("UPDATE oauth_refresh_tokens SET revoked = 1")
