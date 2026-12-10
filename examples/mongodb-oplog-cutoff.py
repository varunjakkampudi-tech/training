"""Disposable MongoDB oplog boundary lab; uses only synthetic data."""
import json
import os
import subprocess
import time
import uuid

IMAGE = "mongo@sha256:6f55a078e025aa29fea2826c82f67ff2f774b82efd816c4c30bbfe67904f0bb8"
SOURCE = "mongodb://127.0.0.1:27017/?directConnection=true"
TARGET = "mongodb://127.0.0.1:27018/?directConnection=true"
BASE = "/tmp/base"
OPLOG = "/tmp/oplog/local/oplog.rs.bson"


def check(condition, detail):
    if not condition:
        raise RuntimeError(detail)


def docker(*args, required=True, endpoint=None):
    command = ["docker", "--host", endpoint] if endpoint else ["docker"]
    result = subprocess.run(
        [*command, *args], capture_output=True, encoding="utf-8", timeout=60
    )
    if required and result.returncode:
        raise RuntimeError(f"Docker {args[0]}: {result.stderr.strip()} {result.stdout.strip()}")
    return result.stdout.strip() if required else result.returncode


def main():
    check(not any(os.environ.get(k) for k in ("DOCKER_HOST", "DOCKER_CONTEXT")),
          "Use a local Docker context with no environment override.")
    context = docker("context", "show")
    endpoint = json.loads(docker("context", "inspect", context))[0]["Endpoints"]["docker"]["Host"]
    check(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker engine.")
    def local(*args, required=True):
        return docker(*args, required=required, endpoint=endpoint)

    check(local("info", "--format", "{{.OSType}}") == "linux", "Use a Docker Linux engine.")
    name = f"training-mongo-oplog-{uuid.uuid4().hex}"

    def inside(*args):
        return local("exec", name, *args)

    def shell(uri, code):
        return inside("mongosh", uri, "--quiet", "--eval", code)

    def wait_for(uri, predicate):
        for _ in range(24):
            if local("exec", name, "mongosh", uri, "--quiet", "--eval",
                      f"quit(({predicate}) ? 0 : 1)", required=False) == 0:
                return
            time.sleep(0.5)
        raise RuntimeError(f"Disposable MongoDB did not reach {predicate}")

    def state(uri):
        return json.loads(shell(uri, """print(JSON.stringify(
            db.getSiblingDB('training').orders.find().sort({_id:1}).toArray()))"""))

    try:
        local("run", "-d", "--name", name, "--pull", "never", "--network", "none",
               "--read-only", "--tmpfs", "/data/db:rw,size=384m,uid=999,gid=999",
               "--tmpfs", "/data/configdb:rw,size=4m,uid=999,gid=999",
               "--tmpfs", "/tmp:rw,size=320m,mode=1777",
               "--user", "999:999", "--memory", "1g", "--memory-swap", "1g",
               "--cpus", "1", "--pids-limit", "256", "--cap-drop", "ALL", "--security-opt",
               "no-new-privileges", "--entrypoint", "mongod", IMAGE,
               "--bind_ip", "127.0.0.1", "--replSet", "training", "--oplogSize", "32",
               "--wiredTigerCacheSizeGB", "0.25", "--setParameter",
               "indexBuildMinAvailableDiskSpaceMB=16")
        wait_for(SOURCE, "db.adminCommand({ping:1}).ok === 1")
        shell(SOURCE, """const result=rs.initiate({_id:'training',
            members:[{_id:0,host:'127.0.0.1:27017'}]}); if (!result.ok) quit(1)""")
        wait_for(SOURCE, "db.hello().isWritablePrimary")
        shell(SOURCE, """db.getSiblingDB('training').orders.insertOne({_id:'keep',version:1})""")
        inside("mongodump", "--uri", SOURCE, "--oplog", "--out", BASE)
        # Preserve the full dump; the only client writes after it are controlled below.
        stamps = json.loads(shell(SOURCE, """const orders=db.getSiblingDB('training').orders;
            const logs=db.getSiblingDB('local').getCollection('oplog.rs');
            const latest=()=>logs.find({ns:'training.orders'}).sort({$natural:-1}).limit(1).next().ts;
            const mark=ts=>[ts.getHighBitsUnsigned(),ts.getLowBitsUnsigned()];
            const start=mark(logs.find().sort({$natural:-1}).limit(1).next().ts);
            if (orders.updateOne({_id:'keep'},{$set:{version:2}}).modifiedCount!==1) quit(1);
            orders.insertOne({_id:'accepted',version:1});
            if (orders.deleteOne({_id:'keep'}).deletedCount!==1) quit(1);
            const stop=mark(latest());
            orders.insertOne({_id:'later',version:1});
            const end=mark(latest());
            print(JSON.stringify([start,stop,end]));"""))
        start, stop, end = stamps
        check(start < stop < end, f"Nonmonotonic fixture timestamps: {stamps}")
        def ts(pair):
            return {"$timestamp": {"t": pair[0], "i": pair[1]}}

        query = json.dumps({"ts": {"$gt": ts(start), "$lte": ts(end)}}, separators=(",", ":"))
        inside("mongodump", "--uri", SOURCE, "--db", "local", "--collection", "oplog.rs",
               "--query", query, "--out", "/tmp/oplog")
        # BSON files are sequences of documents. Append the real suffix to the full dump oplog.
        inside("sh", "-c", f"cat {OPLOG} >> {BASE}/oplog.bson")
        inside("mkdir", "/tmp/target")
        inside("mongod", "--bind_ip", "127.0.0.1", "--port", "27018",
               "--dbpath", "/tmp/target", "--logpath", "/tmp/target.log", "--fork",
               "--wiredTigerCacheSizeGB", "0.25", "--setParameter",
               "indexBuildMinAvailableDiskSpaceMB=16")
        wait_for(TARGET, "db.adminCommand({ping:1}).ok === 1")
        limit = f"{stop[0]}:{stop[1]}"
        replay = ("mongorestore", "--uri", TARGET, "--oplogReplay")
        inside(*replay, "--oplogLimit", limit, BASE)
        check(state(TARGET) == [{"_id": "accepted", "version": 1},
                                {"_id": "keep", "version": 2}],
              "Bounded replay must apply the prior insert and update but skip the cutoff delete.")
        shell(TARGET, "if (!db.getSiblingDB('training').dropDatabase().ok) quit(1)")
        inside(*replay, BASE)
        expected_tip = [{"_id": "accepted", "version": 1}, {"_id": "later", "version": 1}]
        check(state(SOURCE) == state(TARGET) == expected_tip,
              "Unbounded control must replay the delete and later insert, matching the source tip.")
        print(f"PASS: exclusive cutoff {limit}; bounded target kept version 2; unbounded matched source.")
    finally:
        if local("container", "inspect", name, required=False) == 0:
            local("rm", "-f", name)


if __name__ == "__main__":
    main()

