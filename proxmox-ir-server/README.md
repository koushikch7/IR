# Ocrustar AI IR Server — Proxmox LXC Deployment Guide

Single-container self-hosted IR controller for the **ELKSMART / Ocrustar 7th Gen USB-C IR Blaster** (`VID 045c`), with **live IR learning**, **all-buttons-actionable Google Home voice integration**, and a future-ready **Bluetooth (`BlueZ`/`Bleak`) transport interface**.

## 1. Prepare Proxmox VE Host (USB Passthrough)

Run on your **Proxmox VE host shell**:

```bash
chmod +x scripts/proxmox_setup.sh
./scripts/proxmox_setup.sh 030820250001
```

Add the two lines printed by the script to `/etc/pve/lxc/<CTID>.conf`, then restart your LXC:

```conf
lxc.cgroup2.devices.allow: c 189:* rwm
lxc.mount.entry: /dev/bus/usb dev/bus/usb none bind,optional,create=dir
```

## 2. Configure & Start Container Inside Your LXC

```bash
cp .env.example .env
# Edit .env:
#   PLUGDEV_GID=<value from proxmox_setup.sh, usually 46>
#   IR_ADAPTER=elksmart          (use "mock" to test without USB dongle)
#   ADMIN_PASSWORD=<strong password>
#   JWT_SECRET=$(openssl rand -hex 32)
#   GOOGLE_PROJECT_ID=<your Google Home Cloud-to-Cloud project ID>
#   OAUTH_CLIENT_ID=<your client ID>
#   OAUTH_CLIENT_SECRET=<your client secret>

docker compose up -d --build
```

Verify readiness:

```bash
curl http://127.0.0.1:8080/readyz
```

Open the built-in mobile remote UI at `http://127.0.0.1:8080/` (or forward securely over HTTPS via **Cloudflare Tunnel** / Caddy).

## 3. Learn Your Real Remotes (Projector, boAt Speaker, Ceiling Fan)

The database comes pre-seeded with **Projector**, **boAt Speaker** (with **Bass Up / Bass Down / Treble / EQ / Inputs**), and **Ceiling Fan** buttons.

1. Open the Web UI.
2. Select a device (e.g., **boAt Speaker**).
3. Click **Learn IR** on any button (e.g., **Bass Up**).
4. Within 8 seconds, point your physical boAt remote 15–30 cm from the USB-C dongle and press Bass Up.
5. The server saves the raw timings, runs Capture QA, and immediately exposes the button to Google Home.

## 4. Connect Google Home Voice Control

1. Expose only `/oauth/*` and `/api/v1/google/fulfillment` over HTTPS (e.g., Cloudflare Tunnel pointing to `http://127.0.0.1:8080`).
2. In **Google Home Developer Console** → Cloud-to-Cloud integration:
   - **Authorization URL:** `https://YOUR_DOMAIN/oauth/authorize`
   - **Token URL:** `https://YOUR_DOMAIN/oauth/token`
   - **Fulfillment URL:** `https://YOUR_DOMAIN/api/v1/google/fulfillment`
   - **Client ID / Secret:** matching your `.env`
3. Open the Google Home mobile app → Devices → Add → Works with Google Home → link your server.

### Example Voice Commands (Every Button Works!)

| Voice Command | Action Triggered |
|---|---|
| *"Hey Google, turn on Projector"* | Native `OnOff` trait (`POWER_ON`) |
| *"Hey Google, increase volume on Projector"* | Native `Volume` trait (`VOL_UP`) |
| *"Hey Google, switch Projector to HDMI 2"* | Native `InputSelector` trait |
| *"Hey Google, turn on Ceiling Fan"* | Native `OnOff` trait |
| *"Hey Google, set Ceiling Fan to high"* | Native `FanSpeed` trait |
| *"Hey Google, activate boAt Speaker Bass Up"* | Auto-exposed button `SCENE` |
| *"Hey Google, activate boAt Speaker Bass Down"* | Auto-exposed button `SCENE` |
| *"Hey Google, activate Projector Keystone Up"* | Auto-exposed button `SCENE` |
| *"Hey Google, set boAt Speaker equalizer to movie"* | Native `Modes` trait (`eq`) |

*(Note: After learning new buttons or renaming devices, say "Hey Google, sync my devices".)*

## 5. Future Scope: Bluetooth Devices

All devices share the unified `DeviceTransportPort` architecture (`app/core/ports.py`). When ready to add BLE/BlueZ control (for smart speakers or fans):
1. Uncomment/install `bleak` in `requirements.txt`.
2. Mount `/run/dbus:/run/dbus` in `docker-compose.yml`.
3. Set `BLUETOOTH_ENABLED=true` in `.env` and add devices with `transport: "bluetooth"`.
