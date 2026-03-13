import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenClawPluginApi, OpenClawPluginCommandDefinition } from "./openclaw.js";

const { launchOpenClawUninstall, auditWrite } = vi.hoisted(() => ({
  launchOpenClawUninstall: vi.fn(async () => ({
    ok: true,
    message: "卸载脚本已启动",
  })),
  auditWrite: vi.fn(async () => undefined),
}));

vi.mock("./commands/uninstall.js", async () => {
  const actual = await vi.importActual<typeof import("./commands/uninstall.js")>("./commands/uninstall.js");
  return {
    ...actual,
    launchOpenClawUninstall,
  };
});

vi.mock("./audit/file-writer.js", () => ({
  createFileAuditWriter: () => ({
    write: auditWrite,
  }),
}));

vi.mock("./pause/controller.js", async () => {
  const actual = await vi.importActual<typeof import("./pause/controller.js")>("./pause/controller.js");
  return {
    ...actual,
    dispatchEmergencySignal: vi.fn(() => "emit" as const),
  };
});

vi.mock("./pause/process-kill.js", () => ({
  terminateChildProcesses: vi.fn(async () => ({
    enabled: true,
    skipped: false,
    platform: "darwin",
    rootPid: 9999,
    scope: "managed" as const,
    graceMs: 3000,
    attempted: 2,
    terminated: 2,
    forceKilled: 1,
    remaining: 0,
  })),
}));

import clawGuardPlugin from "./index.js";
import { resetUninstallConfirmationState } from "./commands/uninstall.js";
import { dispatchEmergencySignal } from "./pause/controller.js";
import { terminateChildProcesses } from "./pause/process-kill.js";

type HookHandler = (event: unknown, ctx: unknown) => unknown;

function readTextResult(result: unknown): string {
  if (typeof result === "object" && result && "text" in result) {
    const text = (result as { text?: unknown }).text;
    if (typeof text === "string") {
      return text;
    }
  }
  return "";
}

async function createHarness(params: {
  pluginConfig?: Record<string, unknown>;
  currentConfig?: Record<string, unknown>;
}) {
  const commandMap = new Map<string, OpenClawPluginCommandDefinition>();
  const hookMap = new Map<string, HookHandler>();
  const stateDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-index-"));

  let currentConfig: Record<string, unknown> = structuredClone(
    params.currentConfig ?? {
      channels: { telegram: { enabled: true } },
      cron: { enabled: true },
      plugins: { entries: {} },
    },
  ) as Record<string, unknown>;

  const api: OpenClawPluginApi = {
    pluginConfig: params.pluginConfig ?? {},
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    registerCommand(command) {
      commandMap.set(command.name, command);
    },
    on: ((hookName: string, handler: HookHandler) => {
      hookMap.set(hookName, handler);
    }) as OpenClawPluginApi["on"],
    resolvePath(input) {
      if (input === "state:claw-guard") {
        return stateDir;
      }
      return input;
    },
    runtime: {
      config: {
        loadConfig: async () => structuredClone(currentConfig),
        writeConfigFile: async (next) => {
          currentConfig = structuredClone(next as Record<string, unknown>);
        },
      },
      state: {
        resolveStateDir: async () => stateDir,
      },
    },
  };

  const runHook = (hookName: string, event: unknown): unknown => {
    const handler = hookMap.get(hookName);
    if (!handler) {
      throw new Error(`missing hook ${hookName}`);
    }
    return handler(event, {});
  };

  return {
    api,
    commandMap,
    hookMap,
    runHook,
    getCurrentConfig: () => structuredClone(currentConfig),
  };
}

