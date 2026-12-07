"""Build and test the public surface of a disposable TypeScript ESM package."""
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
from tempfile import TemporaryDirectory


VERSION = "5.9.3"
PACKAGE = "@training/ticket-label"
EXPECTED_FILES = {
    "package/package.json",
    "package/dist/index.js",
    "package/dist/index.d.ts",
    "package/dist/private.js",
    "package/dist/private.d.ts",
}


def command(name):
    executable = shutil.which(name + ".cmd") or shutil.which(name)
    if not executable:
        raise RuntimeError(f"Install {name} and put it on PATH.")
    return executable


def run(args, cwd, capture=False):
    return subprocess.run(args, cwd=cwd, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None).stdout


def write(root, path, value):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(value, encoding="utf-8", newline="\n")


def manifest(root, data):
    write(root, "package.json", json.dumps(data, indent=2) + "\n")


INDEX = """import { normalize } from './private.js';

export interface Ticket {
  readonly id: string;
  readonly title: string;
}

export function parseTicket(input: unknown): Ticket | null {
  if (!input || typeof input !== 'object') return null;
  if (!('id' in input) || typeof input.id !== 'string' || !input.id.trim()) return null;
  if (!('title' in input) || typeof input.title !== 'string' || !input.title.trim()) return null;
  return { id: normalize(input.id), title: normalize(input.title) };
}

export function label(ticket: Ticket): string {
  return ticket.id + ': ' + ticket.title;
}
"""

CONSUMER = """import { label, parseTicket, type Ticket } from '@training/ticket-label';

const parsed: Ticket | null = parseTicket({ id: ' T-1 ', title: ' Test draft ' });
if (!parsed || label(parsed) !== 'T-1: Test draft') throw new Error('Public runtime result differs');
if (parseTicket({ id: 17, title: 'bad' }) !== null) throw new Error('Rejected input was accepted');

try {
  await import('@training/ticket-label' + '/dist/private.js');
  throw new Error('A private path is importable at runtime');
} catch (error) {
  if (!(error instanceof Error) || !('code' in error) ||
      error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
}
"""

NEGATIVE = """import { label, type Ticket } from '@training/ticket-label';

// @ts-expect-error The exported declaration requires a string ID
const wrong: Ticket = { id: 12, title: 'Invalid' };

// @ts-expect-error The package never exports its private built file
import { normalize } from '@training/ticket-label/dist/private.js';

label(wrong);
"""


def main():
    npm, npx, node = (command(name) for name in ("npm", "npx", "node"))
    tsc = [npx, "--yes", f"--package=typescript@{VERSION}", "tsc"]
    compiler_flags = ["--target", "ES2022", "--module", "NodeNext", "--strict"]
    with TemporaryDirectory(prefix="training-package-") as folder:
        root = Path(folder)
        package, consumer = root / "producer", root / "consumer"
        manifest(package, {
            "name": PACKAGE, "version": "1.0.0", "type": "module",
            "files": ["dist"],
            "exports": {".": {"types": "./dist/index.d.ts", "import": "./dist/index.js"}},
        })
        write(package, "src/index.ts", INDEX)
        write(package, "src/private.ts",
              "export function normalize(value: string): string { return value.trim(); }\n")
        # The first invocation may download only the exact pinned compiler.
        actual = run([*tsc, "--version"], package, capture=True).strip()
        assert actual == "Version " + VERSION, actual
        run([*tsc, *compiler_flags, "--declaration", "--rootDir", "src",
             "--outDir", "dist", "src/index.ts"], package)
        pack = json.loads(run([npm, "pack", "--offline", "--ignore-scripts", "--json"],
                              package, capture=True))
        archive = package / pack[0]["filename"]
        with tarfile.open(archive, "r:gz") as file:
            assert {member.name for member in file.getmembers() if member.isfile()} == EXPECTED_FILES

        manifest(consumer, {"name": "local-consumer", "private": True, "type": "module"})
        run([npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
             "--no-package-lock", str(archive)], consumer)
        write(consumer, "consumer.mts", CONSUMER)
        write(consumer, "negative.mts", NEGATIVE)
        run([*tsc, *compiler_flags, "--outDir", "dist", "consumer.mts"], consumer)
        # Unused @ts-expect-error directives also fail the run.
        run([*tsc, *compiler_flags, "--noEmit", "negative.mts"], consumer)
        run([node, "dist/consumer.mjs"], consumer)
        print("PASS: TypeScript 5.9.3; exact tarball contents; independent ESM consumer; private path rejected at compile and runtime; typed invalid ID rejected.")


if __name__ == "__main__":
    main()
