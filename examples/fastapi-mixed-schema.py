"""Mixed FastAPI versions against one disposable PostgreSQL 17 cluster."""
import asyncio
from contextlib import closing, contextmanager
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import sys

from fastapi import FastAPI, HTTPException
import httpx
from pydantic import BaseModel, Field
import psycopg2
from psycopg2 import errors, sql


@contextmanager
def isolated_database():
    """Start a random-port loopback cluster; no database URL is accepted."""
    configured = os.environ.get("TRAINING_PG_BIN", "")
    binaries = Path(configured)
    if not binaries.is_absolute() or not hasattr(os, "getuid") or os.getuid() == 0:
        raise RuntimeError("Run as non-root on Linux with absolute TRAINING_PG_BIN")
    if not sys.platform.startswith("linux"):
        raise RuntimeError("This fixture requires native PostgreSQL 17 on Linux")
    root = Path(tempfile.mkdtemp(prefix="training-pg-versions-"))
    data = root / "cluster"
    pidfile = data / "postmaster.pid"
    try:
        pwfile = root / "password"
        password = secrets.token_hex(24)
        with open(pwfile, "x", opener=lambda path, flags: os.open(path, flags, 0o600)) as stream:
            stream.write(password + "\n")

        def run(binary, *args, timeout=20):
            return subprocess.run(
                [str(binaries / binary), *map(str, args)],
                check=True, capture_output=True, text=True, timeout=timeout,
            )

        run("initdb", "-D", data, "--locale=C", "--encoding=UTF8", "--username=training",
            "--auth-local=reject", "--auth-host=scram-sha-256", "--pwfile", pwfile)
        pwfile.unlink()
        with socket.socket() as reservation:
            reservation.bind(("127.0.0.1", 0))
            port = reservation.getsockname()[1]
        options = f"-h 127.0.0.1 -p {port} -c unix_socket_directories=''"
        try:
            run("pg_ctl", "-D", data, "-l", root / "postgres.log", "-w", "-t", 8,
                "-o", options, "start")

            def connect():
                return psycopg2.connect(
                    host="127.0.0.1", port=port, user="training", password=password,
                    dbname="postgres", connect_timeout=3,
                    options="-c statement_timeout=2000 -c lock_timeout=1000",
                )

            (db_data, listeners, version), = execute(
                connect, "SELECT current_setting('data_directory'), "
                "current_setting('listen_addresses'), current_setting('server_version_num')"
            )
            if Path(db_data) != data or listeners != "127.0.0.1" or int(version) // 10_000 != 17:
                raise RuntimeError("Expected the disposable PostgreSQL 17 cluster")
            yield connect, version
        finally:
            if pidfile.exists():
                run("pg_ctl", "-D", data, "-m", "fast", "-w", "-t", 8, "stop")
    finally:
        # Leave data intact if PostgreSQL cannot stop; never remove a live cluster.
        if not pidfile.exists():
            shutil.rmtree(root)


def execute(connect, statement, parameters=()):
    with closing(connect()) as connection, connection, connection.cursor() as cursor:
        cursor.execute(statement, parameters)
        return cursor.fetchall() if cursor.description is not None else []


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=80)


def build_app(connect, version):
    read = {
        "legacy": sql.Identifier("label"),
        "bridge": sql.SQL("COALESCE(display_name, label)"),
        "final": sql.Identifier("display_name"),
    }[version]
    write = sql.Identifier("display_name" if version == "final" else "label")
    api = FastAPI(title=f"Training shelf ({version})")

    def query(statement, parameters):
        try:
            rows = execute(connect, statement, parameters)
        except errors.UndefinedColumn:
            raise HTTPException(503, "Incompatible schema version") from None
        if not rows:
            raise HTTPException(404, "Shelf missing")
        return {"name": rows[0][0]}

    @api.get("/shelves/{shelf_id}", response_model=Name)
    def get_shelf(shelf_id: int):
        return query(sql.SQL("SELECT {} FROM shelf WHERE id = %s").format(read), (shelf_id,))

    @api.put("/shelves/{shelf_id}", response_model=Name)
    def save_shelf(shelf_id: int, body: Name):
        return query(sql.SQL(
            "INSERT INTO shelf (id, {column}) VALUES (%s, %s) "
            "ON CONFLICT (id) DO UPDATE SET {column}=EXCLUDED.{column} RETURNING {read}"
        ).format(column=write, read=read), (shelf_id, body.name))

    return api


EXPAND = """
ALTER TABLE shelf ADD COLUMN display_name text;
CREATE FUNCTION mirror_legacy() RETURNS trigger LANGUAGE plpgsql AS $mirror$
BEGIN
  NEW.display_name := NEW.label;
  RETURN NEW;
END;
$mirror$;
CREATE TRIGGER shelf_mirror BEFORE INSERT OR UPDATE OF label ON shelf
FOR EACH ROW EXECUTE FUNCTION mirror_legacy();
"""
REMOVE_MIRROR = "DROP TRIGGER shelf_mirror ON shelf; DROP FUNCTION mirror_legacy();"
BACKFILL = "UPDATE shelf SET display_name = label WHERE display_name IS NULL RETURNING id"
DRIFT = "SELECT count(*) FROM shelf WHERE display_name IS DISTINCT FROM label"


