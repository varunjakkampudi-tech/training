"""Pinned MongoDB compound-index and logical-restore proof; synthetic data only."""
import json
import os
import subprocess
import time
import uuid

IMAGE = "mongo@sha256:6f55a078e025aa29fea2826c82f67ff2f774b82efd816c4c30bbfe67904f0bb8"
SOURCE = "train_source"
DEST = "train_restored"
INDEX = "ticket_feed"
URI = "mongodb://127.0.0.1:27017/?directConnection=true"
ARCHIVE = "/tmp/training.archive"
QUERY = '{tenant:"tenant-3",status:"open"}'


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


def docker(*args, ok=True):
    run = subprocess.run(["docker", *args], capture_output=True, text=True,
                         encoding="utf-8", timeout=35)
    if ok and run.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {run.stderr.strip()} {run.stdout.strip()}")
    return run.stdout.strip() if ok else run.returncode


def inspect_stages(node):
    if isinstance(node, dict):
        if "stage" in node:
            yield node
        for value in node.values():
            yield from inspect_stages(value)
    elif isinstance(node, list):
        for value in node:
            yield from inspect_stages(value)


def main():
    verify(not any(os.getenv(key) for key in ("DOCKER_HOST", "DOCKER_CONTEXT")),
           "Unset DOCKER_HOST and DOCKER_CONTEXT; this exercise requires local Docker")
    context = docker("context", "show")
    endpoint = json.loads(docker("context", "inspect", context))[0]["Endpoints"]["docker"]["Host"]
    verify(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker socket")
    verify(docker("info", "--format", "{{.OSType}}") == "linux", "Use a local Linux engine")
    token = uuid.uuid4().hex
    name = f"training-mongo-restore-{token}"
    label = f"training.mongo.exercise={token}"

    def mongo(program, ok=True):
        result = docker("exec", name, "mongosh", URI, "--quiet", "--eval", program, ok=ok)
        return json.loads(result) if ok else result

    def plan(database):
        return mongo(f'print(JSON.stringify(db.getSiblingDB("{database}").tickets'
                     f'.find({QUERY}).sort({{createdAt:-1}}).explain("executionStats")))')

    def evidence(database):
        return mongo(f'''const coll=db.getSiblingDB("{database}").tickets;
          print(JSON.stringify({{
            rows:coll.find().sort({{_id:1}}).toArray(),
            counts:coll.aggregate([{{$group:{{_id:"$status",count:{{$sum:1}}}}}},{{$sort:{{_id:1}}}}]).toArray(),
            newest:coll.find({QUERY}).sort({{createdAt:-1}}).limit(3).toArray().map(row=>row._id),
            indexes:coll.getIndexes().map(index=>({{name:index.name,keys:Object.entries(index.key)}}))
          }}));''')

    try:
        docker("run", "-d", "--name", name, "--label", label, "--pull", "never",
               "--network", "none", "--read-only", "--tmpfs", "/data/db:rw,size=256m,uid=999,gid=999",
               "--tmpfs", "/data/configdb:rw,size=4m,uid=999,gid=999", "--tmpfs", "/tmp:rw,size=16m,mode=1777",
               "--user", "999:999", "--memory", "512m", "--memory-swap", "512m",
               "--cpus", "0.75", "--pids-limit", "128", "--cap-drop", "ALL", "--security-opt",
               "no-new-privileges", "--entrypoint", "mongod", IMAGE,
               "--bind_ip", "127.0.0.1", "--wiredTigerCacheSizeGB", "0.25",
               "--setParameter", "indexBuildMinAvailableDiskSpaceMB=16")
        topology = json.loads(docker("inspect", name))[0]
        verify(topology["HostConfig"]["NetworkMode"] == "none"
               and not topology["HostConfig"]["PortBindings"]
               and not any(mount["Type"] != "tmpfs" for mount in topology["Mounts"]),
               "Expected no network access, host ports or persistent mounts")
        for _ in range(20):
            if mongo('print(db.adminCommand({ping:1}).ok)', ok=False) == 0:
                break
            time.sleep(0.25)
        else:
            raise RuntimeError("MongoDB did not start")
        print("MongoDB server:", mongo('print(JSON.stringify(db.version()))'))
        verify(mongo('print(JSON.stringify(db.adminCommand({listDatabases:1,nameOnly:true})'
                     f'.databases.some(x=>x.name==="{DEST}")))') is False, "Restore target exists")
        inserted = mongo(f'''const docs=Array.from({{length:1200}},(_,n)=>({{
          _id:n,tenant:"tenant-"+n%12,status:["open","pending","closed"][Math.floor(n/12)%3],
          createdAt:1700000000000+n*1000,subject:"Synthetic ticket "+n
        }}));
        print(JSON.stringify(Object.keys(db.getSiblingDB("{SOURCE}").tickets.insertMany(docs).insertedIds).length));''')
        verify(inserted == 1200, "Unexpected seed count")
        before = plan(SOURCE)
        before_stages = {stage["stage"] for stage in inspect_stages(before["queryPlanner"]["winningPlan"])}
        verify({"COLLSCAN", "SORT"} <= before_stages, f"Expected scan plus sort, got {before_stages}")
        created = mongo(f'print(JSON.stringify(db.getSiblingDB("{SOURCE}").tickets'
                        f'.createIndex({{tenant:1,status:1,createdAt:-1}},{{name:"{INDEX}"}})))')
        verify(created == INDEX, "Compound index was not created")

        def verify_indexed(explain):
            stages = list(inspect_stages(explain["queryPlanner"]["winningPlan"]))
            verify(any(stage["stage"] == "IXSCAN" and stage.get("indexName") == INDEX for stage in stages)
                   and not {"COLLSCAN", "SORT"}.intersection(stage["stage"] for stage in stages),
                   "Winning plan did not use the compound index for filter and order")
            stats = explain["executionStats"]
            verify(stats["nReturned"] == 34 and stats["totalDocsExamined"] == 34,
                   "Matched index scan should fetch exactly the matching documents")
            return stats

        indexed = verify_indexed(plan(SOURCE))
        expected = evidence(SOURCE)
        verify(before["executionStats"]["totalDocsExamined"] == 1200,
               "Expected full collection scan before index")
        verify(expected["counts"] == [{"_id":"closed","count":396}, {"_id":"open","count":408},
                                      {"_id":"pending","count":396}],
               "Unexpected grouped results")
        verify(expected["newest"] == [1191, 1155, 1119], "Ticket ordering incorrect")
        verify({"name":INDEX,"keys":[["tenant",1],["status",1],["createdAt",-1]]} in expected["indexes"],
               "Expected exact compound index key order")
        docker("exec", name, "mongodump", "--uri", URI, "--db", SOURCE, "--archive=" + ARCHIVE)
        docker("exec", name, "mongorestore", "--uri", URI, "--archive=" + ARCHIVE,
               "--nsFrom", SOURCE + ".*", "--nsTo", DEST + ".*", "--stopOnError")
        verify(evidence(DEST) == expected, "Restored rows, totals, query order or index metadata differ")
        verify(evidence(SOURCE) == expected, "Source was changed by restore")
        verify_indexed(plan(DEST))
        print(f"PASS: 1,200 -> {indexed['totalDocsExamined']} documents examined, 34 returned; "
              "all 1,200 restored documents, totals, key definitions, and indexed query agree")
    finally:
        owned = docker("ps", "-aq", "--filter", f"label={label}").splitlines()
        if owned:
            verify(len(owned) == 1, "Refusing cleanup: ambiguous ownership")
            docker("rm", "-f", "-v", owned[0])
        verify(not docker("ps", "-aq", "--filter", f"label={label}"),
               "Fixture container remains")
        print("Cleanup verified: no fixture container, persistent mounts or host ports")


if __name__ == "__main__":
    main()
