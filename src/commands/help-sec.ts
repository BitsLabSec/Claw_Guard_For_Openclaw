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
    "/help_sec",
    "/uninstall",
    "/uninstall confirm <token>",
    "/sec_claw_upgrade",
    "/sec_claw_upgrade confirm <token>",
    "/sec_auto_upgrade status",
    "/sec_auto_upgrade on <HH:mm>",
    "/sec_auto_upgrade off",
    "/sec_runtime_status",
    "/sec_model_probe <text>",
    "/sec_log_tail [maxChars]",
    "/sec_exposure_scan",
    "/sec_config_scan",
    "/sec_pause",
    "/sec_resume",
    "/sec_pause_status",
    "/sec_config_get",
    "/sec_config_write",
    "/sec_hook_events [count]",
  ].join("\n");
}
