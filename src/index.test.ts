import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  OpenClawPluginApi,
  OpenClawPluginCommandDefinition,
  OpenClawPluginHttpRouteParams,
  OpenClawPluginService,
  OpenClawPluginServiceContext,
} from "./openclaw.js";

const { launchOpenClawUninstall, launchOpenClawUpgrade, auditWrite, checkForOpenClawUpdate, readFileMock } = vi.hoisted(() => ({
  launchOpenClawUninstall: vi.fn(async () => ({
    ok: true,
    message: "卸载脚本已启动",
  })),
  launchOpenClawUpgrade: vi.fn(async () => ({
    ok: true,
    target: "latest",
    message: "升级脚本已启动",
  })),
  auditWrite: vi.fn(async () => undefined),
  checkForOpenClawUpdate: vi.fn(
    async (): Promise<{
      ok: boolean;
      available: boolean;
      latestVersion: string | null;
      installKind: "package" | "git" | "unknown";
      channel: string | null;
      error?: string;
    }> => ({
      ok: true,
      available: false,
      latestVersion: null,
      installKind: "package",
      channel: "stable",
    }),
  ),
  readFileMock: vi.fn(async () => ""),
}));

vi.mock("node:fs/promises", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...actual,
    readFile: readFileMock,
  };
});

vi.mock("./commands/uninstall.js", async () => {
  const actual = await vi.importActual<typeof import("./commands/uninstall.js")>("./commands/uninstall.js");
  return {
    ...actual,
    launchOpenClawUninstall,
  };
});

vi.mock("./commands/upgrade.js", async () => {
  const actual = await vi.importActual<typeof import("./commands/upgrade.js")>("./commands/upgrade.js");
  return {
    ...actual,
    launchOpenClawUpgrade,
  };
});

vi.mock("./audit/file-writer.js", () => ({
  createFileAuditWriter: () => ({
    write: auditWrite,
  }),
}));

