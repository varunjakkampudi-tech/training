import asyncio
import sys
import unittest

from python_async_collection import collect


@unittest.skipIf(sys.version_info < (3, 11), 'TaskGroup requires Python 3.11+')
class CollectorTests(unittest.IsolatedAsyncioTestCase):
    async def test_in_flight_bound_and_input_order(self):
        active = peak = 0
        entered, release = asyncio.Event(), asyncio.Event()
        finished = []

        async def inspect(source):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            if source == "first":
                await entered.wait()
                await release.wait()
            if source == "second":
                entered.set()
            finished.append(source)
            if source == "second":
                release.set()
            active -= 1
            return "degraded" if source == "second" else "available"

        observed = await collect(["first", "second", "third"], inspect, workers=2)
        self.assertEqual(peak, 2)
        self.assertEqual(finished, ["second", "third", "first"])
        self.assertEqual(observed, [("first", "available"), ("second", "degraded"), ("third", "available")])

    async def test_failed_child_cancels_sibling_and_waits_for_cleanup(self):
        entered, cleaned = asyncio.Event(), asyncio.Event()

        async def inspect(source):
            if source == "failed":
                await entered.wait()
                raise OSError("synthetic reader failure")
            entered.set()
            try:
                await asyncio.Event().wait()
            finally:
                await asyncio.sleep(0)
                cleaned.set()

        with self.assertRaises(ExceptionGroup) as caught:
            await collect(["slow", "failed"], inspect, workers=2)
        self.assertTrue(cleaned.is_set())
        self.assertIsInstance(caught.exception.exceptions[0], OSError)

    async def test_group_deadline_runs_sibling_cleanup(self):
        cleaned = asyncio.Event()

        async def inspect(_):
            try:
                await asyncio.Event().wait()
            finally:
                cleaned.set()

        with self.assertRaises(TimeoutError):
            await collect(["slow"], inspect, budget=.1)
        self.assertTrue(cleaned.is_set())

    async def test_child_cancel_never_returns_a_partial_report(self):
        async def inspect(source):
            if source == "stopped":
                raise asyncio.CancelledError()
            return "available"

        with self.assertRaisesRegex(RuntimeError, "cancelled"):
            await collect(["stopped", "other"], inspect, workers=2)
        self.assertEqual(await collect([], inspect), [])

    async def test_validation_and_unknown_status(self):
        async def inspect(_):
            return "unknown"

        with self.assertRaises(ValueError):
            await collect(["same", "same"], inspect)
        with self.assertRaises(ValueError):
            await collect(["one"], inspect, workers=True)
        with self.assertRaises(ExceptionGroup) as caught:
            await collect(["one"], inspect)
        self.assertIsInstance(caught.exception.exceptions[0], ValueError)
