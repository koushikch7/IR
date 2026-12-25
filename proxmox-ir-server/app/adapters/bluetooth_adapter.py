from __future__ import annotations
import os
import time
from app.core.ports import BluetoothTransportPort, TransceiverHealth, TransmitResult


class BluetoothTransportAdapter(BluetoothTransportPort):
    """
    Future-scope adapter implementing BluetoothTransportPort.
    Enable by mounting D-Bus / BlueZ into the container, adding `bleak` to requirements.txt,
    and setting BLUETOOTH_ENABLED=true in .env.
    """

    def __init__(self, adapter_id: str = "hci0"):
        self.adapter_id = adapter_id
        self.enabled = os.getenv("BLUETOOTH_ENABLED", "false").lower() == "true"

    async def health_check(self) -> TransceiverHealth:
        return TransceiverHealth(
            transceiver_id=self.adapter_id,
            transport="bluetooth",
            connected=self.enabled,
            driver_mode="bluez_future" if self.enabled else "disabled",
            last_heartbeat_epoch=time.time(),
            last_error=None if self.enabled else "Bluetooth transport is disabled (set BLUETOOTH_ENABLED=true when ready).",
        )

    async def scan_devices(self, timeout_s: float = 6.0) -> list[dict]:
        if not self.enabled:
            return []
        try:
            from bleak import BleakScanner  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError("Install bleak and mount /run/dbus for Bluetooth scanning.") from exc
        found = await BleakScanner.discover(timeout=timeout_s)
        return [{"name": d.name or "Unknown", "address": d.address} for d in found]

    async def send_command(self, mac_address: str, characteristic_uuid: str, payload_hex: str) -> TransmitResult:
        if not self.enabled:
            raise RuntimeError("Bluetooth transport is not enabled. Set BLUETOOTH_ENABLED=true in .env.")
        try:
            from bleak import BleakClient  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError("Install bleak to transmit Bluetooth GATT commands.") from exc
        start = time.perf_counter()
        payload = bytes.fromhex(payload_hex.replace(" ", ""))
        async with BleakClient(mac_address) as client:
            await client.write_gatt_char(characteristic_uuid, payload)
        return TransmitResult(
            ok=True,
            transceiver_id=self.adapter_id,
            transport="bluetooth",
            bytes_sent=len(payload),
            latency_ms=round((time.perf_counter() - start) * 1000, 2),
        )
