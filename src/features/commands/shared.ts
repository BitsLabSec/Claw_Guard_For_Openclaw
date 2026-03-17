// Read raw command args from the plugin command context shape.
export function commandArgs(ctx: unknown): string {
  if (typeof ctx === "object" && ctx && "args" in ctx && typeof ctx.args === "string") {
    return ctx.args.trim();
  }
  return "";
}

// Normalize command replies so every plugin-facing message starts with the same title line.
export function withClawGuardTitle(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) {
    return "Claw Guard";
  }
  if (trimmed.startsWith("Claw Guard")) {
    return trimmed;
  }
  return `Claw Guard\n\n${trimmed}`;
}

// Keep integer parsing consistent across count and tail commands.
export function parsePositiveInt(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
