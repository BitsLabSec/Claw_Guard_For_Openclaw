import { registerBeforePromptBuildHook } from "../../hooks/before-prompt-build.js";
import type { HookRegistration } from "./types.js";

// Keep prompt injection registration separate from tool hooks.
export const beforePromptBuildHookRegistration: HookRegistration = {
  hookName: "before_prompt_build",
  install: registerBeforePromptBuildHook,
};
