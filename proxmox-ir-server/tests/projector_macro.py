"""Standalone synthetic tests. No application startup, database or hardware adapter."""
import asyncio
import sys
import unittest
from pathlib import Path
from time import monotonic
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services import projector_macro as macro

FRAME = [500, 600] * 3
OK = SimpleNamespace(ok=True)
BAD = SimpleNamespace(ok=False)


class Selector(unittest.TestCase):
    def test_exact_projector_and_key(self):
        key = dict(key_slug='key_00e375136364', label='Renamed', learned=True,
                   expose_as_google_action=True, raw_pulses_us=FRAME, frequency_hz=38000)
        dev = dict(owner='admin', id='projector', category='TV', buttons=[key])
        self.assertEqual(macro.power_key(dev), key)
        self.assertIsNot(macro.power_key(dev)['raw_pulses_us'], FRAME)
        for change in [dict(owner='other'), dict(id='other~projector'), dict(category='FAN')]:
            self.assertIsNone(macro.power_key({**dev, **change}))
        for change in [dict(key_slug='power_on', label='Power'), dict(learned=False),
                       dict(expose_as_google_action=False), dict(raw_pulses_us=None),
                       dict(raw_pulses_us=[500, 600]), dict(raw_pulses_us=[-1]*6)]:
            self.assertIsNone(macro.power_key({**dev, 'buttons': [{**key, **change}]}))


class Dispatch(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        # Production runs one loop; each test has its own loop and request history.
        for name, value in [('_lock', asyncio.Lock()), ('_requests', {})]:
            p = patch.object(macro, name, value)
            p.start()
            self.addCleanup(p.stop)

    async def test_pair_excludes_ordinary_and_duplicate(self):
        started, release = asyncio.Event(), asyncio.Event()
        calls, ends = [], []

        async def raw(p, f):
            calls.append((list(p), f, monotonic()))
            if len(calls) == 1:
                started.set()
                await release.wait()
            ends.append(monotonic())
            return OK

        tx = SimpleNamespace(send_raw=raw)
        pulses = FRAME.copy()
        pair = asyncio.create_task(macro.send_confirm(tx, pulses, 38000, 'google'))
        await started.wait()
        pulses[0] = 7
        ordinary = asyncio.create_task(macro.send_one(tx, [42], 40000))
        with self.assertRaises(macro.DuplicateRequest):
            await asyncio.wait_for(macro.send_confirm(tx, FRAME, 38000, 'google'), 1)
        await asyncio.sleep(0.04)
        self.assertEqual(len(calls), 1)
        release.set()
        self.assertEqual(await asyncio.gather(pair, ordinary), [OK, OK])
        self.assertEqual([(p, f) for p, f, _ in calls], [(FRAME, 38000)]*2 + [([42], 40000)])
        self.assertGreaterEqual(calls[1][2] - ends[0], 0.3)
        with self.assertRaises(macro.DuplicateRequest):
            await macro.send_confirm(tx, FRAME, 38000, 'google')
        self.assertEqual(len(calls), 3)

    async def test_failures_never_retry(self):
        with patch.object(macro, '_GAP', 0):
            for i, results in enumerate([[BAD], [OK, BAD], [OSError()], [OK, OSError()]]):
                tx = SimpleNamespace(send_raw=AsyncMock(side_effect=results))
                if isinstance(results[-1], Exception):
                    with self.assertRaises(OSError) as ex:
                        await macro.send_confirm(tx, FRAME, 38000, str(i))
                    self.assertIs(ex.exception, results[-1])
                else:
                    self.assertIs(await macro.send_confirm(tx, FRAME, 38000, str(i)), BAD)
                with self.assertRaises(macro.DuplicateRequest):
                    await macro.send_confirm(tx, FRAME, 38000, str(i))
                self.assertEqual(tx.send_raw.await_count, len(results))
        tx = SimpleNamespace(send_raw=AsyncMock(side_effect=OSError()))
        with self.assertRaises(OSError):
            await macro.send_one(tx, FRAME, 38000)
        tx.send_raw.assert_awaited_once()

    async def test_capacity_and_expiry(self):
        tx = SimpleNamespace(send_raw=AsyncMock(return_value=BAD))
        with patch.object(macro, '_LIMIT', 1), patch.object(macro, 'monotonic', return_value=10) as clock:
            await macro.send_confirm(tx, FRAME, 38000, 'a')
            clock.return_value += macro._TTL - 1
            with self.assertRaises(RuntimeError):
                await macro.send_confirm(tx, FRAME, 38000, 'b')
            with self.assertRaises(macro.DuplicateRequest):
                await macro.send_confirm(tx, FRAME, 38000, 'a')
            clock.return_value += 2
            await macro.send_confirm(tx, FRAME, 38000, 'a')
        self.assertEqual(tx.send_raw.await_count, 2)

    async def test_cancellation_keeps_lock_and_id(self):
        start, finish = asyncio.Event(), asyncio.Event()
        async def raw(p, f):
            start.set()
            await finish.wait()
            return OK
        tx = SimpleNamespace(send_raw=AsyncMock(side_effect=raw))
        pair = asyncio.create_task(macro.send_confirm(tx, FRAME, 38000, 'cancel'))
        await start.wait()
        pair.cancel()
        ordinary = asyncio.create_task(macro.send_one(tx, FRAME, 38000))
        await asyncio.sleep(0)
        tx.send_raw.assert_awaited_once()
        finish.set()
        with self.assertRaises(asyncio.CancelledError):
            await pair
        await ordinary
        with self.assertRaises(macro.DuplicateRequest):
            await macro.send_confirm(tx, FRAME, 38000, 'cancel')
        self.assertEqual(tx.send_raw.await_count, 2)


if __name__ == '__main__':
    unittest.main()
