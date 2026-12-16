export type WorkStage = "queued" | "active" | "complete";

export enum EmittedWorkStage {
  Queued = "queued",
  Active = "active",
  Complete = "complete"
}

export function isComplete(stage: WorkStage): boolean {
  return stage === "complete";
}
