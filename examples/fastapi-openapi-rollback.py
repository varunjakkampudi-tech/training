"""FastAPI OpenAPI contract and real PostgreSQL rollback, on synthetic data only."""
import asyncio
from contextlib import closing
from functools import partial
from importlib.metadata import version
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import time

from fastapi import FastAPI, HTTPException
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel, Field
import psycopg2
from psycopg2.errors import UniqueViolation

IMAGE = "postgres@sha256:ef257d85f76e48da1c64832459b59fcaba1a4dac97bf5d7450c77753542eee94"
PINNED = {"fastapi":"0.139.2", "pydantic":"2.13.4", "httpx":"0.28.1", "psycopg2":"2.9.12"}
REF = r"^[a-z][a-z0-9-]{2,23}$"


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


class BookingRequest(BaseModel):
    reference: str = Field(pattern=REF)
    receipt: str = Field(pattern=REF)


class BookingResponse(BaseModel):
    reference: str
    receipt: str


class ConflictDetail(BaseModel):
    code: str


class ConflictResponse(BaseModel):
    detail: ConflictDetail


def build_app(connect, borrow=None):
    if borrow is None:
        borrow = lambda: closing(connect())
    app = FastAPI(title="Synthetic packing-slot reservations")

    @app.post("/reservations", status_code=201, response_model=BookingResponse,
              responses={409: {"model":ConflictResponse}})
    def book(item: BookingRequest) -> BookingResponse:
        try:
            # The connection context commits only after both inserts; any exception rolls back.
            with borrow() as conn, conn, conn.cursor() as cur:
                cur.execute("INSERT INTO booking(reference) VALUES (%s)", (item.reference,))
                cur.execute("INSERT INTO audit(receipt, booking_ref) VALUES (%s, %s)",
                            (item.receipt, item.reference))
        except UniqueViolation as err:
            detail = {"booking_pkey":"reference_used", "audit_pkey":"receipt_used"}.get(
                err.diag.constraint_name)
            if not detail:
                raise
            raise HTTPException(status_code=409, detail={"code":detail}) from err
        return BookingResponse(reference=item.reference, receipt=item.receipt)

    return app


def docker(*args, env=None, endpoint=None):
    host = ("--host", endpoint) if endpoint is not None else ()
    run = subprocess.run(["docker", *host, *args], capture_output=True, text=True, encoding="utf-8",
                         errors="replace", timeout=30, env=env)
    if run.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {run.stderr.strip()}")
    return run.stdout.strip()


async def exercise(connect, _parameters):
    with closing(connect()) as conn, conn, conn.cursor() as cur:
        cur.execute("""CREATE TABLE booking(reference text PRIMARY KEY);
          CREATE TABLE audit(receipt text PRIMARY KEY, booking_ref text NOT NULL REFERENCES booking);""")
        cur.execute("SHOW server_version_num")
        verify(cur.fetchone() == ("170006",), "Unexpected PostgreSQL runtime")

    def rows():
        with closing(connect()) as conn, conn, conn.cursor() as cur:
            cur.execute("SELECT reference FROM booking ORDER BY reference")
            booked = cur.fetchall()
            cur.execute("SELECT receipt, booking_ref FROM audit ORDER BY receipt")
            return booked, cur.fetchall()

    transport = ASGITransport(app=build_app(connect))
    async with AsyncClient(transport=transport, base_url='http://fixture.invalid') as client:
        contract = await client.get("/openapi.json")
        verify(contract.status_code == 200, "Could not fetch OpenAPI")
        api = contract.json()
        verify(api["openapi"].startswith("3.1."), "Unexpected OpenAPI spec")
        operation = api["paths"]["/reservations"]["post"]
        verify(operation["requestBody"]["required"]
               and operation["requestBody"]["content"]["application/json"]["schema"]["$ref"]
               == "#/components/schemas/BookingRequest", "Request schema ref missing")
        request = api["components"]["schemas"]["BookingRequest"]
        verify(set(request["required"]) == {"reference", "receipt"}
               and all(field["pattern"] == REF for field in request["properties"].values()),
               "OpenAPI validation contract drifted")
        for status, component in (("201","BookingResponse"),("409","ConflictResponse"),("422","HTTPValidationError")):
            ref = operation["responses"][status]["content"]["application/json"]["schema"]["$ref"]
            verify(ref == f"#/components/schemas/{component}", f"Schema mismatch for HTTP {status}")
        initial = await client.post("/reservations", json={"reference":"slot-one","receipt":"receipt-one"})
        verify((initial.status_code, initial.json()) == (201, {"reference":"slot-one","receipt":"receipt-one"}),
               "Initial reservation failed")
        duplicate = await client.post("/reservations", json={"reference":"slot-two","receipt":"receipt-one"})
        verify((duplicate.status_code,duplicate.json()) == (409,{"detail":{"code":"receipt_used"}}),
               "Expected the audit write to conflict, not the first write")
        malformed = await client.post("/reservations", json={"reference":"!invalid","receipt":"receipt-two"})
        verify(malformed.status_code == 422 and malformed.json()["detail"][0]["loc"] == ["body","reference"],
               "Invalid request was not rejected at the declared field")
        verify(rows() == ([("slot-one",)],[("receipt-one","slot-one")]),
               "Failed audit did not roll back slot-two, or validation wrote data")
        retry = await client.post("/reservations", json={"reference":"slot-two","receipt":"receipt-two"})
        verify(retry.status_code == 201 and rows() == ([("slot-one",),("slot-two",)],
               [("receipt-one","slot-one"),("receipt-two","slot-two")]), "Clean retry did not commit both writes")
    print("PASS: OpenAPI 3.1 schemas, 201/409/422, second-write rollback, and successful retry on PostgreSQL 17.6")


