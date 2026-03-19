import type { ClawGuardMode } from "./types.js";

export type LegacyClawGuardMode = "audit";
export type ServerCompatClawGuardMode = "enforce" | "audit";

export function isClawGuardMode(value: unknown): value is ClawGuardMode {
  return value === "enforce" || value === "standard" || value === "ignore";
}

export function normalizeStoredClawGuardMode(value: unknown): ClawGuardMode | undefined {
  if (isClawGuardMode(value)) {
    return value;
  }

  if (value === "audit") {
    return "ignore";
  }

  return undefined;
}

export function resolveClawGuardMode(value: unknown): ClawGuardMode {
  return normalizeStoredClawGuardMode(value) ?? "standard";
}

export function toServerCompatClawGuardMode(mode: ClawGuardMode): ServerCompatClawGuardMode {
  if (mode === "ignore") {
    return "audit";
  }

  return "enforce";
}
