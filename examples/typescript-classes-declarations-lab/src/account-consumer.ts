import "./account-extension.js";
import { AccountDirectory } from "./account-api.js";

export function makeDirectory(): AccountDirectory {
  return new AccountDirectory([
    { id: "A-1", name: "Nia", tier: "priority" },
    { id: "A-2", name: "Omar", tier: "standard" },
  ]);
}
