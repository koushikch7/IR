from __future__ import annotations
from dataclasses import dataclass
from typing import Protocol, runtime_checkable


@dataclass(frozen=True)
class TransceiverHealth:
    transceiver_id: str
    transport: str  # "ir_usb" | "bluetooth" | "mock"
    connected: bool
    vendor_id: str | None = None
    product_id: str | None = None
    serial: str | None = None
    driver_mode: str = "mock"
    last_heartbeat_epoch: float = 0.0
    reconnect_count: int = 0
    last_error: str | None = None


@dataclass(frozen=True)
class TransmitResult:
    ok: bool
    transceiver_id: str
    transport: str
    bytes_sent: int
    latency_ms: float
    simulated: bool = False


@dataclass(frozen=True)
class LearnedSignal:
    raw_pulses_us: list[int]
    frequency_hz: int
    quality_score: int
    quality_status: str  # "pass" | "warning" | "fail"
    issues: list[str]
    simulated: bool = False


@runtime_checkable
class IRTransceiverPort(Protocol):
    """Hardware-agnostic port implemented by ElkSmartUSBAdapter and MockIRAdapter."""

    transceiver_id: str

    async def connect(self) -> None: ...
    async def close(self) -> None: ...
    async def health_check(self) -> TransceiverHealth: ...
    async def send_raw(self, pulses_us: list[int], freq_hz: int = 38000) -> TransmitResult: ...
    async def receive_raw(self, timeout_s: float = 8.0) -> LearnedSignal: ...


@runtime_checkable
class BluetoothTransportPort(Protocol):
    """Future-scope transport port for BLE / BlueZ device control (e.g. boAt speaker, smart fans)."""

    adapter_id: str

    async def health_check(self) -> TransceiverHealth: ...
    async def scan_devices(self, timeout_s: float = 6.0) -> list[dict]: ...
    async def send_command(self, mac_address: str, characteristic_uuid: str, payload_hex: str) -> TransmitResult: ...