def main(exercise_fn=exercise):
    verify({name:version(name) for name in PINNED} == PINNED, "Use the pinned lab dependencies")
    verify(not any(os.environ.get(key) for key in ("DOCKER_HOST","DOCKER_CONTEXT")),
           "Unset remote Docker endpoint selection")
    endpoint = docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}")
    user_socket = "unix://" + str(Path.home() / ".docker" / "run" / "docker.sock")
    local_pipe = re.fullmatch(r"npipe:////\./pipe/[A-Za-z0-9_-]{1,128}", endpoint)
    verify(endpoint in {"unix:///var/run/docker.sock", user_socket} or local_pipe,
           "Supported local Docker socket required")
    owned_docker = partial(docker, endpoint=endpoint)
    verify(owned_docker("info","--format","{{.OSType}}") == "linux", "Linux Docker engine required")
    token = secrets.token_hex(16)
    name = "training-fastapi-postgres-" + token
    label = "training.fastapi.exercise=" + token
    password = secrets.token_urlsafe(24)
    try:
        owned_docker("run","-d","--name",name,"--label",label,"--pull","never","--read-only",
               "--publish","127.0.0.1::5432",
               "--tmpfs","/var/lib/postgresql/data:rw,size=96m,uid=70,gid=70",
               "--tmpfs","/var/run/postgresql:rw,size=4m,uid=70,gid=70",
               "--tmpfs","/tmp:rw,size=4m,mode=1777","--user","70:70",
               "--cap-drop","ALL","--security-opt","no-new-privileges",
               "--memory","192m","--memory-swap","192m","--pids-limit","64","--cpus","0.5",
               "-e","POSTGRES_PASSWORD", "-e","POSTGRES_USER=booking_lab",
               IMAGE,"-c","listen_addresses=*","-c","shared_buffers=24MB","-c","max_connections=12",
               env={**os.environ,"POSTGRES_PASSWORD":password})
        state = json.loads(owned_docker("inspect",name))[0]
        ports = state["NetworkSettings"]["Ports"]
        verify(set(ports) == {"5432/tcp"} and len(ports["5432/tcp"]) == 1
               and ports["5432/tcp"][0]["HostIp"] == "127.0.0.1"
               and not any(mount["Type"] != "tmpfs" for mount in state["Mounts"]),
               "Unexpected host binding or persistent mount")
        port = int(ports["5432/tcp"][0]["HostPort"])

        parameters = dict(host="127.0.0.1", port=port, user="booking_lab", dbname="postgres",
                          password=password, connect_timeout=2, sslmode="disable",
                          options="-c statement_timeout=3000")

        def connect():
            return psycopg2.connect(**parameters)

        for _ in range(22):
            try:
                with closing(connect()):
                    break
            except psycopg2.OperationalError:
                time.sleep(0.4)
        else:
            raise RuntimeError("Disposable PostgreSQL did not accept loopback connections")
        asyncio.run(exercise_fn(connect, parameters))
    finally:
        owned = owned_docker("ps","-aq","--filter",f"label={label}").splitlines()
        if owned:
            verify(len(owned) == 1, "Refusing to remove ambiguous fixture resources")
            owned_docker("rm","-f","-v",owned[0])
        verify(not owned_docker("ps","-aq","--filter",f"label={label}"), "Lab container still exists")
        print("Cleanup verified: fixture container and its loopback port mapping removed; no persistent mounts")


if __name__ == "__main__":
    main()