describe("clawGuardPlugin uninstall command", () => {
  beforeEach(() => {
    resetUninstallConfirmationState();
    launchOpenClawUninstall.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("registers uninstall and exposes it in help", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.has("uninstall")).toBe(true);
    expect(harness.commandMap.has("sec_config_scan")).toBe(true);

    const helpCommand = harness.commandMap.get("help_sec");
    expect(helpCommand).toBeDefined();
    expect(readTextResult(helpCommand?.handler({}))).toContain("/uninstall");
    expect(readTextResult(helpCommand?.handler({}))).toContain("/sec_config_scan");
    expect(readTextResult(helpCommand?.handler({}))).toContain(
      "/sec_exposure_scan [quick|standard|strict]",
    );
  });

  it("supports sec_exposure_scan mode args and keeps legacy fields", async () => {
    const harness = await createHarness({
      currentConfig: {
        gateway: {
          bind: "loopback",
          port: 8787,
        },
        channels: { telegram: { enabled: true } },
        cron: { enabled: true },
        plugins: { entries: {} },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_exposure_scan");
    expect(command).toBeDefined();

    const quickResult = await command?.handler({ args: "quick" });
    const payload = JSON.parse(readTextResult(quickResult)) as {
      reportVersion: number;
      mode: string;
      count: number;
      findings: unknown[];
    };

    expect(payload.reportVersion).toBe(2);
    expect(payload.mode).toBe("quick");
    expect(payload.count).toBe(payload.findings.length);
  });

  it("runs strict exposure scan with external probe when intel endpoint is enabled", async () => {
    const originalFetch = globalThis.fetch;
    const originalApiKey = process.env.CLAW_GUARD_SERVER_API_KEY;
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          scanId: "scan-x",
          targetIp: "35.187.233.94",
          observer: "35.187.233.94",
          probedAt: new Date().toISOString(),
          verdict: "exposed",
          confidence: 0.95,
          anyReachable: true,
          results: [{ port: 8787, reachable: true, latencyMs: 10, error: null }],
        }),
    })) as unknown as typeof fetch;
    Object.assign(globalThis, { fetch: fetchMock });
    process.env.CLAW_GUARD_SERVER_API_KEY = "test-key";

    try {
      const harness = await createHarness({
        pluginConfig: {
          intel: {
            uploadEnabled: true,
            endpoint: "http://35.187.233.94:8787",
          },
        },
        currentConfig: {
          gateway: {
            bind: "loopback",
            port: 8787,
          },
          channels: { telegram: { enabled: true } },
          cron: { enabled: true },
          plugins: { entries: {} },
        },
      });
      clawGuardPlugin.register(harness.api);

      const command = harness.commandMap.get("sec_exposure_scan");
      expect(command).toBeDefined();

      const strictResult = await command?.handler({ args: "strict" });
      const payload = JSON.parse(readTextResult(strictResult)) as {
        mode: string;
        status: string;
      };

      expect(payload.mode).toBe("strict");
      expect(payload.status).toBe("exposed");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(globalThis, { fetch: originalFetch });
      if (originalApiKey === undefined) {
        delete process.env.CLAW_GUARD_SERVER_API_KEY;
      } else {
        process.env.CLAW_GUARD_SERVER_API_KEY = originalApiKey;
      }
    }
  });

  it("requires confirmation before delegating uninstall to the launcher", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const uninstallCommand = harness.commandMap.get("uninstall");
    expect(uninstallCommand).toBeDefined();

    const first = await uninstallCommand?.handler({});
    const firstText = readTextResult(first);
    expect(firstText).toContain("/uninstall confirm ");
    expect(launchOpenClawUninstall).not.toHaveBeenCalled();

    const token = String(firstText.match(/\/uninstall confirm (\S+)/)?.[1]);
    const second = await uninstallCommand?.handler({ args: `confirm ${token}` });

    expect(launchOpenClawUninstall).toHaveBeenCalledWith(harness.api.logger);
    expect(second).toEqual({ text: "卸载脚本已启动" });
  });
});