vi.mock("./commands/auto-upgrade-check.js", () => ({
  checkForOpenClawUpdate,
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
import { resetUpgradeConfirmationState } from "./commands/upgrade.js";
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
  const routeMap = new Map<string, OpenClawPluginHttpRouteParams>();
  const serviceMap = new Map<string, OpenClawPluginService>();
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
    registerHttpRoute(route) {
      routeMap.set(route.path, route);
    },
    registerService(service) {
      serviceMap.set(service.id, service);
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
    routeMap,
    serviceMap,
    runHook,
    getCurrentConfig: () => structuredClone(currentConfig),
    startService: async (id: string) => {
      const service = serviceMap.get(id);
      if (!service) {
        throw new Error(`missing service ${id}`);
      }
      const ctx: OpenClawPluginServiceContext = {
        config: structuredClone(currentConfig),
        stateDir,
        logger: api.logger,
      };
      await service.start(ctx);
    },
    stopService: async (id: string) => {
      const service = serviceMap.get(id);
      if (!service?.stop) {
        return;
      }
      const ctx: OpenClawPluginServiceContext = {
        config: structuredClone(currentConfig),
        stateDir,
        logger: api.logger,
      };
      await service.stop(ctx);
    },
  };
}

function createMockResponse() {
  let body = "";
  const headers = new Map<string, string>();
  return {
    res: {
      statusCode: 0,
      setHeader(name: string, value: string) {
        headers.set(name.toLowerCase(), value);
      },
      end(chunk?: string) {
        body = chunk ?? "";
      },
    },
    getBody: () => body,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  };
}

describe("clawGuardPlugin uninstall command", () => {
  beforeEach(() => {
    resetUninstallConfirmationState();
    resetUpgradeConfirmationState();
    launchOpenClawUninstall.mockClear();
    launchOpenClawUpgrade.mockClear();
    auditWrite.mockClear();
    readFileMock.mockReset();
    readFileMock.mockResolvedValue("");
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

  it("writes structured audit entries on plugin load", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(auditWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        hookDecision: expect.objectContaining({
          kind: "observed",
          detail: "plugin_loaded",
        }),
      }),
    );
    expect(auditWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        event: { kind: "command", command: "plugin_loaded" },
      }),
    );
  });

  it("registers dashboard prototype routes and serves plugin html", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const pageRoute = harness.routeMap.get("/clawguard");
    const assetRoute = harness.routeMap.get("/clawguard/assets");
    const statusRoute = harness.routeMap.get("/clawguard/api/status");
    const actionRoute = harness.routeMap.get("/clawguard/api/action");

    expect(pageRoute?.auth).toBe("gateway");
    expect(assetRoute?.auth).toBe("gateway");
    expect(assetRoute?.match).toBe("prefix");
    expect(statusRoute?.auth).toBe("gateway");
    expect(actionRoute?.auth).toBe("gateway");
    expect(actionRoute?.match).toBe("prefix");

    const response = createMockResponse();
    const handled = await pageRoute?.handler(
      { method: "GET", url: "/clawguard" },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getHeader("content-type")).toContain("text/html");
    expect(response.getBody()).toContain("Claw Guard");
    expect(response.getBody()).toContain("Bitslab");
    expect(response.getBody()).toContain("/clawguard/api/status");
    expect(response.getBody()).toContain("/clawguard/api/action");
    expect(response.getBody()).toContain('id="clawguard-bootstrap"');
    expect(response.getBody()).toContain("/clawguard/assets/dashboard.js");
    expect(response.getBody()).toContain("/clawguard/assets/dashboard.css");
    expect(response.getBody()).toContain('id="clawguard-root"');
  });

  it("serves dashboard status json with runtime state", async () => {
    readFileMock.mockResolvedValue(
      [
        JSON.stringify({
          ts: "2026-03-14T00:00:00.000Z",
          hookDecision: { kind: "block_tool", hook: "before_tool_call" },
        }),
      ].join("\n"),
    );
    const harness = await createHarness({
      pluginConfig: {
        enabled: true,
        mode: "enforce",
        intercept: { installOperations: true },
        intel: { uploadEnabled: true, failClosed: false },
        pause: { active: true },
      },
    });
    clawGuardPlugin.register(harness.api);

    const statusRoute = harness.routeMap.get("/clawguard/api/status");
    const response = createMockResponse();
    const handled = await statusRoute?.handler(
      { method: "GET", url: "/clawguard/api/status" },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getHeader("content-type")).toContain("application/json");

    const payload = JSON.parse(response.getBody()) as {
      pluginId: string;
      runtime: { paused: boolean };
      config: { mode: string };
      audit: { summary: { blocked: number; total: number } };
    };

    expect(payload.pluginId).toBe("claw-guard");
    expect(payload.runtime.paused).toBe(true);
    expect(payload.config.mode).toBe("enforce");
    expect(payload.audit.summary.blocked).toBe(1);
    expect(payload.audit.summary.total).toBe(1);
  });

  it("localizes the dashboard html from accept-language", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const pageRoute = harness.routeMap.get("/clawguard");
    const response = createMockResponse();
    const handled = await pageRoute?.handler(
      {
        method: "GET",
        url: "/clawguard",
        headers: { "accept-language": "zh-CN,zh;q=0.9,en;q=0.8" },
      },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getBody()).toContain("安全控制台");
    expect(response.getBody()).toContain("由 Bitslab 开发");
  });

  it("prefers lang query over accept-language for dashboard html", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const pageRoute = harness.routeMap.get("/clawguard");
    const response = createMockResponse();
    const handled = await pageRoute?.handler(
      {
        method: "GET",
        url: "/clawguard?lang=en-US",
        headers: { "accept-language": "zh-CN,zh;q=0.9" },
      },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getBody()).toContain("Claw Guard");
    expect(response.getBody()).toContain('"locale":"en-US"');
  });

  it("renders ja-JP dashboard copy instead of falling back to english", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const pageRoute = harness.routeMap.get("/clawguard");
    const response = createMockResponse();
    const handled = await pageRoute?.handler(
      {
        method: "GET",
        url: "/clawguard?lang=ja-JP",
      },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getBody()).toContain("Developed by Bitslab");
    expect(response.getBody()).toContain("表示言語");
    expect(response.getBody()).toContain('"locale":"ja-JP"');
  });

  it("serves dashboard assets from the plugin asset route", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const assetRoute = harness.routeMap.get("/clawguard/assets");
    const response = createMockResponse();
    const handled = await assetRoute?.handler(
      { method: "GET", url: "/clawguard/assets/dashboard.js" },
      response.res,
    );

    expect(handled).toBe(true);
    expect(response.res.statusCode).toBe(200);
    expect(response.getHeader("content-type")).toContain("application/javascript");
    expect(response.getBody()).toContain("clawguard-root");
  });

  it("runs dashboard actions through the action api and exposes latest results in status", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const actionRoute = harness.routeMap.get("/clawguard/api/action");
    const actionResponse = createMockResponse();
    const actionHandled = await actionRoute?.handler(
      { method: "POST", url: "/clawguard/api/action/config-scan" },
      actionResponse.res,
    );

    expect(actionHandled).toBe(true);
    expect(actionResponse.res.statusCode).toBe(200);

    const statusRoute = harness.routeMap.get("/clawguard/api/status");
    const statusResponse = createMockResponse();
    await statusRoute?.handler({ method: "GET", url: "/clawguard/api/status" }, statusResponse.res);

    const payload = JSON.parse(statusResponse.getBody()) as {
      dashboard: {
        latestAction: { kind: string } | null;
        latestScans: { config: Record<string, unknown> | null };
      };
    };

    expect(payload.dashboard.latestAction?.kind).toBe("config-scan");
    expect(payload.dashboard.latestScans.config).not.toBeNull();
  });

  it("saves dashboard settings back into claw-guard plugin config", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const actionRoute = harness.routeMap.get("/clawguard/api/action");
    const actionResponse = createMockResponse();
    const handled = await actionRoute?.handler(
      {
        method: "POST",
        url: "/clawguard/api/action/settings",
        body: JSON.stringify({
          enabled: true,
          mode: "audit",
          notifications: { defaultLocale: "zh-CN" },
          intercept: { installOperations: false },
          intel: { uploadEnabled: false, failClosed: true },
          autoUpgrade: { enabled: true, dailyTime: "03:30" },
          pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 4500 },
        }),
      },
      actionResponse.res,
    );

    expect(handled).toBe(true);
    expect(actionResponse.res.statusCode).toBe(200);

    const savedConfig = harness.getCurrentConfig() as {
      plugins: {
        entries: {
          "claw-guard": {
            config: {
              enabled: boolean;
              mode: string;
              notifications: { defaultLocale: string };
              intercept: { installOperations: boolean };
              intel: { uploadEnabled: boolean; failClosed: boolean };
              autoUpgrade: { enabled: boolean; dailyTime: string };
              pause: { active: boolean; killChildren: boolean; killScope: string; killGraceMs: number };
            };
          };
        };
      };
    };

    expect(savedConfig.plugins.entries["claw-guard"].config).toMatchObject({
      enabled: true,
      mode: "audit",
      notifications: { defaultLocale: "zh-CN" },
      intercept: { installOperations: false },
      intel: { uploadEnabled: false, failClosed: true },
      autoUpgrade: { enabled: true, dailyTime: "03:30" },
      pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 4500 },
    });
  });

  it("returns structured audit tail and block stats", async () => {
    readFileMock.mockResolvedValue(
      [
        JSON.stringify({
          ts: "2026-03-13T00:00:00.000Z",
          hookDecision: { kind: "remote_block", detail: "exec: rm -rf /", reasons: ["blocked:destructive_delete"] },
        }),
        JSON.stringify({
          ts: "2026-03-13T00:00:01.000Z",
          hookDecision: { kind: "remote_warn", detail: "command: openclaw plugins install", reasons: ["flagged:plugin_install"] },
        }),
      ].join("\n"),
    );
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const tailCommand = harness.commandMap.get("sec_audit_tail");
    const statsCommand = harness.commandMap.get("sec_block_stats");

    await expect(tailCommand?.handler({ args: "2" })).resolves.toEqual({
      text: expect.stringContaining('"count": 2'),
    });
    await expect(statsCommand?.handler({ args: "10" })).resolves.toEqual({
      text: expect.stringContaining('"blocked": 1'),
    });
  });
});

