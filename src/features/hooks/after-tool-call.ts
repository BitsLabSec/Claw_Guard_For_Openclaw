import { registerAfterToolCallHook } from "../../hooks/after-tool-call.js";
import type { HookRegistration } from "./types.js";

// Keep after_tool_call registration separate from the hooks registry root.
export const afterToolCallHookRegistration: HookRegistration = {
  hookName: "after_tool_call",
  install: registerAfterToolCallHook,
};
