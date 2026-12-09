"""Run: python -B examples/python-backend-retry-test.py"""
import asyncio
from collections import Counter
from contextlib import suppress
import importlib
import unittest

lab = importlib.import_module("python-backend-retry")


class RetryLab(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.hits, self.events = Counter(), {}
        self.gate = asyncio.Event()
        self.handlers = set()
        self.server = await asyncio.start_server(self.handle, "127.0.0.1", 0)
        self.port = self.server.sockets[0].getsockname()[1]

    async def asyncTearDown(self):
        self.server.close()
        await self.server.wait_closed()
        self.gate.set()
        if self.handlers:
            await asyncio.wait_for(asyncio.gather(*tuple(self.handlers)), 3)

    def seen(self, path):
        return self.events.setdefault(path, asyncio.Event())

    async def handle(self, reader, writer):
        task = asyncio.current_task()
        self.handlers.add(task)
        try:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 2)
            method, path, protocol = raw.split(b"\r\n", 1)[0].decode().split()
            assert method == "GET" and protocol == "HTTP/1.1"
            self.hits[path] += 1
            self.seen(path).set()
            if path.startswith("/park"):
                # Wait for cancellation to produce a real client-side EOF.
                if not await asyncio.wait_for(reader.read(1), 2):
                    self.seen(path + "/closed").set()
                return
            if path.startswith("/gate"):
                await self.gate.wait()
            if path == "/bad":
                response = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nContent-Length: 2\r\n\r\nok"
            elif path == "/missing":
                response = b"HTTP/1.1 404 Not Found\r\nContent-Length: 2\r\n\r\nno"
            elif path == "/busy-advised":
                response = b"HTTP/1.1 503 Unavailable\r\nRetry-After: 60\r\nContent-Length: 2\r\n\r\nno"
            elif path == "/rate":
                response = b"HTTP/1.1 429 Too Many Requests\r\nRetry-After: 60\r\nContent-Length: 2\r\n\r\nno"
            elif path == "/busy" or path == "/flaky" and self.hits[path] < 3:
                response = b"HTTP/1.1 503 Unavailable\r\nContent-Length: 2\r\n\r\nno"
            else:
                response = b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"
            writer.write(response)
            await writer.drain()
        except (OSError, asyncio.IncompleteReadError):
            # Client can cancel or time out before receiving any reply.
            pass
        finally:
            writer.close()
            with suppress(OSError):
                await writer.wait_closed()
            self.handlers.remove(task)

    async def test_two_real_http_503_then_success(self):
        client = lab.RetryClient(self.port)
        self.assertEqual(await client.get("/flaky"), b"ok")
        self.assertEqual(self.hits["/flaky"], 3)
        self.assertEqual(client.counters, {"attempt": 3, "retryable_status": 2,
                                           "backoff": 2, "success": 1})

    async def test_nonretryable_and_malformed_response(self):
        client = lab.RetryClient(self.port)
        for path, status in (("/missing", 404), ("/rate", 429), ("/busy-advised", 503)):
            with self.assertRaises(lab.RejectedStatus) as problem:
                await client.get(path)
            self.assertEqual(problem.exception.status, status)
            self.assertEqual(self.hits[path], 1)
        with self.assertRaisesRegex(lab.BadResponse, "one bounded Content-Length"):
            await client.get("/bad")
        self.assertEqual(self.hits["/bad"], 1)
        self.assertEqual(client.counters, {"attempt": 4, "RejectedStatus": 3, "BadResponse": 1})

    async def test_attempt_limit_not_time_limit(self):
        client = lab.RetryClient(self.port, lab.Policy(attempts=2))
        with self.assertRaises(lab.AttemptsExhausted):
            await client.get("/busy")
        self.assertEqual(self.hits["/busy"], 2)
        self.assertEqual(client.counters["backoff"], 1)
        self.assertEqual(client.counters["deadline"], 0)

    async def test_total_stops_long_attempt_before_any_retry(self):
        client = lab.RetryClient(self.port, lab.Policy(total=0.25, attempt=1.0))
        with self.assertRaises(lab.DeadlineExceeded):
            await client.get("/park-total")
        await asyncio.wait_for(self.seen("/park-total/closed").wait(), 2)
        self.assertEqual(self.hits["/park-total"], 1)
        self.assertEqual(client.counters, {"attempt": 1, "deadline": 1})

    async def test_attempt_timeout_closes_socket_and_retries(self):
        client = lab.RetryClient(self.port, lab.Policy(total=2, attempt=0.15, attempts=2))
        with self.assertRaises(lab.AttemptsExhausted):
            await client.get("/park-attempt")
        await asyncio.wait_for(self.seen("/park-attempt/closed").wait(), 2)
        self.assertEqual(self.hits["/park-attempt"], 2)
        self.assertEqual(client.counters["retryable_transport"], 2)

    async def test_total_includes_admission_and_backoff(self):
        client = lab.RetryClient(self.port, lab.Policy(total=0.15, attempt=1.0,
                                                       delay=0.4, cap=0.4, concurrency=1))
        async with client.permits:
            with self.assertRaises(lab.DeadlineExceeded):
                await client.get("/queued")
        self.assertEqual(self.hits["/queued"], 0)
        self.assertEqual(client.counters["attempt"], 0)
        with self.assertRaises(lab.DeadlineExceeded):
            await client.get("/busy")
        self.assertEqual(self.hits["/busy"], 1)
        self.assertEqual(client.counters, {"deadline": 2, "attempt": 1,
                                           "backoff": 1, "retryable_status": 1})

    async def test_external_cancellation_closes_before_reusing_admission(self):
        client = lab.RetryClient(self.port, lab.Policy(total=3, attempt=2, concurrency=1))
        task = asyncio.create_task(client.get("/park-cancel"))
        try:
            await asyncio.wait_for(self.seen("/park-cancel").wait(), 2)
        finally:
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
        await asyncio.wait_for(self.seen("/park-cancel/closed").wait(), 2)
        self.assertEqual(await client.get("/normal"), b"ok")
        self.assertEqual(client.in_flight, 0)
        self.assertEqual(client.counters, {"attempt": 2, "success": 1, "cancelled": 1})

    async def test_concurrency_gate_does_not_allow_third_socket(self):
        client = lab.RetryClient(self.port, lab.Policy(total=3, attempt=2, concurrency=2))
        async with asyncio.TaskGroup() as group:
            a, b = [group.create_task(client.get("/gate/" + n)) for n in ("one", "two")]
            for n in ("one", "two"):
                await asyncio.wait_for(self.seen("/gate/" + n).wait(), 1)
            c = group.create_task(client.get("/gate/three"))
            try:
                with self.assertRaises(TimeoutError):
                    await asyncio.wait_for(self.seen("/gate/three").wait(), 0.08)
                self.assertEqual(client.peak, 2)
            finally:
                self.gate.set()
        self.assertEqual([job.result() for job in (a, b, c)], [b"ok"] * 3)
        self.assertEqual(self.hits["/gate/three"], 1)
        self.assertEqual(client.in_flight, 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
