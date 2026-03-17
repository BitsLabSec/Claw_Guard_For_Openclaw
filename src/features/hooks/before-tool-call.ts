import { registerBeforeToolCallHook } from "../../hooks/before-tool-call.js";
import type { HookRegistration } from "./types.js";

// Keep before_tool_call registration separate from the hooks registry root.
export const beforeToolCallHookRegistration: HookRegistration = {
  hookName: "before_tool_call",
  install: registerBeforeToolCallHook,
};
