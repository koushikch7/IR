from __future__ import annotations
import asyncio
import glob
from contextlib import suppress
import logging
import os
import time
from collections import deque
from typing import Any, Deque

import yaml
from app.core.codec import analyze_signal_quality
from app.core.ports import IRTransceiverPort, LearnedSignal, TransceiverHealth, TransmitResult

logger = logging.getLogger("ocustar.usb")


class BurstRateLimiter:
    """Prevents runaway retry loops or voice storms from overheating the USB-C IR LED."""

    def __init__(self, max_bursts: int = 14, window_s: float = 2.0, min_cooldown_ms: int = 120):
        self._max_bursts = max_bursts
        self._window_s = window_s
        self._min_cooldown_s = min_cooldown_ms / 1000.0
        self._history: Deque[float] = deque()

    async def acquire(self) -> None:
        now = time.monotonic()
        while self._history and (now - self._history[0]) > self._window_s:
            self._history.popleft()
        if len(self._history) >= self._max_bursts:
            wait_s = self._window_s - (now - self._history[0])
            raise RuntimeError(f"IR thermal burst limit reached; retry in {wait_s:.2f}s")
        if self._history:
            gap = now - self._history[-1]
            if gap < self._min_cooldown_s:
                await asyncio.sleep(self._min_cooldown_s - gap)
        self._history.append(time.monotonic())


