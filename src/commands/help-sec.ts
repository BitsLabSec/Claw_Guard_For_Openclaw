import type { ClawGuardConfig } from "../config/types.js";

export function buildHelpText(cfg: ClawGuardConfig): string {
  const mode = cfg.mode;
  const enabled = cfg.enabled ? "enabled" : "disabled";
  return [
    "Claw Guard",
    `status: ${enabled}`,
    `mode: ${mode}`,
    `install_intercept: ${cfg.intercept.installOperations ? "on" : "off"}`,
    "",
    "Commands:",
    "/sec_help",
    // "/uninstall",
    // "/uninstall confirm <token>",
    // "/sec_openclaw_upgrade",
    // "/sec_openclaw_upgrade confirm <token>",
    "/sec_scan",
    "/sec_language [auto|locale]",
    "/sec_block_stats [count]",
  ].join("\n");
}
