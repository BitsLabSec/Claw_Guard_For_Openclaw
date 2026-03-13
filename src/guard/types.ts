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