class ElkSmartUSBAdapter(IRTransceiverPort):
    """
    Upstream-safe adapter around deadboy18/Ocrustar-USB-IR (VID 045c) using pyusb/libusb.
    Falls back cleanly when run in mock mode (IR_ADAPTER=mock).
    """

    def __init__(
        self,
        transceiver_id: str = "living-room-usb",
        config_path: str = "config/usb_pids.yaml",
        force_mock: bool = False,
    ):
        self.transceiver_id = transceiver_id
        self._config_path = config_path
        self._force_mock = force_mock
        self._lock = asyncio.Lock()
        self._limiter = BurstRateLimiter()
        self._driver: Any = None
        self._connected = False
        self._driver_mode = "mock" if force_mock else "elksmart"
        self._vid = 0x045C
        self._pids: list[int] = [0x0134, 0x0148, 0x0195]
        self._serial = "030820250001"
        self._binding = None
        self._last_heartbeat = 0.0
        self._reconnect_count = 0
        self._last_error: str | None = None

    def _load_config(self) -> None:
        if not os.path.exists(self._config_path):
            return
        with open(self._config_path, "r", encoding="utf-8") as fh:
            cfg = yaml.safe_load(fh) or {}
        if "vendor_id" in cfg:
            self._vid = int(cfg["vendor_id"])
        if "supported_product_ids" in cfg:
            self._pids = [int(p) for p in cfg["supported_product_ids"]]
        tx_list = cfg.get("transceivers") or []
        if tx_list:
            first = tx_list[0]
            self._serial = str(first.get("serial", self._serial))
            rl = first.get("rate_limit") or {}
            self._limiter = BurstRateLimiter(
                max_bursts=int(rl.get("max_bursts_per_window", 14)),
                window_s=float(rl.get("window_seconds", 2.0)),
                min_cooldown_ms=int(rl.get("min_cooldown_ms", 120)),
            )

    def _try_open_real_usb(self) -> Any:
        import usb.core, usb.util
        from app.adapters.ocrustar_pinned import OcrustarDevice
        dev = usb.core.find(idVendor=0x045c, idProduct=0x0131, custom_match=lambda d: d.serial_number == self._serial)
        if dev is None:
            raise RuntimeError("Configured ELKSMART dongle not found")
        class CheckedDevice(OcrustarDevice):
            def _write(self, data):
                if self.ep_out.write(data, timeout=500) != len(data):
                    raise IOError("Incomplete USB write")
                return True
        driver = CheckedDevice()
        driver.device = dev
        try:
            endpoints = dev.get_active_configuration()[(0, 0)]
            driver.ep_out = usb.util.find_descriptor(endpoints, bEndpointAddress=0x02)
            driver.ep_in = usb.util.find_descriptor(endpoints, bEndpointAddress=0x82)
            if not (driver.ep_out and driver.ep_in and driver.handshake()):
                raise RuntimeError("USB handshake failed")
            self._driver_mode = driver.device_type
            return driver
        except Exception:
            driver.close()
            raise

    async def _io(self, fn):
        try:
            return await asyncio.to_thread(fn)
        except Exception as exc:
            if self._driver: self._driver.close()
            self._driver = None
            self._connected = False
            self._last_error = str(exc)
            raise

    async def connect(self) -> None:
        async with self._lock:
            self._load_config()
            if self._force_mock:
                self._connected = True
                self._driver_mode = "mock"
                self._last_heartbeat = time.time()
                self._last_error = None
                return

            try:
                self._driver = await asyncio.to_thread(self._try_open_real_usb)
                self._connected = True
                self._driver_mode = self._driver.device_type
                print('IR connected: '+self._driver_mode,flush=True)
                self._last_heartbeat = time.time()
                self._last_error = None
                logger.info("ElkSmart USB IR connected (%s)", self.transceiver_id)
            except Exception as exc:
                self._connected = False
                self._driver = None
                self._last_error = str(exc)
                logger.warning("USB init failed: %s", exc)

    def _node(self):
        for path in glob.glob('/dev/bus/usb/[0-9]*/[0-9]*'):
            try:
                st=os.stat(path)
                # USB traffic may update inode timestamps without replacing the device.
                return (path,st.st_ino,st.st_rdev)
            except FileNotFoundError: continue
        return None

    async def monitor(self):
        if self._force_mock: return
        previous=self._node()
        self._binding=previous
        while True:
            async with self._lock:
                node=self._node()
                if node and node != previous:
                    # libusb's enumeration cache can survive a replug in LXC. A fresh
                    # service process opens only the new node. Never replay a command.
                    print('IR replug detected; reopening USB with a fresh service process',flush=True)
                    os._exit(75)
                previous=node
                if node != self._binding or not self._connected:
                    if self._driver:
                        with suppress(Exception): self._driver.close()
                    self._driver=None; self._connected=False; self._binding=node
                    if not node:
                        self._last_error='IR blaster unplugged'
                    else:
                        try:
                            self._driver=await asyncio.to_thread(self._try_open_real_usb)
                            self._connected=True; self._last_error=None; self._last_heartbeat=time.time(); self._reconnect_count+=1
                        except Exception:
                            self._last_error='Cannot open the IR device; check its private USB mapping and permissions'
                    if self._connected: print('IR hotplug: '+self._driver_mode+' ready',flush=True)
            await asyncio.sleep(4)

    async def close(self) -> None:
        async with self._lock:
            if self._driver: self._driver.close()
            self._driver = None
            self._connected = False

    async def health_check(self) -> TransceiverHealth:
        return TransceiverHealth(
            transceiver_id=self.transceiver_id,
            transport="mock" if self._force_mock else "ir_usb",
            connected=self._connected,
            vendor_id=hex(self._vid),
            product_id=hex(self._pids[0]) if self._pids else None,
            serial=self._serial,
            driver_mode=self._driver_mode,
            last_heartbeat_epoch=self._last_heartbeat,
            reconnect_count=self._reconnect_count,
            last_error=self._last_error,
        )

    async def send_raw(self, pulses_us: list[int], freq_hz: int = 38000) -> TransmitResult:
        if not pulses_us:
            raise ValueError("pulses_us cannot be empty")
        start = time.perf_counter()
        async with self._lock:
            await self._limiter.acquire()

            if self._force_mock:
                await asyncio.sleep(0.03)
                self._last_heartbeat = time.time()
                return TransmitResult(
                    ok=True,
                    transceiver_id=self.transceiver_id,
                    transport="mock",
                    bytes_sent=max(8, len(pulses_us)),
                    latency_ms=round((time.perf_counter() - start) * 1000, 2),
                    simulated=True,
                )

            if not self._connected or self._driver is None:
                self._reconnect_count += 1
                self._driver = await asyncio.to_thread(self._try_open_real_usb)
                self._connected = True
                self._last_error = None

            def _do_tx() -> int:
                if hasattr(self._driver, "send_raw"):
                    self._driver.send_raw(pulses_us, freq_hz)
                    return len(pulses_us)
                if hasattr(self._driver, "transmit"):
                    self._driver.transmit(pulses_us, freq_hz=freq_hz)
                    return len(pulses_us)
                raise RuntimeError(
                    "USB device detected, but vendor/ocrustar_usb_ir driver class was not found. "
                    "Build with FETCH_UPSTREAM_DRIVER=true and verify class name in elksmart_adapter.py."
                )

            bytes_sent = await self._io(_do_tx)
            self._last_heartbeat = time.time()
            return TransmitResult(
                ok=True,
                transceiver_id=self.transceiver_id,
                transport="ir_usb",
                bytes_sent=bytes_sent,
                latency_ms=round((time.perf_counter() - start) * 1000, 2),
                simulated=False,
            )

    async def receive_raw(self, timeout_s: float = 8.0) -> LearnedSignal:
        async with self._lock:
            if self._force_mock:
                await asyncio.sleep(0.4)
                sample = [
                    9000, 4500, 560, 560, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560,
                    560, 560, 560, 1690, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
                    560, 1690, 560, 560, 560, 1690, 560, 560, 560, 560, 560, 560, 560, 560, 560, 560,
                    560, 560, 560, 1690, 560, 560, 560, 1690, 560, 1690, 560, 1690, 560, 1690, 560, 1690,
                    560, 1690, 560, 39500,
                ]
                qa = analyze_signal_quality(sample, 38000)
                return LearnedSignal(
                    raw_pulses_us=sample,
                    frequency_hz=38000,
                    quality_score=qa["score"],
                    quality_status=qa["status"],
                    issues=qa["issues"],
                    simulated=True,
                )

            if not self._connected or self._driver is None:
                self._driver = await asyncio.to_thread(self._try_open_real_usb)
                self._connected = True

            def _do_rx() -> tuple[list[int], int]:
                if hasattr(self._driver, "receive_raw"):
                    res = self._driver.receive_raw(timeout=timeout_s)
                    if isinstance(res, tuple) and len(res) == 2:
                        return list(res[0]), int(res[1])
                    return list(res), 38000
                if hasattr(self._driver, "learn"):
                    pulses = self._driver.learn(timeout=timeout_s)
                    if not pulses: raise TimeoutError("No complete IR signal captured; try again")
                    return list(pulses), 38000
                raise RuntimeError(
                    "USB device detected, but vendor/ocrustar_usb_ir receive method was not found. "
                    "Verify driver API in vendor/ocrustar_usb_ir."
                )

            pulses_us, freq_hz = await self._io(_do_rx)
            qa = analyze_signal_quality(pulses_us, freq_hz)
            self._last_heartbeat = time.time()
            return LearnedSignal(
                raw_pulses_us=pulses_us,
                frequency_hz=freq_hz,
                quality_score=qa["score"],
                quality_status=qa["status"],
                issues=qa["issues"],
                simulated=False,
            )
