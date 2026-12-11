"""Replay two resource lifetimes through real FastAPI and an in-process ASGI sink."""

import asyncio
import unittest
from dataclasses import dataclass, field

from fastapi import Depends, FastAPI
from fastapi.responses import StreamingResponse


@dataclass
class ReportLease:
    closed: bool = False
    lines: tuple[bytes, ...] = (b"queued,2\n", b"ready,1\n")

    def snapshot(self) -> tuple[bytes, ...]:
        if self.closed:
            raise RuntimeError("report lease is closed")
        return self.lines


@dataclass
class Probe:
    events: list[str] = field(default_factory=list)
    first_chunk: asyncio.Event = field(default_factory=asyncio.Event)
    allow_progress: asyncio.Event = field(default_factory=asyncio.Event)
    status: int | None = None
    chunks: list[bytes] = field(default_factory=list)

    async def send(self, message):
        if message["type"] == "http.response.start":
            self.status = message["status"]
            self.events.append("headers")
            return
        body = message["body"]
        if body:
            self.chunks.append(body)
            if len(self.chunks) == 1:
                self.events.append("first-chunk")
                self.first_chunk.set()
                await self.allow_progress.wait()
        if not message.get("more_body", False):
            self.events.append("end")


def make_app(probe: Probe) -> FastAPI:
    app = FastAPI()

    async def borrow():
        lease = ReportLease()
        probe.events.append("borrow")
        try:
            yield lease
        finally:
            lease.closed = True
            probe.events.append("release")

    def response(read):
        async def rows():
            for index in range(2):
                yield read()[index]

        return StreamingResponse(rows(), media_type="text/csv")

    @app.get("/snapshot")
    async def snapshot(lease: ReportLease = Depends(borrow, scope="function")):
        lines = lease.snapshot()
        probe.events.append("handler")
        return response(lambda: lines)

    @app.get("/leased")
    async def leased(lease: ReportLease = Depends(borrow, scope="request")):
        probe.events.append("handler")
        return response(lease.snapshot)

    return app


class DependencyScopeTests(unittest.IsolatedAsyncioTestCase):
    async def run_stream(self, path, while_paused, when_done):
        probe = Probe()
        app = make_app(probe)

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.4"},
            "http_version": "1.1",
            "method": "GET",
            "scheme": "http",
            "path": path,
            "query_string": b"",
            "headers": [],
        }
        task = asyncio.create_task(app(scope, receive, probe.send))
        first_chunk = asyncio.create_task(probe.first_chunk.wait())
        try:
            done, _ = await asyncio.wait(
                {task, first_chunk}, timeout=2, return_when=asyncio.FIRST_COMPLETED
            )
            if task in done:
                task.result()  # Surface an early iterator error, not a timeout.
            self.assertIn(first_chunk, done, "the response did not produce its first chunk")
            self.assertFalse(task.done())
            self.assertEqual(probe.events, while_paused)
            self.assertEqual(probe.status, 200)
            self.assertEqual(probe.chunks, [b"queued,2\n"])
            probe.allow_progress.set()
            await asyncio.wait_for(asyncio.shield(task), timeout=2)
            self.assertEqual(probe.events, when_done)
            self.assertEqual(probe.chunks, [b"queued,2\n", b"ready,1\n"])
        finally:
            for pending in (first_chunk, task):
                if not pending.done():
                    pending.cancel()
            await asyncio.gather(first_chunk, task, return_exceptions=True)

    async def test_function_scope_releases_before_headers(self):
        paused = ["borrow", "handler", "release", "headers", "first-chunk"]
        await self.run_stream("/snapshot", paused, [*paused, "end"])

    async def test_request_scope_releases_after_last_body_event(self):
        paused = ["borrow", "handler", "headers", "first-chunk"]
        await self.run_stream("/leased", paused, [*paused, "end", "release"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
