import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  OpenClawPluginLogger,
  OpenClawPluginApi,
  OpenClawPluginCommandDefinition,
  OpenClawPluginHttpRouteParams,
  OpenClawPluginService,
  OpenClawPluginServiceContext,
} from "./openclaw.js";
import type { OpenClawUninstallLaunchResult } from "./commands/uninstall.js";
import type { SupportedLocale } from "./i18n/types.js";

const { launchOpenClawUninstall, launchOpenClawUpgrade, auditWrite, checkForOpenClawUpdate, readFileMock } = vi.hoisted(() => ({
  launchOpenClawUninstall: vi.fn(async (_logger: OpenClawPluginLogger, _locale: SupportedLocale): Promise<OpenClawUninstallLaunchResult> => ({
    ok: true,
    mode: "launch_started" as const,
    logPath: "/tmp/openclaw-uninstall.log",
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
  readFileMock: vi.fn(async (..._args: unknown[]) => ""),
}));

vi.mock("node:fs/promises", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...actual,
    readFile: (...args: Parameters<typeof actual.readFile>) => {
      if (readFileMock.getMockImplementation()) {
        return readFileMock(...args);
      }
      return actual.readFile(...args);
    },
  };
});

vi.mock("./commands/uninstall.js", async () => {
  const actual = await vi.importActual<typeof import("./commands/uninstall.js")>("./commands/uninstall.js");
  launchOpenClawUninstall.mockImplementation(async (_logger: OpenClawPluginLogger, locale: SupportedLocale = "zh-CN") => ({
    ok: true,
    mode: "launch_started" as const,
    logPath: locale === "en-US" ? "/tmp/openclaw-uninstall-en.log" : "/tmp/openclaw-uninstall-zh.log",
  }));
  return {
    ...actual,
    launchOpenClawUninstall,
  };
});

vi.mock("./commands/upgrade.js", async () => {
  const actual = await vi.importActual<typeof import("./commands/upgrade.js")>("./commands/upgrade.js");
  launchOpenClawUpgrade.mockImplementation(async (options?: { locale?: string }) => ({
    ok: true,
    target: "latest",
    message: options?.locale === "en-US" ? "Upgrade started" : "升级脚本已启动",
  }));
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
  const sessionStorePath = path.join(stateDir, "sessions.json");
  const sendMessageTelegram = vi.fn(async () => ({ messageId: "m1", chatId: "telegram:chat:-1001" }));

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
      channel: {
        session: {
          resolveStorePath: vi.fn((store?: string) => store ?? sessionStorePath),
        },
        telegram: {
          sendMessageTelegram,
        },
      },
    },
  };

  const runHook = (hookName: string, event: unknown, ctx: unknown = {}): unknown => {
    const handler = hookMap.get(hookName);
    if (!handler) {
      throw new Error(`missing hook ${hookName}`);
    }
    return handler(event, ctx);
  };

  return {
    api,
    commandMap,
    hookMap,
    routeMap,
    serviceMap,
    runHook,
    sendMessageTelegram,
    getCurrentConfig: () => structuredClone(currentConfig),
    getStateDir: () => stateDir,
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
    expect(harness.commandMap.has("sec_scan")).toBe(true);

    const helpCommand = harness.commandMap.get("sec_help");
    expect(helpCommand).toBeDefined();
    expect(readTextResult(helpCommand?.handler({}))).toContain("/uninstall");
    expect(readTextResult(helpCommand?.handler({}))).toContain("/sec_scan");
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

    expect(launchOpenClawUninstall).toHaveBeenCalledWith(harness.api.logger, "en-US");
    expect(readTextResult(second)).toContain("Uninstall started in the background");
  });

  it("localizes uninstall command prompts using the saved locale", async () => {
    const harness = await createHarness({
      pluginConfig: {
        notifications: { defaultLocale: "zh-CN" },
      },
    });
    clawGuardPlugin.register(harness.api);

    const uninstallCommand = harness.commandMap.get("uninstall");
    const first = await uninstallCommand?.handler({});
    const firstText = readTextResult(first);

    expect(firstText).toContain("危险操作");
    expect(firstText).toContain("/uninstall confirm ");

    const token = String(firstText.match(/\/uninstall confirm (\S+)/)?.[1]);
    const second = await uninstallCommand?.handler({ args: `confirm ${token}` });

    expect(launchOpenClawUninstall).toHaveBeenCalledWith(harness.api.logger, "zh-CN");
    expect(readTextResult(second)).toContain("卸载任务已在后台启动");
  });

  it("writes structured audit entries on plugin load", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(auditWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "hook_decision",
        hookDecision: expect.objectContaining({
          kind: "observed",
          detail: "plugin_loaded",
        }),
      }),
    );
    expect(auditWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "local_verdict",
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
          type: "hook_decision",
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
      { method: "POST", url: "/clawguard/api/action/security-scan" },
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

    expect(payload.dashboard.latestAction?.kind).toBe("security-scan");
    expect(payload.dashboard.latestScans.config).not.toBeNull();
  });

  it("saves dashboard settings into plugin state without touching openclaw config", async () => {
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
          mode: "standard",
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
          "claw-guard"?: {
            config?: Record<string, unknown>;
          };
        };
      };
    };

    expect(savedConfig.plugins.entries["claw-guard"]?.config).toBeUndefined();

    const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    const savedLocale = JSON.parse(
      await actualFs.readFile(path.join(harness.getStateDir(), "notification-locale.json"), "utf8"),
    ) as {
      defaultLocale: string | null;
    };
    expect(savedLocale.defaultLocale).toBe("zh-CN");

    const savedMutableConfig = JSON.parse(
      await actualFs.readFile(path.join(harness.getStateDir(), "mutable-config.json"), "utf8"),
    ) as {
      enabled: boolean;
      mode: string;
      intercept: { installOperations: boolean };
      intel: { uploadEnabled: boolean; failClosed: boolean };
      autoUpgrade: { enabled: boolean; dailyTime: string | null };
      pause: { active: boolean; killChildren: boolean; killScope: string; killGraceMs: number };
    };
    expect(savedMutableConfig).toMatchObject({
      enabled: true,
      mode: "standard",
      intercept: { installOperations: false },
      intel: { uploadEnabled: false, failClosed: true },
      autoUpgrade: { enabled: true, dailyTime: "03:30" },
      pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 4500 },
    });
  });

  it("formats localized block stats", async () => {
    readFileMock.mockResolvedValue(
      [
        JSON.stringify({
          ts: "2026-03-13T00:00:00.000Z",
          type: "hook_decision",
          hookDecision: { kind: "remote_block", detail: "exec: rm -rf /", reasons: ["blocked:destructive_delete"] },
        }),
        JSON.stringify({
          ts: "2026-03-13T00:00:01.000Z",
          type: "hook_decision",
          hookDecision: { kind: "remote_warn", detail: "command: openclaw plugins install", reasons: ["flagged:plugin_install"] },
        }),
      ].join("\n"),
    );
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const statsCommand = harness.commandMap.get("sec_block_stats");
    const text = readTextResult(await statsCommand?.handler({ args: "10" }));

    expect(text).toContain("Claw Guard");
    expect(text).toContain("Block Statistics");
    expect(text).toContain("Blocked: 1");
    expect(text).not.toContain("\"blocked\"");
  });

  it("formats localized block stats using the saved locale", async () => {
    readFileMock.mockResolvedValue(
      [
        JSON.stringify({
          ts: "2026-03-13T00:00:00.000Z",
          type: "hook_decision",
          hookDecision: { kind: "remote_block", detail: "exec: rm -rf /", reasons: ["blocked:destructive_delete"] },
        }),
      ].join("\n"),
    );
    const harness = await createHarness({
      pluginConfig: {
        notifications: { defaultLocale: "zh-CN" },
      },
    });
    clawGuardPlugin.register(harness.api);

    const statsCommand = harness.commandMap.get("sec_block_stats");
    const text = readTextResult(await statsCommand?.handler({ args: "10" }));

    expect(text).toContain("Claw Guard");
    expect(text).toContain("拦截统计");
    expect(text).toContain("已拦截: 1");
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

    expect(harness.commandMap.get("sec_openclaw_upgrade")?.requireAuth).toBe(true);

    const helpCommand = harness.commandMap.get("sec_help");
    expect(helpCommand).toBeDefined();
    expect(readTextResult(helpCommand?.handler({}))).toContain("/sec_openclaw_upgrade");
  });

  it("requires confirmation before delegating upgrade to the launcher", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const upgradeCommand = harness.commandMap.get("sec_openclaw_upgrade");
    expect(upgradeCommand).toBeDefined();

    const first = await upgradeCommand?.handler({});
    const firstText = readTextResult(first);
    expect(firstText).toContain("/sec_openclaw_upgrade confirm ");
    expect(launchOpenClawUpgrade).not.toHaveBeenCalled();

    const token = String(firstText.match(/\/sec_openclaw_upgrade confirm (\S+)/)?.[1]);
    const second = await upgradeCommand?.handler({ args: `confirm ${token}` });

    expect(launchOpenClawUpgrade).toHaveBeenCalledWith({
      logger: harness.api.logger,
      configPath: expect.stringContaining("openclaw.json"),
      target: "latest",
      locale: "en-US",
    });
    expect(second).toEqual({ text: "Claw Guard\n\nUpgrade started" });
  });

  it("localizes upgrade command prompts using the saved locale", async () => {
    const harness = await createHarness({
      pluginConfig: {
        notifications: { defaultLocale: "en-US" },
      },
    });
    clawGuardPlugin.register(harness.api);

    const upgradeCommand = harness.commandMap.get("sec_openclaw_upgrade");
    const first = await upgradeCommand?.handler({});
    const firstText = readTextResult(first);

    expect(firstText).toContain("Dangerous action");
    expect(firstText).toContain("/sec_openclaw_upgrade confirm ");
  });
});