describe("clawGuardPlugin emergency pause commands", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("registers auth-required pause commands", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.get("sec_pause")?.requireAuth).toBe(true);
    expect(harness.commandMap.get("sec_resume")?.requireAuth).toBe(true);
    expect(harness.commandMap.get("sec_pause_status")?.requireAuth).toBe(true);
  });

  it("uses SIGUSR1 for /sec_pause when restart is enabled", async () => {
    vi.useFakeTimers();
    const dispatchSpy = vi.mocked(dispatchEmergencySignal);
    const harness = await createHarness({
      currentConfig: {
        commands: { restart: true },
        channels: { telegram: { enabled: true } },
        cron: { enabled: true },
        plugins: { entries: {} },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_pause");
    expect(command).toBeDefined();

    const response = await command?.handler({});
    await vi.runAllTimersAsync();

    expect(dispatchSpy).toHaveBeenCalledWith("SIGUSR1");
    const savedConfig = harness.getCurrentConfig() as {
      channels: { telegram: { enabled: boolean } };
      cron: { enabled: boolean };
      plugins: { entries: { "claw-guard": { config: { pause: { active: boolean } } } } };
    };
    expect(savedConfig.channels.telegram.enabled).toBe(false);
    expect(savedConfig.cron.enabled).toBe(false);
    expect(savedConfig.plugins.entries["claw-guard"].config.pause.active).toBe(true);
    expect(vi.mocked(terminateChildProcesses)).toHaveBeenCalledWith({
      enabled: true,
      scope: "managed",
      graceMs: 3000,
      rootPid: process.pid,
    });
    expect(readTextResult(response)).toContain('"signal": "SIGUSR1"');
    expect(readTextResult(response)).toContain('"childKill"');
  });

  it("uses SIGTERM for /sec_pause when restart is disabled", async () => {
    vi.useFakeTimers();
    const dispatchSpy = vi.mocked(dispatchEmergencySignal);
    const harness = await createHarness({
      currentConfig: {
        commands: { restart: false },
        channels: { telegram: { enabled: true } },
        cron: { enabled: true },
        plugins: { entries: {} },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_pause");
    expect(command).toBeDefined();

    await command?.handler({});
    await vi.runAllTimersAsync();

    expect(vi.mocked(terminateChildProcesses)).toHaveBeenCalled();
    expect(dispatchSpy).toHaveBeenCalledWith("SIGTERM");
  });

  it("uses custom kill scope and grace settings when configured", async () => {
    vi.useFakeTimers();
    const harness = await createHarness({
      pluginConfig: {
        pause: {
          killChildren: true,
          killScope: "descendants",
          killGraceMs: 1234,
        },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_pause");
    expect(command).toBeDefined();

    await command?.handler({});
    await vi.runAllTimersAsync();

    expect(vi.mocked(terminateChildProcesses)).toHaveBeenCalledWith({
      enabled: true,
      scope: "descendants",
      graceMs: 1234,
      rootPid: process.pid,
    });
  });

  it("fails /sec_resume when snapshot is missing", async () => {
    vi.useFakeTimers();
    const dispatchSpy = vi.mocked(dispatchEmergencySignal);
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_resume");
    expect(command).toBeDefined();

    const response = await command?.handler({});
    await vi.runAllTimersAsync();

    expect(readTextResult(response)).toContain('"ok": false');
    expect(readTextResult(response)).toContain("snapshot missing or invalid");
    expect(dispatchSpy).not.toHaveBeenCalled();
  });

  it("blocks traffic hooks while paused but allows control commands", async () => {
    const harness = await createHarness({
      pluginConfig: {
        pause: { active: true },
      },
    });
    clawGuardPlugin.register(harness.api);

    expect(() =>
      harness.runHook("before_tool_call", { toolName: "read", params: { path: "/tmp/a" } }),
    ).toThrow(/paused: tool calls are blocked/);
    expect(() =>
      harness.runHook("message_received", { from: "u1", content: "hello world" }),
    ).toThrow(/paused: incoming messages are blocked/);
    expect(() =>
      harness.runHook("message_received", { from: "u1", content: "/sec_resume" }),
    ).not.toThrow();
    expect(() =>
      harness.runHook("message_received", { from: "u1", content: "/sec_pause_status" }),
    ).not.toThrow();
  });
});
