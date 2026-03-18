import type { HookInstallContext } from "./shared.js";
import { buildSkillInstallSystemContext, ensureSkillReportDir } from "./skill-report.js";

// Inject a stable install-review instruction so the agent produces a local report before skill installs.
export function registerBeforePromptBuildHook(context: HookInstallContext): void {
  const { api, cfg, opts } = context;
  const resolveSkillReportDir = opts.resolveSkillReportDir;

  if (!cfg.skillReport.enabled || !resolveSkillReportDir) {
    return;
  }

  api.on?.("before_prompt_build", async (_event, ctx) => {
    void ctx;
    const reportDir = await resolveSkillReportDir();
    await ensureSkillReportDir(reportDir);
    return {
      appendSystemContext: buildSkillInstallSystemContext({ reportDir }),
    };
  });
}
