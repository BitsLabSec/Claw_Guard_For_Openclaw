import type { OpenClawPluginApi } from "../../openclaw.js";
import type { ClawGuardConfig } from "../../config/types.js";
import { type HookInstallContext, type InstallHooksOptions } from "../../hooks/shared.js";
import { afterToolCallHookRegistration } from "./after-tool-call.js";
import { beforePromptBuildHookRegistration } from "./before-prompt-build.js";
import { beforeToolCallHookRegistration } from "./before-tool-call.js";
import { messageReceivedHookRegistration } from "./message-received.js";
import type { HookRegistration } from "./types.js";

export type { HookSignal, InstallHooksOptions } from "../../hooks/shared.js";

const HOOK_REGISTRATIONS: HookRegistration[] = [
  beforePromptBuildHookRegistration,
  beforeToolCallHookRegistration,
  afterToolCallHookRegistration,
  messageReceivedHookRegistration,
];

export function installHooks(api: OpenClawPluginApi, cfg: ClawGuardConfig, opts: InstallHooksOptions = {}): void {
  if (!api.on) {
    return;
  }

  const pluginId = opts.pluginId ?? api.id ?? "claw-guard";
  const context: HookInstallContext = { api, cfg, pluginId, opts };

  // Keep installation thin so future hooks are added by registration, not by editing a monolith.
  for (const registration of HOOK_REGISTRATIONS) {
    registration.install(context);
  }
}
