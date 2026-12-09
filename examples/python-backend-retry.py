"""Small local HTTP/1.1 retry budget fixture, not a general HTTP client."""
import asyncio
from collections import Counter
from dataclasses import dataclass
import math
import re

MAX_BODY = 256
MAX_HEADERS = 2048
RETRYABLE = frozenset({502, 503, 504})


class AttemptTimeout(Exception):
    """The attempt exhausted its own shorter time budget."""


class AttemptsExhausted(Exception):
    """The operation reached its configured attempt count."""


class DeadlineExceeded(Exception):
    """Admission, request or backoff consumed the operation budget."""


class RejectedStatus(Exception):
    """Return non-retryable responses, preserving the numeric status."""

    def __init__(self, status):
        super().__init__(f"non-retryable HTTP status {status}")
        self.status = status


class BadResponse(Exception):
    """Unsupported application or framing response; never retry blindly."""


@dataclass(frozen=True)
class Policy:
    total: float = 1.2
    attempt: float = 0.25
    delay: float = 0.02
    cap: float = 0.08
    attempts: int = 3
    concurrency: int = 2

    def __post_init__(self):
        if not all(math.isfinite(x) and 0 < x <= 30 for x in
                   (self.total, self.attempt, self.delay, self.cap)):
            raise ValueError("time budgets must be positive, finite and at most 30 seconds")
        if self.delay > self.cap or type(self.attempts) is not int or not 1 <= self.attempts <= 5:
            raise ValueError("expected bounded backoff and one to five attempts")
        if type(self.concurrency) is not int or not 1 <= self.concurrency <= 8:
            raise ValueError("concurrency must be one to eight")


class RetryClient:
    """One event-loop client; every attempt is a GET to an IPv4 loopback server."""

    def __init__(self, port, policy=Policy()):
        if type(port) is not int or not 1 <= port <= 65535:
            raise ValueError("invalid loopback TCP port")
        self.port = port
        self.policy = policy
        self.permits = asyncio.Semaphore(policy.concurrency)
        self.counters = Counter()
        self.in_flight = self.peak = 0

    async def _request(self, path):
        reader, writer = await asyncio.open_connection("127.0.0.1", self.port, limit=MAX_HEADERS)
        self.in_flight += 1
        self.peak = max(self.peak, self.in_flight)
        try:
            writer.write(f"GET {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n".encode())
            await writer.drain()
            try:
                header = await reader.readuntil(b"\r\n\r\n")
            except asyncio.LimitOverrunError as error:
                raise BadResponse("oversized response headers") from error
            if len(header) > MAX_HEADERS:
                raise BadResponse("oversized response headers")
            lines = header[:-4].split(b"\r\n")
            first = re.fullmatch(rb"HTTP/1[.]1 ([1-5][0-9]{2})(?: [^\r\n]*)?", lines[0])
            if not first or any(b":" not in line for line in lines[1:]):
                raise BadResponse("malformed response")
            fields = [line.split(b":", 1) for line in lines[1:]]
            lengths = [val.strip() for key, val in fields if key.lower() == b"content-length"]
            if (len(lengths) != 1 or not re.fullmatch(rb"[0-9]{1,3}", lengths[0])
                    or int(lengths[0]) > MAX_BODY
                    or any(key.lower() == b"transfer-encoding" for key, _ in fields)):
                raise BadResponse("fixture requires one bounded Content-Length and no transfer encoding")
            body = await reader.readexactly(int(lengths[0]))
            return int(first.group(1)), body, any(key.lower() == b"retry-after" for key, _ in fields)
        finally:
            self.in_flight -= 1
            writer.close()
            try:
                await writer.wait_closed()
            except OSError:
                pass

    async def _attempt(self, path):
        # A separate shorter timeout is retryable; the outer deadline is not.
        try:
            async with asyncio.timeout(self.policy.attempt):
                return await self._request(path)
        except TimeoutError as error:
            raise AttemptTimeout from error

    async def get(self, path):
        if not isinstance(path, str) or not re.fullmatch(r"/[a-z][a-z0-9/-]{0,63}", path):
            raise ValueError("invalid local fixture path")
        try:
            async with asyncio.timeout(self.policy.total):
                async with self.permits:  # admission and all attempts share the same total budget
                    for attempt in range(1, self.policy.attempts + 1):
                        self.counters["attempt"] += 1
                        try:
                            status, body, retry_after = await self._attempt(path)
                        except (OSError, asyncio.IncompleteReadError, AttemptTimeout):
                            self.counters["retryable_transport"] += 1
                        else:
                            if 200 <= status < 300:
                                self.counters["success"] += 1
                                return body
                            if status not in RETRYABLE or retry_after:
                                raise RejectedStatus(status)
                            self.counters["retryable_status"] += 1
                        if attempt == self.policy.attempts:
                            raise AttemptsExhausted
                        self.counters["backoff"] += 1
                        await asyncio.sleep(min(self.policy.cap, self.policy.delay * 2 ** (attempt - 1)))
        except TimeoutError as error:
            self.counters["deadline"] += 1
            raise DeadlineExceeded from error
        except asyncio.CancelledError:
            self.counters["cancelled"] += 1
            raise
        except (RejectedStatus, BadResponse, AttemptsExhausted) as error:
            self.counters[type(error).__name__] += 1
            raise
