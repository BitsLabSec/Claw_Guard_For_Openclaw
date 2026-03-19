// @vitest-environment jsdom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DashboardBootstrapData, DashboardStatus } from "../dashboard/http.js";
import { getDashboardMessages } from "../i18n/dashboard.js";
import { App } from "./App.js";

function buildStatus(): DashboardStatus {
  return {
    pluginId: "claw-guard",
    pluginName: "Claw Guard",
    version: "0.0.1",
    generatedAt: "2026-03-14T00:00:00.000Z",
    config: {
      enabled: true,
      mode: "enforce",
      installInterception: true,
      intelUploadEnabled: true,
      intelFailClosed: false,
      notificationsDefaultLocale: "en-US",
      autoUpgrade: {
        enabled: false,
        dailyTime: "03:30",
      },
      pause: {
        active: false,
        killChildren: true,
        killScope: "managed",
        killGraceMs: 3000,
      },
    },
    runtime: {
      paused: false,
      logPath: "/tmp/audit.jsonl",
      snapshotPath: "/tmp/pause-snapshot.json",
      snapshot: {
        exists: true,
        valid: true,
        savedAt: "2026-03-14T00:00:00.000Z",
      },
      modelAdapterReady: true,
      modelProvider: "openai",
      lastAction: "resume",
      lastActionAt: "2026-03-14T00:00:00.000Z",
      lastSignal: "emit",
      lastSignalDispatch: "emit",
    },
    hooks: {
      recent: [{ ts: "2026-03-14T00:00:00.000Z", hook: "before_tool_call", status: "ok", detail: "allowed" }],
    },
    audit: {
      summary: {
        total: 3,
        blocked: 1,
        warned: 1,
        observed: 1,
        uploaded: 0,
        byKind: {},
      },
      recent: [{ kind: "observed" }],
    },
    dashboard: {
      latestAction: { kind: "security-scan", at: "2026-03-14T00:00:00.000Z", result: { ok: true } },
      latestScans: {
        config: { ok: true, count: 2 },
        exposure: { ok: false, count: 1 },
      },
    },
  };
}

function createBootstrap(): DashboardBootstrapData {
  return {
    statusApiPath: "/clawguard/api/status",
    actionApiPath: "/clawguard/api/action",
    messages: getDashboardMessages("en-US"),
  };
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("dashboard App", () => {
  it("loads and renders dashboard status", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(buildStatus()), { status: 200 }));
    const root = document.createElement("div");
    document.body.append(root);

    await act(async () => {
      render(<App bootstrap={createBootstrap()} fetchImpl={fetchImpl as typeof fetch} />, root);
    });
    await flush();

    expect(fetchImpl).toHaveBeenCalledWith(
      "/clawguard/api/status",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(document.body.textContent).toContain("Claw Guard");
    expect(document.body.textContent).toContain("openai");
    expect(document.body.textContent).toContain("3");
  });

  it("posts dashboard actions and refreshes status", async () => {
    const status = buildStatus();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }));
    const root = document.createElement("div");
    document.body.append(root);

    await act(async () => {
      render(<App bootstrap={createBootstrap()} fetchImpl={fetchImpl as typeof fetch} />, root);
    });
    await flush();

    const commandsButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Command Center",
    );
    await act(async () => {
      commandsButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const pauseButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Pause",
    );
    await act(async () => {
      pauseButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush();

    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      "/clawguard/api/action/pause",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("submits settings payload from the settings view", async () => {
    const status = buildStatus();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(status), { status: 200 }));
    const root = document.createElement("div");
    document.body.append(root);

    await act(async () => {
      render(<App bootstrap={createBootstrap()} fetchImpl={fetchImpl as typeof fetch} />, root);
    });
    await flush();

    const settingsNav = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Protection Settings",
    );
    await act(async () => {
      settingsNav?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

    const modeSelect = document.getElementById("settings-mode") as HTMLSelectElement;
    const localeInput = document.getElementById("settings-default-locale") as HTMLSelectElement;
    const installCheckbox = document.getElementById("settings-install-interception") as HTMLInputElement;
    const graceInput = document.getElementById("settings-kill-grace") as HTMLInputElement;
    const form = document.querySelector("form");

    await act(async () => {
      modeSelect.value = "standard";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      localeInput.value = "zh-CN";
      localeInput.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      installCheckbox.click();
    });
    await act(async () => {
      graceInput.value = "4500";
      graceInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await flush();
    await act(async () => {
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();

    const settingsCall = fetchImpl.mock.calls[1];
    expect(settingsCall?.[0]).toBe("/clawguard/api/action/settings");
    expect(settingsCall?.[1]).toEqual(
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      }),
    );

    const payload = JSON.parse(String(settingsCall?.[1]?.body)) as {
      mode: string;
      notifications: { defaultLocale: string };
      intercept: { installOperations: boolean };
      pause: { killGraceMs: number };
    };
    expect(payload.mode).toBe("standard");
    expect(payload.notifications.defaultLocale).toBe("zh-CN");
    expect(payload.intercept.installOperations).toBe(false);
    expect(payload.pause.killGraceMs).toBe(4500);
  });
});