describe("clawGuardPlugin auto upgrade command", () => {
  beforeEach(() => {
    launchOpenClawUpgrade.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("does not register the auto upgrade chat command and keeps dashboard settings support", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.get("sec_auto_upgrade")).toBeUndefined();
    expect(harness.commandMap.get("sec_language")?.requireAuth).toBe(true);
    expect(harness.serviceMap.has("claw-guard-auto-upgrade")).toBe(true);
    expect(readTextResult(harness.commandMap.get("sec_help")?.handler({}))).not.toContain("/sec_auto_upgrade");
    expect(readTextResult(harness.commandMap.get("sec_help")?.handler({}))).toContain("/sec_language [auto|locale]");
  });

  it("updates notice language via /sec_language", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_language");
    expect(command).toBeDefined();

    await expect(command?.handler({ args: "zh-CN" })).resolves.toEqual({
      text: "Claw Guard\n\n告警语言：zh-CN\n已保存语言：zh-CN",
    });

    const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    const savedLocale = JSON.parse(
      await actualFs.readFile(path.join(harness.getStateDir(), "notification-locale.json"), "utf8"),
    ) as {
      defaultLocale: string | null;
    };
    expect(savedLocale.defaultLocale).toBe("zh-CN");

    const savedConfig = harness.getCurrentConfig() as {
      plugins: { entries: { "claw-guard"?: { config?: { notifications?: { defaultLocale?: string } } } } };
    };
    expect(savedConfig.plugins.entries["claw-guard"]?.config?.notifications?.defaultLocale).toBeUndefined();

    await expect(command?.handler({ args: "auto" })).resolves.toEqual({
      text: "Claw Guard\n\n告警语言：自动\n已保存语言：auto",
    });

    const savedAuto = JSON.parse(
      await actualFs.readFile(path.join(harness.getStateDir(), "notification-locale.json"), "utf8"),
    ) as {
      defaultLocale: string | null;
    };
    expect(savedAuto.defaultLocale).toBeNull();
  });

  it("applies the updated /sec_language locale to the next warning immediately", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);
    const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    readFileMock.mockImplementation(
      async (...args: unknown[]) => await (actualFs.readFile as (...input: unknown[]) => Promise<string>)(...args),
    );
    await actualFs.writeFile(
      path.join(harness.getStateDir(), "sessions.json"),
      `${JSON.stringify(
        {
          "agent:main": {
            deliveryContext: {
              channel: "telegram",
              to: "telegram:chat:-1001",
              accountId: "default",
            },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const command = harness.commandMap.get("sec_language");
    await expect(command?.handler({ args: "zh" })).resolves.toEqual({
      text: "Claw Guard\n\n告警语言：zh-CN\n已保存语言：zh-CN",
    });

    await expect(
      harness.runHook(
        "before_tool_call",
        { toolName: "browser", params: { action: "open", targetUrl: "http://127.0.0.1:8787/healthz" } },
        { sessionKey: "agent:main" },
      ),
    ).resolves.toBeUndefined();

    expect(harness.sendMessageTelegram).toHaveBeenCalledTimes(1);
    const firstCall = harness.sendMessageTelegram.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(firstCall[1]).toContain("Claw Guard 警告");
    expect(firstCall[1]).toContain("该操作已放行，但被判定为存在风险");
    expect(firstCall[1]).not.toContain("Claw Guard Warning");
  });

  it("formats /sec_scan output using the saved locale", async () => {
    const harness = await createHarness({
      pluginConfig: {
        notifications: { defaultLocale: "zh-CN" },
      },
      currentConfig: {
        gateway: {
          bind: "0.0.0.0",
          auth: {
            mode: "off",
          },
        },
        channels: { telegram: { enabled: true } },
        cron: { enabled: true },
        plugins: { entries: {} },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_scan");
    const result = await command?.handler({});
    const text = readTextResult(result);

    expect(text).toContain("Claw Guard");
    expect(text).toContain("安全扫描结果");
    expect(text).toContain("Gateway 认证已被关闭");
    expect(text).not.toContain("公网暴露");
    expect(text).not.toContain("\"config\"");
  });

  it("formats /sec_scan output in english when the saved locale is en-US", async () => {
    const harness = await createHarness({
      pluginConfig: {
        notifications: { defaultLocale: "en-US" },
      },
      currentConfig: {
        gateway: {
          bind: "0.0.0.0",
          auth: {
            mode: "off",
          },
        },
        channels: { telegram: { enabled: true } },
        cron: { enabled: true },
        plugins: { entries: {} },
      },
    });
    clawGuardPlugin.register(harness.api);

    const command = harness.commandMap.get("sec_scan");
    const result = await command?.handler({});
    const text = readTextResult(result);

    expect(text).toContain("Claw Guard");
    expect(text).toContain("Security Scan");
    expect(text).toContain("Gateway authentication is disabled");
    expect(text).not.toContain("Public Exposure");
    expect(text).not.toContain("\"exposure\"");
  });

});

describe("clawGuardPlugin emergency pause operations", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("does not register chat pause commands", async () => {
    const harness = await createHarness({});
    clawGuardPlugin.register(harness.api);

    expect(harness.commandMap.get("sec_pause")).toBeUndefined();
    expect(harness.commandMap.get("sec_resume")).toBeUndefined();
    expect(harness.commandMap.get("sec_pause_status")).toBeUndefined();
  });

  it("keeps pause and resume available through dashboard actions", async () => {
    vi.useFakeTimers();
    const actualFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    readFileMock.mockImplementation(async (...args: unknown[]) => await (actualFs.readFile as (...input: unknown[]) => Promise<string>)(...args));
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

    const actionRoute = harness.routeMap.get("/clawguard/api/action");
    const pauseResponse = createMockResponse();
    const pauseHandled = await actionRoute?.handler(
      { method: "POST", url: "/clawguard/api/action/pause" },
      pauseResponse.res,
    );
    await vi.runAllTimersAsync();

    expect(pauseHandled).toBe(true);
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
    const pausePayload = JSON.parse(pauseResponse.getBody()) as {
      signal: string;
      childKill: Record<string, unknown>;
    };
    expect(pausePayload.signal).toBe("SIGUSR1");
    expect(pausePayload.childKill).toBeTruthy();

    const resumeResponse = createMockResponse();
    const resumeHandled = await actionRoute?.handler(
      { method: "POST", url: "/clawguard/api/action/resume" },
      resumeResponse.res,
    );
    await vi.runAllTimersAsync();

    expect(resumeHandled).toBe(true);
    const resumePayload = JSON.parse(resumeResponse.getBody()) as { ok: boolean };
    expect(resumePayload.ok).toBe(true);
    const resumedConfig = harness.getCurrentConfig() as {
      channels: { telegram: { enabled: boolean } };
      cron: { enabled: boolean };
      plugins: { entries: { "claw-guard": { config: { pause: { active: boolean } } } } };
    };
    expect(resumedConfig.channels.telegram.enabled).toBe(true);
    expect(resumedConfig.cron.enabled).toBe(true);
    expect(resumedConfig.plugins.entries["claw-guard"].config.pause.active).toBe(false);
  });

  it("blocks traffic hooks while paused but allows remaining control commands", async () => {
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
      harness.runHook("message_received", { from: "u1", content: "/sec_openclaw_upgrade" }),
    ).resolves.toBeUndefined();
    await expect(harness.runHook("message_received", { from: "u1", content: "/sec_help" })).resolves.toBeUndefined();
  });
});
