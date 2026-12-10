"""Offline release rehearsal for an already-emitted CommonJS consumer."""

import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory


PACKAGE = "@training/loading-window"
NODE_VERSION = "24.22.3"  # Tested baseline, not proof for every patch in the declared range.
ENGINE = ">=24.22.3 <25"
COMPILER = "5.9.3"
FLAGS = ("--strict", "--target", "ES2022", "--module", "NodeNext")

BASE = """export type Slot = 'morning' | 'unavailable';
export function slot(raw: unknown): Slot {
  return raw === 'morning' ? raw : 'unavailable';
}
"""
ADD = """export function describeSlot(raw: unknown): string {
  if (raw === 'morning') return 'Morning loading window';
  if (typeof raw === 'string') return 'Unrecognized loading window';
  return 'Invalid loading window';
}
"""
OLD = """import facility = require('@training/loading-window');
const shipped: 'morning' | 'unavailable' = facility.slot('morning');
if (shipped !== 'morning' || facility.slot('future') !== 'unavailable' ||
    facility.slot(null) !== 'unavailable') throw new Error('Legacy runtime changed');
"""
NEW = """import facility = require('@training/loading-window');
const names = [facility.describeSlot('morning'), facility.describeSlot('future'),
  facility.describeSlot(null)].join('|');
if (names !== 'Morning loading window|Unrecognized loading window|Invalid loading window')
  throw new Error('Added API changed');
"""
ESM = """import {slot, describeSlot} from '@training/loading-window';
if (slot('other') !== 'unavailable' || describeSlot('morning') !== 'Morning loading window')
  throw new Error('ESM branch changed');
"""


def verify():
    def executable(name):
        path = shutil.which(name + ".cmd") or shutil.which(name)
        if not path:
            raise RuntimeError(f"Install {name} and put it on PATH")
        return path

    def require(condition, message):
        if not condition:
            raise RuntimeError(message)

    def put(root, name, contents):
        target = root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(contents, encoding="utf-8", newline="\n")

    def command(root, *args, expected_error=None):
        result = subprocess.run(args, cwd=root, timeout=45, capture_output=True,
                                text=True, encoding="utf-8", check=False)
        output = result.stdout + result.stderr
        if expected_error is None:
            require(result.returncode == 0, output)
        else:
            require(result.returncode != 0 and expected_error in output, output)
        return result.stdout

    npm, npx, node = map(executable, ("npm", "npx", "node"))
    compiler = (npx, "--offline", "--yes", f"--package=typescript@{COMPILER}", "tsc")
    with TemporaryDirectory(prefix="training-cjs-policy-") as name:
        root = Path(name)
        require(command(root, node, "--version").strip() == f"v{NODE_VERSION}",
                f"Use the exact tested Node {NODE_VERSION}; other versions need separate replays")
        require(command(root, *compiler, "--version").strip() == f"Version {COMPILER}",
                "Expected exact cached TypeScript compiler")

        def pack(case, version, added, *, broken=False):
            producer = root / case
            cjs = {"types": "./dist/index.d.cts"}
            if not broken:
                cjs["default"] = "./dist/index.cjs"
            put(producer, "package.json", json.dumps({
                "name": PACKAGE, "version": version, "files": ["dist"],
                "engines": {"node": ENGINE},
                "exports": {".": {
                    "import": {"types": "./dist/index.d.mts", "default": "./dist/index.mjs"},
                    "require": cjs,
                }},
            }))
            put(producer, "index.cts", BASE + (ADD if added else ""))
            put(producer, "index.mts", "export {slot" + (", describeSlot" if added else "") +
                "} from './index.cjs';\n")
            command(producer, *compiler, *FLAGS, "--declaration", "--outDir", "dist",
                    "index.cts", "index.mts")
            item = json.loads(command(producer, npm, "pack", "--offline", "--ignore-scripts",
                                      "--json"))[0]
            expected = {"package.json", *(f"dist/index.{ext}" for ext in
                        ("cjs", "mjs", "d.cts", "d.mts"))}
            require({entry["path"] for entry in item["files"]} == expected,
                    f"{case}: unexpected npm packlist")
            return producer / item["filename"]

        def install(case, archive, version):
            consumer = root / case
            put(consumer, "package.json", '{"name":"external-fixture","private":true}')
            command(consumer, npm, "install", "--offline", "--ignore-scripts", "--no-audit",
                    "--no-fund", "--no-package-lock", "--engine-strict", str(archive))
            installed = consumer / "node_modules" / PACKAGE
            manifest = json.loads((installed / "package.json").read_text(encoding="utf-8"))
            require(manifest["version"] == version and manifest["engines"]["node"] == ENGINE,
                    f"{case}: wrong archive or declared support policy")
            put(consumer, "legacy.cts", OLD)
            return consumer, installed

        old, _ = install("old", pack("producer-old", "1.0.0", False), "1.0.0")
        command(old, *compiler, *FLAGS, "--outDir", "out", "legacy.cts")
        command(old, node, "out/legacy.cjs")
        legacy = (old / "out/legacy.cjs").read_bytes()

        def replay_unchanged(consumer, *, expected_error=None):
            destination = consumer / "out" / "legacy.cjs"
            destination.parent.mkdir(exist_ok=True)
            destination.write_bytes(legacy)
            require((old / "out/legacy.cjs").read_bytes() == destination.read_bytes() == legacy,
                    "Legacy artifact bytes must remain identical")
            command(consumer, node, "out/legacy.cjs", expected_error=expected_error)

        compatible, good_package = install(
            "compatible", pack("producer-compatible", "1.1.0", True), "1.1.0")
        resolved = command(compatible, node, "-p", f"require.resolve('{PACKAGE}')").strip()
        require(Path(resolved) == good_package / "dist" / "index.cjs",
                "The supported CommonJS consumer must resolve the actual CJS entry")
        command(compatible, *compiler, *FLAGS, "--noEmit", "legacy.cts")
        replay_unchanged(compatible)
        put(compatible, "new.cts", NEW)
        command(compatible, *compiler, *FLAGS, "--outDir", "out", "new.cts")
        command(compatible, node, "out/new.cjs")

        broken, bad_package = install(
            "broken", pack("producer-broken", "1.1.0", True, broken=True), "1.1.0")
        good_manifest, bad_manifest = (
            json.loads((folder / "package.json").read_text(encoding="utf-8"))
            for folder in (good_package, bad_package)
        )
        del good_manifest["exports"]["."]["require"]["default"]
        require(good_manifest == bad_manifest, "Control manifest must lose only require.default")
        for path in ("index.cjs", "index.mjs", "index.d.cts", "index.d.mts"):
            require((good_package / "dist" / path).read_bytes() ==
                    (bad_package / "dist" / path).read_bytes(), "Control must change only the manifest")
        command(broken, *compiler, *FLAGS, "--noEmit", "legacy.cts")
        put(broken, "esm.mjs", ESM)
        command(broken, node, "esm.mjs")
        replay_unchanged(broken, expected_error="ERR_PACKAGE_PATH_NOT_EXPORTED")
        print(f"PASS Node {NODE_VERSION}, TypeScript {COMPILER}, declared Node {ENGINE}: "
              "legacy CommonJS JS unchanged and working, legacy source and new consumer pass; "
              "removing only the require runtime target lets tsc and ESM pass but breaks CommonJS.")


if __name__ == "__main__":
    verify()