class DeploymentBlocked(RuntimeError):
    pass


def contract(connect, active_versions, *, writes_paused, inject_failure=False):
    # Fixture-supplied inventory is an explicit input, not live node discovery.
    if active_versions != {"final"}:
        raise DeploymentBlocked("Legacy-column readers or writers are still admitted")
    if not writes_paused:
        raise DeploymentBlocked("Hold writes until the contract transaction commits")
    with closing(connect()) as connection, connection, connection.cursor() as cursor:
        # Keep the small fixture's data check and schema commit in one transaction.
        cursor.execute("LOCK TABLE shelf IN ACCESS EXCLUSIVE MODE")
        cursor.execute(DRIFT)
        if cursor.fetchone()[0] != 0:
            raise DeploymentBlocked("Missing or mismatched backfill")
        cursor.execute(REMOVE_MIRROR)
        cursor.execute("ALTER TABLE shelf ALTER COLUMN display_name SET NOT NULL, DROP COLUMN label")
        if inject_failure:
            cursor.execute("SELECT 1 / 0")  # Deliberately roll back fixture DDL.


def expect_blocked(connect, versions, contains, *, writes_paused=True):
    try:
        contract(connect, versions, writes_paused=writes_paused)
    except DeploymentBlocked as error:
        assert contains in str(error)
    else:
        raise AssertionError("The fixture allowed an unsafe contract")


async def check(client, method, shelf_id, status, name=None):
    options = {"json": {"name": name}} if method == "PUT" else {}
    reply = await client.request(method, f"/shelves/{shelf_id}", **options)
    assert reply.status_code == status, (method, shelf_id, reply.status_code, reply.text)
    return reply.json()


async def scenario(connect):
    execute(connect, "CREATE TABLE shelf(id integer PRIMARY KEY, label text NOT NULL); "
                    "INSERT INTO shelf VALUES (1, 'Old stock'), (2, 'New stock')")
    def client(version):
        return httpx.AsyncClient(
            transport=httpx.ASGITransport(app=build_app(connect, version)),
            base_url="http://training.invalid",
        )

    async with (client("legacy") as legacy, client("bridge") as bridge,
                client("final") as final):
        assert await check(legacy, "GET", 1, 200) == {"name": "Old stock"}
        await check(bridge, "GET", 1, 503)
        execute(connect, EXPAND)
        expect_blocked(connect, {"final"}, "backfill")
        assert await check(bridge, "GET", 2, 200) == {"name": "New stock"}  # Fallback pre-fill.
        assert await check(legacy, "PUT", 1, 200, "Aisle A") == {"name": "Aisle A"}
        assert execute(connect, BACKFILL) == [(2,)]
        assert not execute(connect, BACKFILL)  # Re-running adds no work.
        assert await check(final, "GET", 2, 200) == {"name": "New stock"}
        assert await check(bridge, "PUT", 3, 200, "Aisle C") == {"name": "Aisle C"}
        assert await check(legacy, "GET", 3, 200) == {"name": "Aisle C"}
        assert await check(legacy, "PUT", 2, 200, "Aisle B") == {"name": "Aisle B"}
        assert await check(bridge, "GET", 2, 200) == {"name": "Aisle B"}
        expect_blocked(connect, {"legacy", "bridge", "final"}, "still admitted")
        expect_blocked(connect, {"bridge", "final"}, "still admitted")
        expect_blocked(connect, {"final"}, "Hold writes", writes_paused=False)

        # Before contracting, rolling back the additive schema preserves the canonical writes.
        execute(connect, REMOVE_MIRROR + " ALTER TABLE shelf DROP COLUMN display_name")
        assert await check(legacy, "GET", 3, 200) == {"name": "Aisle C"}
        await check(bridge, "GET", 3, 503)
        execute(connect, EXPAND)
        assert sorted(execute(connect, BACKFILL)) == [(1,), (2,), (3,)]

        try:
            contract(connect, {"final"}, writes_paused=True, inject_failure=True)
        except errors.DivisionByZero:
            pass
        else:
            raise AssertionError("Expected the forced contract transaction failure")

        assert await check(legacy, "PUT", 3, 200, "Aisle C edited") == {"name": "Aisle C edited"}
        assert await check(bridge, "GET", 3, 200) == {"name": "Aisle C edited"}
        contract(connect, {"final"}, writes_paused=True)  # Safe replay after failed transaction.
        await check(legacy, "GET", 1, 503)  # Negative control: do not roll back to legacy now.
        await check(bridge, "GET", 1, 503)
        assert await check(final, "PUT", 4, 200, "Aisle D") == {"name": "Aisle D"}
        assert execute(connect, "SELECT id, display_name FROM shelf ORDER BY id") == [
            (1, "Aisle A"), (2, "Aisle B"), (3, "Aisle C edited"), (4, "Aisle D")
        ]


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run this regression with Python assertions enabled")
    with isolated_database() as (connect, version):
        asyncio.run(scenario(connect))
    print(f"PASS PostgreSQL {version}: mixed reads and writes, three deployment gates, "
          "expand reversal, failed DDL rollback, contract replay and final data.")
