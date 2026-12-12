"""Exercise MongoDB partial-index eligibility on a private disposable local server."""
import argparse
import json
from pathlib import Path
import socket
import subprocess
import tempfile
import time

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.errors import ConnectionFailure


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def index_names(plan):
    if isinstance(plan, dict):
        yield from (value for key, value in plan.items() if key == "indexName")
        for value in plan.values():
            yield from index_names(value)
    if isinstance(plan, list):
        for item in plan:
            yield from index_names(item)


def evidence(collection, predicate):
    command = {"find": collection.name, "filter": predicate, "sort": {"updatedAt": -1}}
    result = collection.database.command("explain", command, verbosity="executionStats")
    stats = result["executionStats"]
    return {
        "indexes": sorted(set(index_names(result["queryPlanner"]["winningPlan"]))),
        "returned": stats["nReturned"],
        "examined": stats["totalDocsExamined"],
        "keys": stats["totalKeysExamined"],
    }


def exercise(client):
    tickets = client["partial_index_lab"]["tickets"]
    tickets.insert_many([
        {"tenantId": f"tenant-{i % 20}", "status": "open" if i % 7 == 0 else "closed",
         "updatedAt": i, "fixture": "synthetic"} for i in range(1000)
    ])
    tenant = {"tenantId": "tenant-0"}
    active = {**tenant, "status": "open"}
    base = evidence(tickets, active)

    def open_order():
        return [row["updatedAt"] for row in tickets.find(active).sort("updatedAt", DESCENDING)]

    baseline_order = open_order()
    name = tickets.create_index(
        [("tenantId", ASCENDING), ("updatedAt", DESCENDING)],
        name="tenant_open_recent", partialFilterExpression={"status": "open"},
    )
    indexed = evidence(tickets, active)
    broad = evidence(tickets, tenant)
    require(open_order() == baseline_order == list(range(980, -1, -140)),
            "Open query returned wrong rows or unstable order")
    require(indexed["indexes"] == [name] and indexed["returned"] == base["returned"] == 8,
            f"Open query should use partial index without losing rows: {indexed}")
    require(0 < indexed["examined"] < base["examined"] and indexed["keys"] > 0,
            f"Expected fewer document evaluations: baseline={base}, indexed={indexed}")
    require(name not in broad["indexes"] and broad["returned"] == 50,
            f"Broader query should retain all states: {broad}")
    print(json.dumps({"before": base, "open_only": indexed, "any_status": broad}, sort_keys=True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mongod", type=Path, required=True, help="Absolute path to local mongod")
    binary = parser.parse_args().mongod
    if not (binary.is_absolute() and binary.is_file()):
        parser.error("--mongod must be an absolute path to a mongod executable")
    with tempfile.TemporaryDirectory(prefix="training-mongo-partial-") as directory:
        path = Path(directory)
        # Select a loopback port. If another process claims it first, PID matching below
        # prevents writes to that process; mongod must start as our own direct child.
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        with (path / "server.log").open("wb") as log:
            server = subprocess.Popen(
                [str(binary), "--bind_ip", "127.0.0.1", "--port", str(port), "--nounixsocket",
                 "--dbpath", directory, "--wiredTigerCacheSizeGB", "0.25"],
                stdout=log, stderr=subprocess.STDOUT,
            )
            try:
                with MongoClient(f"mongodb://127.0.0.1:{port}/", directConnection=True,
                                 serverSelectionTimeoutMS=500) as client:
                    deadline = time.monotonic() + 15
                    while time.monotonic() < deadline and server.poll() is None:
                        try:
                            status = client.admin.command("serverStatus")
                        except ConnectionFailure:
                            time.sleep(0.1)
                        else:
                            require(status["pid"] == server.pid and server.poll() is None,
                                    "Refusing to use a server not owned by this fixture")
                            print(f"MongoDB {status['version']}")
                            exercise(client)
                            return
                    raise RuntimeError((path / "server.log").read_text(errors="replace")[-3000:])
            finally:
                if server.poll() is None:
                    server.terminate()
                    try:
                        server.wait(timeout=8)
                    except subprocess.TimeoutExpired:
                        server.kill()
                        server.wait(timeout=3)


if __name__ == "__main__":
    main()
