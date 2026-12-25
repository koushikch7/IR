#!/usr/bin/env bash
set -euo pipefail

# Proxmox VE host setup script for ElkSmart / Ocrustar 7th Gen USB-C IR Blaster
VENDOR_ID="045c"
SERIAL_ID="${1:-030820250001}"
RULE_PATH="/etc/udev/rules.d/99-elksmart-ir.rules"

echo "[1/4] Checking USB visibility for vendor ${VENDOR_ID}..."
if command -v lsusb >/dev/null 2>&1; then
  lsusb -d "${VENDOR_ID}:" || echo "WARNING: Device not currently plugged in (rule will still be installed)."
fi

echo "[2/4] Installing hardened udev rule to ${RULE_PATH}..."
cat <<EOF > "${RULE_PATH}"
# ElkSmart / Ocrustar USB IR Blaster — least-privilege plugdev group, autosuspend disabled
SUBSYSTEM=="usb", ATTR{idVendor}=="${VENDOR_ID}", ATTR{serial}=="${SERIAL_ID}", MODE="0660", GROUP="plugdev", ATTR{power/control}="on", SYMLINK+="elksmart_ir"
SUBSYSTEM=="usb", ATTR{idVendor}=="${VENDOR_ID}", MODE="0660", GROUP="plugdev", ATTR{power/control}="on"
EOF

echo "[3/4] Reloading udev rules..."
udevadm control --reload-rules
udevadm trigger --subsystem-match=usb --attr-match="idVendor=${VENDOR_ID}" || true
sleep 1

PLUGDEV_GID="$(getent group plugdev | cut -d: -f3 || echo 46)"
echo "[4/4] Setup complete. Host plugdev GID=${PLUGDEV_GID}"
ls -la /dev/elksmart_ir 2>/dev/null || true

cat <<NEXT

Add these two lines to your Proxmox LXC config (/etc/pve/lxc/<CTID>.conf), then reboot the LXC:
  lxc.cgroup2.devices.allow: c 189:* rwm
  lxc.mount.entry: /dev/bus/usb dev/bus/usb none bind,optional,create=dir

Then inside your LXC:
  cp .env.example .env
  # Update PLUGDEV_GID=${PLUGDEV_GID}, ADMIN_PASSWORD, JWT_SECRET, GOOGLE_PROJECT_ID, OAUTH_CLIENT_*
  docker compose up -d --build
NEXT