describe("clawGuardPlugin upgrade command", () => {
  beforeEach(() => {
    resetUpgradeConfirmationState();
    launchOpenClawUpgrade.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("registers upgrade and exposes it in help", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.get("sec_claw_upgrade")?.requireAuth).toBe(true);

    const helpCommand = harness.commandMap.get("help_sec");
    expect(helpCommand).toBeDefined();
    expect(readTextResult(helpCommand?.handler({}))).toContain("/sec_claw_upgrade");
  });

  it("requires confirmation before delegating upgrade to the launcher", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const upgradeCommand = harness.commandMap.get("sec_claw_upgrade");
    expect(upgradeCommand).toBeDefined();

    const first = await upgradeCommand?.handler({});
    const firstText = readTextResult(first);
    expect(firstText).toContain("/sec_claw_upgrade confirm ");
    expect(launchOpenClawUpgrade).not.toHaveBeenCalled();

    const token = String(firstText.match(/\/sec_claw_upgrade confirm (\S+)/)?.[1]);
    const second = await upgradeCommand?.handler({ args: `confirm ${token}` });

    expect(launchOpenClawUpgrade).toHaveBeenCalledWith({
      logger: harness.api.logger,
      configPath: expect.stringContaining("openclaw.json"),
      target: "latest",
    });
    expect(second).toEqual({ text: "升级脚本已启动" });
  });
});

