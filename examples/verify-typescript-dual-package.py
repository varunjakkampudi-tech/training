"""Verify both entry-point contracts of one disposable npm tarball."""
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory


PACKAGE = "@training/delivery-fee"
VERSION = "5.9.3"


def write(root, path, value):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(value, encoding="utf-8", newline="\n")


def manifest(root, value):
    write(root, "package.json", json.dumps(value, indent=2) + "\n")


def executable(name):
    result = shutil.which(name + ".cmd") or shutil.which(name)
    if not result:
        raise RuntimeError(f"{name} must be installed and on PATH")
    return result


def run(command, cwd):
    return subprocess.run(command, cwd=cwd, check=True, capture_output=True,
                          text=True, encoding="utf-8")


def exercise():
    npm, npx, node = (executable(name) for name in ("npm", "npx", "node"))
    tsc = [npx, "--yes", f"--package=typescript@{VERSION}", "tsc"]
    flags = ["--strict", "--target", "ES2022", "--module", "NodeNext"]
    with TemporaryDirectory(prefix="training-dual-package-") as folder:
        base = Path(folder)
        producer, consumer = base / "producer", base / "consumer"
        manifest(producer, {
            "name": PACKAGE, "version": "1.0.0", "files": ["dist"],
            "exports": {".": {
                "import": {"types": "./dist/index.d.mts", "default": "./dist/index.mjs"},
                "require": {"types": "./dist/index.d.cts", "default": "./dist/index.cjs"},
            }},
        })
        write(producer, "src/index.cts", """export const entry = 'cjs';
export function totalCents(subtotal: number): number {
  if (!Number.isSafeInteger(subtotal) || subtotal < 0 || subtotal > Number.MAX_SAFE_INTEGER - 500) {
    throw new RangeError('Expected non-negative integer cents with room for the fee');
  }
  return subtotal < 5000 ? subtotal + 500 : subtotal;
}
""")
        write(producer, "src/index.mts", """export { totalCents } from './index.cjs';
export const entry = 'esm';
""")
        actual = run([*tsc, "--version"], producer).stdout.strip()
        if actual != f"Version {VERSION}":
            raise RuntimeError(f"Unexpected compiler version: {actual}")
        run([*tsc, *flags, "--declaration", "--outDir", "dist",
             "src/index.cts", "src/index.mts"], producer)
        pack = json.loads(run([npm, "pack", "--offline", "--ignore-scripts", "--json"], producer).stdout)[0]
        expected = {"package.json", *(f"dist/index.{suffix}" for suffix in ("mjs", "cjs", "d.mts", "d.cts"))}
        if {entry["path"] for entry in pack["files"]} != expected:
            raise RuntimeError("The tarball did not contain exactly the two runtime and declaration branches")
        manifest(consumer, {"name": "dual-package-consumer", "private": True})
        run([npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
             "--no-package-lock", str(producer / pack["filename"])], consumer)
        for extension, runtime in (("mts", "esm"), ("cts", "cjs")):
            header = (f"import {{entry, totalCents}} from '{PACKAGE}';" if extension == "mts"
                      else f"import fee = require('{PACKAGE}'); const {{entry, totalCents}} = fee;")
            write(consumer, f"consumer.{extension}", header + f"""
const branch: '{runtime}' = entry;
if (branch !== ('{runtime}' as string)) throw new Error('Wrong runtime branch');
if (totalCents(4999) !== 5499 || totalCents(5000) !== 5000) throw new Error('Wrong fee');
let rejected = false;
try {{ totalCents(-1); }} catch (error) {{ rejected = error instanceof RangeError; }}
if (!rejected) throw new Error('Negative cents accepted');
""")
            write(consumer, f"negative.{extension}", header + """
// @ts-expect-error Public declarations must reject string cents.
totalCents('5000');
""")
        run([*tsc, *flags, "--outDir", "out", "consumer.mts", "consumer.cts"], consumer)
        run([*tsc, *flags, "--noEmit", "negative.mts", "negative.cts"], consumer)
        run([node, "out/consumer.mjs"], consumer)
        run([node, "out/consumer.cjs"], consumer)


if __name__ == "__main__":
    try:
        exercise()
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.stdout + error.stderr) from error
    print("PASS: one exact tarball; distinct ESM and CJS type/runtime branches; fee boundaries and invalid inputs")
