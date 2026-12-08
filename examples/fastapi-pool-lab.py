"""Bounded FastAPI checkout and clean transaction reuse on real synthetic PostgreSQL."""
import asyncio
from contextlib import contextmanager
import importlib.util
from pathlib import Path
from threading import BoundedSemaphore, Event

from fastapi import Request
from fastapi.responses import JSONResponse
from httpx import ASGITransport, AsyncClient
from psycopg2.extensions import TRANSACTION_STATUS_IDLE
from psycopg2.pool import ThreadedConnectionPool

spec = importlib.util.spec_from_file_location(
    "fastapi_contract_fixture", Path(__file__).with_name("fastapi-openapi-rollback.py"),
)
contract = importlib.util.module_from_spec(spec)
spec.loader.exec_module(contract)


class PoolSaturated(Exception):
    pass


class OneSlotPool:
    """Teaching wrapper for one preconnected slot, not a general deployment pool."""

    def __init__(self, parameters, wait=.15):
        self.pool = ThreadedConnectionPool(1, 1, **parameters)
        self.gate = BoundedSemaphore(1)
        self.wait = wait

    @contextmanager
    def borrow(self):
        if not self.gate.acquire(timeout=self.wait):
            raise PoolSaturated()
        try:
            conn = self.pool.getconn()
            try:
                yield conn
            finally:
                self.pool.putconn(conn)
        finally:
            self.gate.release()

    def close(self):
        self.pool.closeall()


async def exercise(connect, parameters):
    pool = OneSlotPool(parameters)
    try:
        with pool.borrow() as conn, conn, conn.cursor() as cursor:
            cursor.execute("""CREATE TABLE booking(reference text PRIMARY KEY);
                CREATE TABLE audit(receipt text PRIMARY KEY, booking_ref text NOT NULL REFERENCES booking);""")
            cursor.execute("SELECT pg_backend_pid()")
            pid = cursor.fetchone()[0]
        taken, release = Event(), Event()

        @contextmanager
        def hold_first_checkout():
            with pool.borrow() as conn:
                if not taken.is_set():
                    taken.set()
                    if not release.wait(2.5):
                        raise RuntimeError("First request hold was not released")
                yield conn

        app = contract.build_app(connect, borrow=hold_first_checkout)

        @app.exception_handler(PoolSaturated)
        async def saturated(_request: Request, _error: PoolSaturated):
            return JSONResponse({"detail": {"code": "pool_saturated"}}, status_code=503)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://fixture.invalid") as client:
            async def post(reference, receipt):
                return await asyncio.wait_for(client.post(
                    "/reservations", json={"reference": reference, "receipt": receipt},
                ), timeout=3)

            first = asyncio.create_task(post("slot-one", "receipt-one"))
            try:
                contract.verify(await asyncio.to_thread(taken.wait, 2), "First request never borrowed a slot")
                unavailable = await post("waiting-slot", "waiting-receipt")
                contract.verify((unavailable.status_code, unavailable.json()) ==
                                (503, {"detail": {"code": "pool_saturated"}}),
                                "Expected bounded checkout to fail without running a query")
                contract.verify(not first.done(), "The saturated response did not occur during contention")
            finally:
                release.set()
                first_response = await first
            contract.verify(first_response.status_code == 201, "The first request could not finish")
            duplicate = await post("slot-two", "receipt-one")
            contract.verify((duplicate.status_code, duplicate.json()) ==
                            (409, {"detail": {"code": "receipt_used"}}),
                            "Expected an audit conflict after the first insert")
            with pool.borrow() as conn:
                contract.verify(conn.get_transaction_status() == TRANSACTION_STATUS_IDLE,
                                "Returned connection is not transaction-idle")
                with conn, conn.cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid(), array_agg(reference ORDER BY reference) FROM booking")
                    contract.verify(cursor.fetchone() == (pid, ["slot-one"]),
                                    "Pool reused the wrong backend or wrote a partial reservation")
            contract.verify((await post("slot-two", "receipt-two")).status_code == 201,
                            "Rollback did not leave the pool reusable")
            with pool.borrow() as conn, conn, conn.cursor() as cursor:
                cursor.execute("SELECT count(*) FROM audit")
                contract.verify(cursor.fetchone() == (2,), "Wrong exact effects after retry")
        print("PASS: one real PostgreSQL backend, bounded 503, transaction-idle reuse, rollback and successful retry.")
    finally:
        pool.close()


if __name__ == "__main__":
    contract.main(exercise)