describe("clawGuardPlugin auto upgrade command", () => {
  beforeEach(() => {
    launchOpenClawUpgrade.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("registers auto upgrade command and exposes it in help", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.get("sec_auto_upgrade")?.requireAuth).toBe(true);
    expect(harness.serviceMap.has("claw-guard-auto-upgrade")).toBe(true);
    expect(readTextResult(harness.commandMap.get("help_sec")?.handler({}))).toContain("/sec_auto_upgrade on <HH:mm>");
  });

  it("enables daily auto upgrade time via command", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_auto_upgrade");
    expect(command).toBeDefined();

    const response = await command?.handler({ args: "on 03:30" });
    const text = readTextResult(response);
    expect(text).toContain('"enabled": true');
    expect(text).toContain('"dailyTime": "03:30"');

    const savedConfig = harness.getCurrentConfig() as {
      plugins: { entries: { "claw-guard": { config: { autoUpgrade: { enabled: boolean; dailyTime: string } } } } };
    };
    expect(savedConfig.plugins.entries["claw-guard"].config.autoUpgrade).toEqual({
      enabled: true,
      dailyTime: "03:30",
    });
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

    await expect(
      harness.runHook("before_tool_call", { toolName: "read", params: { path: "/tmp/a" } }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard paused: tool calls are blocked",
    });
    await expect(
      harness.runHook("message_received", { from: "u1", content: "hello world" }),
    ).rejects.toThrow(/paused: incoming messages are blocked/);
    await expect(
      harness.runHook("message_received", { from: "u1", content: "/sec_resume" }),
    ).resolves.toBeUndefined();
    await expect(
      harness.runHook("message_received", { from: "u1", content: "/sec_pause_status" }),
    ).resolves.toBeUndefined();
    await expect(
      harness.runHook("message_received", { from: "u1", content: "/sec_claw_upgrade" }),
    ).resolves.toBeUndefined();
  });
});
