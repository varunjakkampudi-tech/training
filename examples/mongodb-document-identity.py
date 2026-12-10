"""Verify synthetic MongoDB shape and identity in one isolated container."""
import json
import os
import subprocess
import time
import uuid

IMAGE = "mongo@sha256:6f55a078e025aa29fea2826c82f67ff2f774b82efd816c4c30bbfe67904f0bb8"
URI = "mongodb://127.0.0.1:27017/?directConnection=true"


def verify(condition, message):
    if not condition:
        raise RuntimeError(message)


def docker(*args, ok=True):
    run = subprocess.run(["docker", *args], capture_output=True, text=True,
                         encoding="utf-8", timeout=35)
    if ok and run.returncode:
        raise RuntimeError(f"Docker {args[0]} failed: {run.stderr.strip()} {run.stdout.strip()}")
    return run.stdout.strip() if ok else run.returncode


def main():
    verify(not any(os.getenv(key) for key in ("DOCKER_HOST", "DOCKER_CONTEXT")),
           "Unset DOCKER_HOST and DOCKER_CONTEXT; this exercise requires local Docker")
    context = docker("context", "show")
    endpoint = json.loads(docker("context", "inspect", context))[0]["Endpoints"]["docker"]["Host"]
    verify(endpoint.startswith(("unix:///", "npipe:////./pipe/")), "Use a local Docker socket")
    verify(docker("info", "--format", "{{.OSType}}") == "linux", "Use a local Linux engine")
    token = uuid.uuid4().hex
    name = f"training-mongo-identity-{token}"
    label = f"training.mongo.exercise={token}"

    def mongo(program, ok=True):
        result = docker("exec", name, "mongosh", URI, "--quiet", "--eval", program, ok=ok)
        return json.loads(result) if ok else result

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
        program = r'''
const store = db.getSiblingDB("training_identity");
const check = (ok, message) => { if (!ok) throw new Error(message); };
const eq = (actual, expected) => check(actual === expected, "expected " + expected + ", got " + actual);
const validator = {$jsonSchema: {bsonType: "object",
  required: ["source", "externalId", "open"],
  properties: {source: {bsonType: "string"}, externalId: {bsonType: "string"},
    open: {bsonType: "bool"}, tags: {bsonType: "array", items: {bsonType: "string"}}}}};
const setup = (name, shape, identity) => {
  eq(store.createCollection(name, shape ? {validator, validationAction:"error"} : {}).ok, 1);
  const collection = store.getCollection(name);
  if (identity) eq(collection.createIndex({source:1, externalId:1}, {unique:true}), "source_1_externalId_1");
  return collection;
};
const combined = setup("combined", true, true);
const shapeOnly = setup("shape_only", true, false);
const identityOnly = setup("identity_only", false, true);
const ticket = (source, externalId) => ({source, externalId, open:true});
const rejects = (operation, code) => {
  try { operation(); } catch (error) { eq(error.code, code); return; }
  throw new Error("Expected MongoDB error " + code);
};
for (const pair of [["a","007"], ["b","007"], ["a","7"]]) {
  const result = combined.insertOne({...ticket(...pair), tags:["example"]});
  check(result.acknowledged, "valid write not acknowledged");
  check(result.insertedId instanceof ObjectId, "Expected MongoDB ObjectId");
}
rejects(() => combined.insertOne(ticket("a","007")), 11000);
rejects(() => combined.insertOne(ticket("a",NumberInt(7))), 121);
rejects(() => combined.insertOne({source:"a", externalId:"008"}), 121);
rejects(() => combined.updateOne({source:"a", externalId:"007"}, {$set:{open:"yes"}}), 121);
rejects(() => combined.insertOne({...ticket("a","009"), tags:"not an array"}), 121);
rejects(() => combined.insertOne({...ticket("a","010"), tags:[7]}), 121);
eq(combined.countDocuments({}), 3);
eq(combined.findOne({source:"a", externalId:"007"}).open, true);
check(shapeOnly.insertOne(ticket("a","007")).acknowledged, "shape-only insert not acknowledged");
check(shapeOnly.insertOne(ticket("a","007")).acknowledged, "shape-only insert not acknowledged");
eq(shapeOnly.countDocuments({source:"a", externalId:"007"}), 2);
check(identityOnly.insertOne(ticket("a",NumberInt(7))).acknowledged, "index-only insert not acknowledged");
eq(identityOnly.countDocuments({externalId:{$type:"int"}}), 1);
print(JSON.stringify({accepted:3, rejected:6, contrastingControls:2}));
'''
        evidence = mongo(program)
        verify(evidence == {"accepted": 3, "rejected": 6, "contrastingControls": 2},
               f"Unexpected fixture evidence: {evidence}")
        print("PASS: 3 valid inserts, 6 rejected writes, 2 contrasting controls")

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
