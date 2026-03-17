import type { HookInstallContext } from "../../hooks/shared.js";

// Describe one hook registration entry inside the hooks feature registry.
export type HookRegistration = {
  hookName: string;
  install: (context: HookInstallContext) => void;
};
