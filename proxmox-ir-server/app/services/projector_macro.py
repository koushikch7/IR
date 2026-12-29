"""Projector confirmation and shared IR dispatch for the single service event loop."""
import asyncio
from time import monotonic

from app.core.capture import usable
from app.core.ports import IRTransceiverPort, TransmitResult

_lock = asyncio.Lock()
_GAP = 0.3
_TTL = 120.0
_LIMIT = 1024
# None reserves an ID while queued or transmitting; other values are expiry times.
_requests: dict[str, float | None] = {}


class DuplicateRequest(ValueError):
    """Already attempted or in progress; does not imply the first attempt succeeded."""


def power_key(dev: dict | None) -> dict | None:
    """Return a replay-ready button copy. Never infer a power key from its label."""
    if not dev or (dev.get('owner'), dev.get('id'), dev.get('category')) != ('admin', 'projector', 'TV'):
        return None
    for button in dev.get('buttons', []):
        if (button.get('key_slug') != 'key_00e375136364' or not button.get('learned')
                or not button.get('expose_as_google_action')):
            continue
        raw = button.get('raw_pulses_us')
        if isinstance(raw, list) and all(type(n) is int for n in raw):
            pulses = usable(raw)
            if pulses:
                return {**button, 'raw_pulses_us': list(pulses)}
    return None


def _reserve(request_id: str) -> None:
    if not isinstance(request_id, str) or not 0 < len(request_id) <= 256:
        raise ValueError('Expected a non-empty request ID of at most 256 characters')
    now = monotonic()
    for key, end in list(_requests.items()):
        if end is not None and end <= now:
            del _requests[key]
    if request_id in _requests:
        raise DuplicateRequest('Projector activation already attempted')
    if len(_requests) >= _LIMIT:
        raise RuntimeError('Projector request cache full')  # Do not evict protected IDs.
    _requests[request_id] = None


async def _dispatch(tx, pulses, freq_hz):
    # The adapter can use a worker thread. Keep the lock until the send settles
    # even if the requesting task is cancelled; never start a follow-up on cancel.
    task = asyncio.ensure_future(tx.send_raw(pulses, freq_hz))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        while not task.done():
            try:
                await asyncio.shield(task)
            except asyncio.CancelledError:
                continue
        if not task.cancelled():
            task.exception()
        raise


async def send_one(tx: IRTransceiverPort, pulses: list[int], freq_hz: int) -> TransmitResult:
    async with _lock:
        return await _dispatch(tx, pulses, freq_hz)


async def send_confirm(tx: IRTransceiverPort, pulses: list[int], freq_hz: int,
                       request_id: str | None = None) -> TransmitResult:
    """Return first unsuccessful result or the second result. Never retry either send."""
    frame = tuple(pulses)
    if request_id is not None:
        _reserve(request_id)  # Before first await, so concurrent duplicates cannot queue.
    try:
        async with _lock:
            first = await _dispatch(tx, list(frame), freq_hz)
            if not first.ok:
                return first
            deadline = monotonic() + _GAP
            while (remaining := deadline - monotonic()) > 0:
                await asyncio.sleep(remaining)
            return await _dispatch(tx, list(frame), freq_hz)
    finally:
        if request_id is not None:
            _requests[request_id] = monotonic() + _TTL
