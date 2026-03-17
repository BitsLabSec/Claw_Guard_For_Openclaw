import type { ClawGuardConfig } from "../config/types.js";

export type GuardDecision = "red" | "yellow" | "green";

export type GuardVerdict = {
  decision: GuardDecision;
  reasons: string[];
};

export type GuardEvent =
  | { kind: "command"; command: string; args?: string }
  | { kind: "file"; action: "read" | "write" | "delete"; path: string }
  | { kind: "url"; url: string }
  | { kind: "tool_call"; toolName: string; params: Record<string, unknown> };

export type GuardDetection =
  | { subject: "command"; event: Extract<GuardEvent, { kind: "command" }> }
  | { subject: "file"; event: Extract<GuardEvent, { kind: "file" }> }
  | { subject: "url"; event: Extract<GuardEvent, { kind: "url" }> }
  | { subject: "tool_call"; event: Extract<GuardEvent, { kind: "tool_call" }> };

export type GuardDetector = {
  name: string;
  detect: (event: GuardEvent) => GuardDetection | null;
};

export type GuardPolicy = {
  name: string;
  appliesTo: (detection: GuardDetection) => boolean;
  evaluate: (cfg: ClawGuardConfig, detection: GuardDetection) => GuardVerdict | null;
};
