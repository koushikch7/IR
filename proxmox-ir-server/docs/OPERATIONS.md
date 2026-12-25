# IR controller operations

## Architecture and isolation
The repository root is the optional AI Studio simulator. The deployed controller is `proxmox-ir-server/`: mobile browser → HTTPS proxy → CT108 internal port 18080 → systemd socket proxy → Uvicorn/FastAPI Unix socket → SQLite or the PyUSB D552 driver. The controller runs under an unprivileged service account. The private USB directory maps just the ELKSMART serial, not the full host USB bus. No host setup script is needed when upgrading this installation. Do not run the old all-USB passthrough instructions.

## Data, backups and rollback
Production uses `/var/lib/ircontrol/live.db` (SQLite WAL), private sibling settings JSON, `/etc/ircontrol.env` and `/opt/ir/controller`. The database includes signals, device IDs, OAuth and audit data; do not share it. Use SQLite's online backup API and `PRAGMA integrity_check`, not a raw copy of just the `.db` during writes. Back up private settings and environment separately with restricted permissions. Keep runtime files and credential material out of Git. For rollback stop `ircontrol`, preserve the newest DB/settings first, restore code, then start the unit. Restore a database only if necessary: it can overwrite later learning. `/root/ir-safety` inside this CT contains local snapshots; those snapshots do not protect against loss of the whole container.

## Service and protocol
`ircontrol.service` runs the app; `ir-web.socket` accepts proxy connections. `/healthz`, `/readyz`, UI, exports and administration require app authentication. New web sessions have an eight-hour expiry; only token fingerprints are stored. State changes require the UI header and origin checks. Only `/oauth/authorize`, `/oauth/token` and `/api/v1/google/fulfillment` should be reachable by Google without the proxy login. Do not publish the dashboard unprotected. Changing a button label or device display name keeps its stable scene key. Removing a device cascades through buttons and positions. Saving an empty layout clears positions only.

The private USB node watcher compares path, inode and device number. A true replug reopens libusb in a fresh process; a send must never be automatically repeated (a power toggle could undo itself). A 401 means authentication, not bad IR. A 503 or a learning warning may mean USB unavailable, timeout or invalid waveform. Look at `journalctl -u ircontrol`; do not log secrets or upload live databases.

## Verification
Run `python tests/editor.py` and `python test_studio_local.py` in the app venv. Tests use temporary databases, mock IR and no real Google account. Hardware handshake is distinct from observing an appliance respond. When changing UI assets, version their URLs and test desktop drag/drop and tap/keyboard workflows. To validate Google linking in production, link a real project and try a learned scene with an observer present. Do not infer end-to-end success from mock execution.

## Known limitations and future work
- IR is one-way and line-of-sight. Carrier is assumed to be 38 kHz; RF/Bluetooth-only remotes are not handled. An accepted recording may still be the wrong command. Get the remote model before repeatedly retraining a nonresponsive fan.
- Earlier learning accepted zero-length timings. Originals remain in JSON, but mobile files omit unusable signals. A validated leading standard NEC frame can be used where only its tail is bad. No general repair of arbitrary recordings is promised.
- Google eligibility is local until SYNC. There is no receipt for a spoken action or measured appliance state. AI model availability depends on the user’s key, region and quota. Browser layouts approximate a grid rather than a pixel-identical remote.
- Layout drafts are per tab, with no multi-editor conflict merge. There is no per-item restore UI. Proposed, not implemented: per-device revision/undo, measured carrier support, real-browser visual regression CI and optional Google Request Sync.
