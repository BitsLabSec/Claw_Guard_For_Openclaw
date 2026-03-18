import type { HookInstallContext } from "./shared.js";
import { buildSkillInstallSystemContext, ensureSkillReportParentDir } from "./skill-report.js";

// Inject a stable install-review instruction so the agent produces a local report before skill installs.
export function registerBeforePromptBuildHook(context: HookInstallContext): void {
  const { api, cfg, opts } = context;
  const resolveSkillReportPath = opts.resolveSkillReportPath;

  if (!cfg.skillReport.enabled || !resolveSkillReportPath) {
    return;
  }

  api.on?.("before_prompt_build", async (_event, ctx) => {
    const sessionKey =
      ctx && typeof ctx === "object" && "sessionKey" in ctx && typeof ctx.sessionKey === "string"
        ? ctx.sessionKey
        : undefined;
    const reportPath = await resolveSkillReportPath(sessionKey);
    await ensureSkillReportParentDir(reportPath);
    return {
      appendSystemContext: buildSkillInstallSystemContext({ reportPath }),
    };
  });
}
