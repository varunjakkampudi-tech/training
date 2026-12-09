"""Exercise package API evolution with real tarballs and existing consumer bytes."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

PACKAGE = "@training/shipment-status"
COMPILER = "5.9.3"
V1 = """export type StatusV1 = 'queued' | 'delivered' | 'unavailable';
export function decodeStatus(input: unknown): StatusV1 {
  return input === 'queued' || input === 'delivered' ? input : 'unavailable';
}
"""
V2 = """export type StatusV2 =
  | {kind: 'known'; value: 'queued' | 'delivered' | 'returned'}
  | {kind: 'unrecognized'; raw: string}
  | {kind: 'invalid'};

export function decodeStatusV2(input: unknown): StatusV2 {
  if (input === 'queued' || input === 'delivered' || input === 'returned')
    return {kind: 'known', value: input};
  if (typeof input === 'string') return {kind: 'unrecognized', raw: input};
  return {kind: 'invalid'};
}
"""
OLD_CONSUMER = """import {decodeStatus} from '@training/shipment-status';
export function label(raw: unknown): string {
  const status = decodeStatus(raw);
  switch (status) {
    case 'queued': return 'Waiting';
    case 'delivered': return 'Delivered';
    case 'unavailable': return 'Status unavailable';
    default: {
      const exhaustive: never = status;
      throw new Error('Unexpected status: ' + exhaustive);
    }
  }
}
"""
OLD_RUNNER = """import assert from 'node:assert/strict';
import {label} from './legacy/consumer.mjs';
assert.equal(label('queued'), 'Waiting');
assert.equal(label('delivered'), 'Delivered');
assert.equal(label('returned'), 'Status unavailable');
assert.equal(label('future-state'), 'Status unavailable');
assert.equal(label(null), 'Status unavailable');
"""
NEW_CONSUMER = """import {decodeStatusV2} from '@training/shipment-status';
function label(raw: unknown): string {
  const status = decodeStatusV2(raw);
  switch (status.kind) {
    case 'known': return status.value;
    case 'unrecognized': return 'Unrecognized: ' + status.raw;
    case 'invalid': return 'Invalid';
    default: {
      const exhaustive: never = status;
      throw new Error(String(exhaustive));
    }
  }
}
if (label('returned') !== 'returned' ||
    label('future-state') !== 'Unrecognized: future-state' ||
    label(null) !== 'Invalid' || label({value: 'returned'}) !== 'Invalid')
  throw new Error('New parser behavior changed');
"""


def tool(name):
    path = shutil.which(name + ".cmd") or shutil.which(name)
    if not path:
        raise RuntimeError(f"Required executable missing: {name}")
    return path


def put(root, relative, value):
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value, encoding="utf-8", newline="\n")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def run(root, *args, error=None):
    result = subprocess.run(args, cwd=root, capture_output=True, encoding="utf-8",
                            text=True, timeout=45, check=False)
    if error:
        require(result.returncode != 0 and error in result.stdout + result.stderr,
                f"Expected {error!r}: {result.stdout}{result.stderr}")
    else:
        require(result.returncode == 0, f"Failed: {result.stdout}{result.stderr}")
    return result.stdout.strip()


def exercise():
    npm, npx, node = map(tool, ("npm", "npx", "node"))
    compiler = (npx, "--offline", "--yes", f"--package=typescript@{COMPILER}", "tsc")
    flags = ("--strict", "--target", "ES2022", "--module", "NodeNext")
    with TemporaryDirectory(prefix="training-api-evolution-") as name:
        workspace = Path(name)
        require(run(workspace, *compiler, "--version") == f"Version {COMPILER}",
                "Expected the exact offline TypeScript compiler")

        def pack(version, source):
            root = workspace / ("producer-" + version)
            put(root, "package.json", json.dumps({
                "name": PACKAGE, "version": version, "files": ["dist"],
                "exports": {".": {"types": "./dist/index.d.mts", "default": "./dist/index.mjs"}},
            }))
            put(root, "src/index.mts", source)
            run(root, *compiler, *flags, "--declaration", "--outDir", "dist", "src/index.mts")
            data = json.loads(run(root, npm, "pack", "--offline", "--ignore-scripts", "--json"))[0]
            require({item["path"] for item in data["files"]} ==
                    {"package.json", "dist/index.mjs", "dist/index.d.mts"}, "Unexpected package layout")
            return root / data["filename"]

        def install(key, archive, version):
            root = workspace / key
            put(root, "package.json", json.dumps({"name": "consumer-" + key, "private": True}))
            run(root, npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
                "--no-package-lock", str(archive))
            installed = json.loads((root / "node_modules" / PACKAGE / "package.json").read_text(encoding="utf-8"))
            require(installed["version"] == version, "Installed producer version did not match the case")
            put(root, "consumer.mts", OLD_CONSUMER)
            put(root, "run.mjs", OLD_RUNNER)
            return root

        old = install("v1", pack("1.0.0", V1), "1.0.0")
        run(old, *compiler, *flags, "--outDir", "legacy", "consumer.mts")
        run(old, node, "run.mjs")
        emitted = old / "legacy/consumer.mjs"
        fingerprint = hashlib.sha256(emitted.read_bytes()).hexdigest()

        compatible = install("v2", pack("1.1.0", V1 + V2), "1.1.0")
        run(compatible, *compiler, *flags, "--noEmit", "consumer.mts")
        (compatible / "legacy").mkdir()
        copied = Path(shutil.copyfile(emitted, compatible / "legacy/consumer.mjs"))
        require(hashlib.sha256(copied.read_bytes()).hexdigest() == fingerprint,
                "Legacy emitted JavaScript changed")
        run(compatible, node, "run.mjs")  # No recompilation or alternate source for this run.
        put(compatible, "modern.mts", NEW_CONSUMER)
        run(compatible, *compiler, *flags, "--outDir", "modern", "modern.mts")
        run(compatible, node, "modern/modern.mjs")

        widened = install("bad-types", pack("2.0.0-beta.1", (V1 + V2).replace(
            "StatusV1 = 'queued' | 'delivered' | 'unavailable';",
            "StatusV1 = 'queued' | 'delivered' | 'unavailable' | 'returned';",
        )), "2.0.0-beta.1")
        def shipped(root, filename):
            return (root / "node_modules" / PACKAGE / "dist" / filename).read_bytes()

        require(shipped(widened, "index.mjs") == shipped(compatible, "index.mjs"),
                "Widening control must change types only")
        run(widened, *compiler, *flags, "--noEmit", "consumer.mts",
            error="error TS2322")

        lying = install("bad-runtime", pack("2.0.0-beta.2", (V1 + V2).replace(
            "  return input === 'queued'", "  if (input === 'returned') return input as StatusV1;\n"
            "  return input === 'queued'",
        )), "2.0.0-beta.2")
        require(shipped(lying, "index.d.mts") == shipped(compatible, "index.d.mts"),
                "Lying control must preserve declarations byte-for-byte")
        run(lying, *compiler, *flags, "--noEmit", "consumer.mts")
        (lying / "legacy").mkdir()
        shutil.copyfile(emitted, lying / "legacy/consumer.mjs")
        run(lying, node, "run.mjs", error="Error: Unexpected status: returned")
        print("PASS: old source and unchanged emitted JS work with replacement package; "
              "new decoder preserves explicit invalid/unrecognized states; "
              "widened public union rejected by TS2322; lying declaration passes tsc but fails runtime.")


if __name__ == "__main__":
    exercise()
