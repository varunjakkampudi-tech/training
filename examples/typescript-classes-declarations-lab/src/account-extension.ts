import { AccountDirectory } from "./account-api.js";

declare module "./account-api.js" {
  interface AccountRecord {
    readonly tier?: "standard" | "priority";
  }

  interface AccountDirectory {
    describeTier(id: string): string;
  }
}

// The declaration above changes compiler knowledge; this assignment supplies runtime behavior.
AccountDirectory.prototype.describeTier = function (id: string): string {
  return this.find(id)?.tier ?? "unknown account or tier";
};
