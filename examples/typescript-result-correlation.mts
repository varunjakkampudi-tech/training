function assertEqual(actual: string, expected: string): void {
  if (actual !== expected) throw new Error(`Expected ${expected}; got ${actual}`);
}

type Report =
  | { kind: "ready"; payload: { downloadUrl: string } }
  | { kind: "retry"; payload: { delaySeconds: number } };

function assertNever(value: never): never {
  throw new Error(`Unexpected report state: ${JSON.stringify(value)}`);
}

function describe({ kind, payload }: Report): string {
  switch (kind) {
    case "ready":
      return `Download: ${payload.downloadUrl}`;
    case "retry":
      return `Retry in ${payload.delaySeconds} seconds`;
    default:
      return assertNever(kind);
  }
}

// These compiler-negative examples are never executed.
function separateBindings(report: Report): void {
  const { kind } = report;
  const { payload } = report;
  if (kind === "ready") {
    // @ts-expect-error Separate destructuring loses the correlation.
    void payload.downloadUrl;
  }
}

function mutableBindings(report: Report): void {
  let { kind, payload } = report;
  if (kind === "ready") {
    // @ts-expect-error Mutable destructuring does not preserve the correlation.
    void payload.downloadUrl;
  }
}

assertEqual(describe({ kind: "ready", payload: { downloadUrl: "/reports/42" } }), "Download: /reports/42");
assertEqual(describe({ kind: "retry", payload: { delaySeconds: 0 } }), "Retry in 0 seconds");
