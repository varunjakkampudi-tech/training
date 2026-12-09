"""Run a real packed browser/Node conditional package with two TS consumers."""
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

PACKAGE = "@training/responsive-ticket-layout"
COMPILERS = ("5.8.3", "5.9.3")
HERE = Path(__file__).resolve().parent
BROWSER = """export const target = 'browser';
export function layout(width: number): 'compact' | 'wide' {
  return width < 650 ? 'compact' : 'wide';
}
"""
NODE = """export const target = 'node';
export function layout(_width: number): 'compact' | 'wide' { return 'wide'; }
"""
BROWSER_CONSUMER = """import {target,layout} from '@training/responsive-ticket-layout';
const expected: 'browser' = target;
const output = document.querySelector('output');
if (!output) throw new Error('Missing output element');
output.textContent = expected + ':' + layout(document.documentElement.clientWidth);
"""
NODE_CONSUMER = """import {target,layout} from '@training/responsive-ticket-layout';
const expected: 'node' = target;
if (expected !== 'node' || layout(320) !== 'wide') throw new Error('Unexpected Node package branch');
"""


def tool(name):
    path = shutil.which(name + ".cmd") or shutil.which(name)
    if not path:
        raise RuntimeError(f"Required executable missing: {name}")
    return path


def put(root, relative, value):
    target = root / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(value, encoding="utf-8", newline="\n")


def run(root, *command, error=None):
    result = subprocess.run(command, cwd=root, text=True, encoding="utf-8",
                            capture_output=True, timeout=65, check=False)
    if error is None and result.returncode == 0:
        return result.stdout.strip()
    diagnostics = result.stdout + result.stderr
    if error is not None and result.returncode != 0 and error in diagnostics:
        return diagnostics
    raise RuntimeError(f"Unexpected command result ({result.returncode}): {diagnostics}")


def main():
    npm, npx, node = map(tool, ("npm", "npx", "node"))
    with TemporaryDirectory(prefix="training-browser-package-") as name:
        workspace = Path(name)
        producer = workspace / "producer"
        consumer = workspace / "consumer"
        print("Toolchain: Node " + run(workspace,node,"--version") + ", npm " + run(workspace,npm,"--version"))
        compilers = {}
        for version in COMPILERS:
            compiler = (npx, "--offline", "--yes", "--package=typescript@" + version, "tsc")
            if run(workspace, *compiler, "--version") != "Version " + version:
                raise RuntimeError("Unexpected compiler version")
            compilers[version] = compiler
        put(producer, "package.json", json.dumps({"name": PACKAGE, "version": "1.0.0",
            "type": "module", "files": ["dist"], "exports": {".": {
                "browser": {"types": "./dist/browser.d.ts", "default": "./dist/browser.js"},
                "node": {"types": "./dist/node.d.ts", "default": "./dist/node.js"},
            }}}))
        put(producer, "src/browser.ts", BROWSER)
        put(producer, "src/node.ts", NODE)
        run(producer, *compilers[COMPILERS[0]], "--strict", "--target", "ES2022",
            "--module", "NodeNext", "--declaration", "--outDir", "dist", "src/browser.ts", "src/node.ts")
        packed = json.loads(run(producer, npm, "pack", "--offline", "--ignore-scripts", "--json"))[0]
        if {p["path"] for p in packed["files"]} != {
            "package.json", "dist/browser.d.ts", "dist/browser.js", "dist/node.d.ts", "dist/node.js",
        }:
            raise RuntimeError("Expected only the checked runtime and declaration branches")
        put(consumer, "package.json", json.dumps({"name": "training-browser-consumer",
            "private": True, "type": "module"}))
        run(consumer, npm, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund",
            "--no-package-lock", str(producer / packed["filename"]))
        put(consumer, "browser.ts", BROWSER_CONSUMER)
        put(consumer, "node.ts", NODE_CONSUMER)

        for compiler in compilers.values():
            run(consumer, *compiler, "--strict", "--noEmit", "--target", "ES2022",
                "--module", "Preserve", "--moduleResolution", "Bundler",
                "--customConditions", "browser", "browser.ts")
            run(consumer, *compiler, "--strict", "--noEmit", "--target", "ES2022",
                "--module", "NodeNext", "node.ts")
            negative = run(consumer, *compiler, "--strict", "--noEmit", "--target", "ES2022",
                "--module", "NodeNext", "browser.ts", error="error TS2322")
            if "'\"node\"' is not assignable to type '\"browser\"'" not in negative:
                raise RuntimeError("Expected the browser consumer to reject Node declarations")
        run(consumer, *compilers[COMPILERS[0]], "--strict", "--target", "ES2022",
            "--module", "NodeNext", "--outDir", "out", "node.ts")
        run(consumer, node, "out/node.js")
        print(run(consumer, node, str(HERE / "verify-typescript-browser-target.mjs"), str(consumer)))
        print("PASS: 5.8.3 and 5.9.3 resolve matching browser and Node declarations; "
              "wrong declarations denied in both compilers; real packed Node runtime passed.")


if __name__ == "__main__":
    main()
