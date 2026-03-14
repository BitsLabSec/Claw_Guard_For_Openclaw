import type { DashboardBootstrapData, DashboardStatus } from "../dashboard/http.js";

export type DashboardView = "overview" | "commands" | "settings";

export type DashboardActionState = {
  kind: "idle" | "running" | "error" | "success";
  text: string;
};

export type DashboardSettingsForm = {
  enabled: boolean;
  mode: string;
  defaultLocale: string;
  installInterception: boolean;
  intelUploadEnabled: boolean;
  intelFailClosed: boolean;
  autoUpgradeEnabled: boolean;
  autoUpgradeTime: string;
  pauseActive: boolean;
  killChildren: boolean;
  killScope: string;
  killGraceMs: string;
};

export type DashboardToggleField =
  | "enabled"
  | "installInterception"
  | "intelUploadEnabled"
  | "intelFailClosed"
  | "autoUpgradeEnabled"
  | "pauseActive"
  | "killChildren";

export type DashboardAppProps = {
  bootstrap: DashboardBootstrapData;
  fetchImpl?: typeof fetch;
  navigate?: (nextUrl: string) => void;
};

export type DashboardLoadState = {
  status: DashboardStatus | null;
  loadError: string | null;
};
