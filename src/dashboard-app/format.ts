import type { DashboardMessages } from "../i18n/dashboard.js";
import type { DashboardSettingsForm } from "./types.js";

export function createSettingsForm(): DashboardSettingsForm {
  return {
    enabled: false,
    mode: "standard",
    defaultLocale: "",
    installInterception: false,
    intelUploadEnabled: false,
    intelFailClosed: false,
    autoUpgradeEnabled: false,
    autoUpgradeTime: "",
    pauseActive: false,
    killChildren: false,
    killScope: "managed",
    killGraceMs: "3000",
  };
}

export function bindSettingsFormFromStatus(
  status: import("../dashboard/http.js").DashboardStatus,
): DashboardSettingsForm {
  return {
    enabled: Boolean(status.config.enabled),
    mode: status.config.mode || "standard",
    defaultLocale: status.config.notificationsDefaultLocale || "",
    installInterception: Boolean(status.config.installInterception),
    intelUploadEnabled: Boolean(status.config.intelUploadEnabled),
    intelFailClosed: Boolean(status.config.intelFailClosed),
    autoUpgradeEnabled: Boolean(status.config.autoUpgrade.enabled),
    autoUpgradeTime: status.config.autoUpgrade.dailyTime || "",
    pauseActive: Boolean(status.config.pause.active),
    killChildren: Boolean(status.config.pause.killChildren),
    killScope: status.config.pause.killScope || "managed",
    killGraceMs: String(status.config.pause.killGraceMs ?? 3000),
  };
}

export function collectSettingsPayload(settings: DashboardSettingsForm): Record<string, unknown> {
  return {
    enabled: settings.enabled,
    mode: settings.mode,
    notifications: {
      defaultLocale: settings.defaultLocale.trim(),
    },
    intercept: {
      installOperations: settings.installInterception,
    },
    intel: {
      uploadEnabled: settings.intelUploadEnabled,
      failClosed: settings.intelFailClosed,
    },
    autoUpgrade: {
      enabled: settings.autoUpgradeEnabled,
      dailyTime: settings.autoUpgradeTime.trim(),
    },
    pause: {
      active: settings.pauseActive,
      killChildren: settings.killChildren,
      killScope: settings.killScope,
      killGraceMs: Number(settings.killGraceMs || "0"),
    },
  };
}

export function summarizeLatestAction(
  action: Record<string, unknown> | null,
  messages: DashboardMessages,
): Array<{ title: string; rows: Array<[string, string | number]> }> {
  if (!action) {
    return [{ title: messages.summary, rows: [[messages.status, messages.idle]] }];
  }
  const result =
    typeof action.result === "object" && action.result && !Array.isArray(action.result)
      ? (action.result as Record<string, unknown>)
      : {};
  const ok = result.ok === false ? messages.failed : messages.ok;
  return [
    {
      title: messages.summary,
      rows: [
        [messages.actionKind, String(action.kind ?? messages.none)],
        [messages.timestamp, String(action.at ?? messages.none)],
        [messages.status, ok],
      ],
    },
  ];
}

export function summarizeScan(
  scan: Record<string, unknown> | null,
  fallbackTitle: string,
  messages: DashboardMessages,
): Array<{ title: string; rows: Array<[string, string | number]> }> {
  if (!scan) {
    return [{ title: fallbackTitle, rows: [[messages.status, messages.noScanYet]] }];
  }

  let count: string | number = messages.none;
  if (typeof scan.count === "number") {
    count = scan.count;
  } else if (Array.isArray(scan.findings)) {
    count = scan.findings.length;
  } else if (
    typeof scan.summary === "object" &&
    scan.summary &&
    !Array.isArray(scan.summary) &&
    typeof (scan.summary as Record<string, unknown>).total === "number"
  ) {
    count = Number((scan.summary as Record<string, unknown>).total);
  }

  const status =
    typeof scan.ok === "boolean" ? (scan.ok ? messages.ok : messages.failed) : messages.ok;

  return [
    {
      title: fallbackTitle,
      rows: [
        [messages.status, status],
        [messages.count, count],
      ],
    },
  ];
}

export function formatJson(value: unknown, emptyText: string): string {
  return value ? JSON.stringify(value, null, 2) : emptyText;
}
