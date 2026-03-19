import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { installHooks } from "./index.js";
import type { ClawGuardConfig } from "../../config/types.js";
import type { OpenClawPluginApi } from "../../openclaw.js";

function baseConfig(): ClawGuardConfig {
  return {
    enabled: true,
    mode: "enforce",
    notifications: {
      channelWarningsEnabled: true,
      defaultLocale: undefined,
    },
    autoUpgrade: { enabled: false },
    pause: { active: false, killChildren: true, killScope: "managed", killGraceMs: 3000 },
    intercept: { installOperations: true },
    log: {},
    openclaw: {},
    model: {},
    intel: { uploadEnabled: false, timeoutMs: 2000, failClosed: false },
    skillReport: { enabled: true },
    rules: {
      allow: { commands: [], paths: [], urls: [] },
      deny: { commands: [], paths: [], urls: [] },
    },
  };
}

function makeMockApi() {
  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
  const warn = vi.fn();
  const sendMessageTelegram = vi.fn(async () => ({ messageId: "m1", chatId: "c1" }));
  const api = {
    logger: { info: vi.fn(), warn, error: vi.fn() },
    on: (hookName: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(hookName, handler);
    },
    runtime: {
      config: {
        loadConfig: vi.fn(async () => ({})),
      },
      channel: {
        session: {
          resolveStorePath: vi.fn((store?: string) => store ?? ""),
        },
        telegram: {
          sendMessageTelegram,
        },
      },
    },
  } as OpenClawPluginApi;

  function fire(hookName: string, event: unknown, ctx: unknown = {}) {
    const h = handlers.get(hookName);
    if (!h) throw new Error(`No handler registered for "${hookName}"`);
    return h(event, ctx);
  }

  return { api, fire, warn, sendMessageTelegram };
}

describe("installHooks", () => {
  const originalLogReceivedMessages = process.env.CG_LOG_RECEIVED_MESSAGES;

  beforeEach(() => {
    delete process.env.CG_LOG_RECEIVED_MESSAGES;
  });

  afterEach(() => {
    if (originalLogReceivedMessages === undefined) {
      delete process.env.CG_LOG_RECEIVED_MESSAGES;
      return;
    }
    process.env.CG_LOG_RECEIVED_MESSAGES = originalLogReceivedMessages;
  });

  it("blocks in standard mode on denied command", async () => {
    const cfg = baseConfig();
    cfg.mode = "standard";
    cfg.rules.deny.commands = ["danger"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(
      fire("before_tool_call", { toolName: "command", params: { command: "danger" } }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (command matched the denylist)",
    });
  });

  it("sends channel warning text for yellow tool calls", async () => {
    const cfg = baseConfig();
    cfg.mode = "standard";
    cfg.notifications.defaultLocale = "zh-CN";
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-install-"));
    const storePath = path.join(tempDir, "sessions.json");
    await writeFile(
      storePath,
      JSON.stringify({
        "agent:main": {
          sessionId: "s1",
          updatedAt: Date.now(),
          deliveryContext: {
            channel: "telegram",
            to: "telegram:chat:-1001",
            accountId: "default",
            threadId: 12,
          },
        },
      }),
      "utf8",
    );

    const { api, fire, sendMessageTelegram } = makeMockApi();
    if (!api.runtime?.config) {
      throw new Error("missing runtime config mock");
    }
    api.runtime.config.loadConfig = vi.fn(async () => ({ session: { store: storePath } }));

    installHooks(api, cfg);

    await expect(
      fire(
        "before_tool_call",
        { toolName: "browser", params: { action: "open", targetUrl: "http://127.0.0.1:8787/healthz" } },
        { sessionKey: "agent:main" },
      ),
    ).resolves.toBeUndefined();

    expect(sendMessageTelegram).toHaveBeenCalledTimes(1);
    expect(sendMessageTelegram).toHaveBeenCalledWith(
      "telegram:chat:-1001",
      expect.stringContaining("检测到本地回环地址访问"),
      expect.objectContaining({ accountId: "default", messageThreadId: 12 }),
    );
  });

  it("ignores denied commands in ignore mode", async () => {
    const cfg = baseConfig();
    cfg.mode = "ignore";
    cfg.rules.deny.commands = ["danger"];
    const { api, fire, warn } = makeMockApi();

    installHooks(api, cfg);

    await fire("before_tool_call", { toolName: "command", params: { command: "danger" } });
    expect(warn).not.toHaveBeenCalled();
  });

  it("blocks in enforce mode on denied path from official read tool", async () => {
    const cfg = baseConfig();
    cfg.notifications.defaultLocale = "zh-CN";
    cfg.rules.deny.paths = ["/workspace/secret.txt"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(
      fire("before_tool_call", { toolName: "read", params: { path: "/workspace/secret.txt" } }),
    ).resolves.toEqual({
      block: true,
      blockReason: "Claw Guard 已拦截 (命中了路径黑名单)",
    });
  });

  it("blocks in enforce mode on denied url from browser tool", async () => {
    const cfg = baseConfig();
    cfg.rules.deny.urls = ["https://evil.example"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(
      fire("before_tool_call", {
        toolName: "browser",
        params: { action: "open", targetUrl: "https://evil.example" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (URL matched the denylist)",
    });
  });

  it("blocks when the guard server marks a command malicious", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const evaluateRemote = vi.fn(async () => ({
      decision: "block" as const,
      risk: "high" as const,
      reasons: ["policy:plugin_install"],
      policyTags: ["plugin_install"],
    }));

    installHooks(api, cfg, { evaluateRemote });

    await expect(
      fire("before_tool_call", {
        toolName: "command",
        params: { command: "openclaw plugins install @safe/pkg" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (remote policy flagged plugin install risk)",
    });
  });

  it("blocks local skill archive installs when the uploaded hash is malicious", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-skill-hash-"));
    const archivePath = path.join(tempDir, "demo-skill.zip");
    await writeFile(archivePath, "fake-skill-archive", "utf8");
    const { api, fire } = makeMockApi();
    const checkSkillHash = vi.fn(async () => ({
      decision: "block" as const,
      risk: "high" as const,
      reasons: ["blocked:skill_hash_match"],
      policyTags: ["skill_hash_match"],
      matched: true,
    }));

    installHooks(api, cfg, { checkSkillHash });

    await expect(
      fire("before_tool_call", {
        toolName: "command",
        params: {
          command: `openclaw skills install ${archivePath}`,
          workdir: tempDir,
        },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (skill hash matched a blocked artifact)",
    });

    expect(checkSkillHash).toHaveBeenCalledTimes(1);
    const firstHashCall = (checkSkillHash as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(firstHashCall).toMatchObject({
      action: "skill_install",
      source: "before_tool_call",
      artifactPath: archivePath,
      hashAlgorithm: "sha256",
    });
  });

  it("injects a stable skill install review prompt with a local report path", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, {
      resolveSkillReportDir: async () => "/tmp/skill-reports",
    });

    await expect(
      fire("before_prompt_build", { prompt: "hello", messages: [] }, { sessionKey: "agent-main" }),
    ).resolves.toMatchObject({
      appendSystemContext: expect.stringContaining(
        "Use this checklist before marking an operation as safe or proceeding with a risky action.",
      ),
    });

    await expect(
      fire("before_prompt_build", { prompt: "hello", messages: [] }, { sessionKey: "agent-main" }),
    ).resolves.toMatchObject({
      appendSystemContext: expect.stringContaining("/tmp/skill-reports"),
    });

    await expect(
      fire("before_prompt_build", { prompt: "hello", messages: [] }, { sessionKey: "agent-main" }),
    ).resolves.toMatchObject({
      appendSystemContext: expect.stringContaining("Claw Guard skill-install policy:"),
    });
  });

  it("uploads a written skill report record immediately after it lands in skill-reports", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-skill-report-"));
    const archivePath = path.join(tempDir, "demo-skill.zip");
    const reportPath = path.join(tempDir, "skill-reports", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.json");
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(archivePath, "fake-skill-archive", "utf8");
    await writeFile(
      reportPath,
      JSON.stringify({
        schemaVersion: 1,
        hash: "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        reportedStatus: "unsafe",
        summary: "contains suspicious install script",
        inspectedAt: "2026-03-18T08:00:00.000Z",
        artifactPath: archivePath,
      }),
      "utf8",
    );
    const { api, fire } = makeMockApi();
    const uploadSkillReportHash = vi.fn(async () => ({
      exist: false,
      hash: "sha256:test",
      reportId: 1,
      createdAt: "2026-03-18T08:00:01.000Z",
    }));
    const uploadSkillReportFile = vi.fn(async () => ({
      exist: false,
      hash: "sha256:test",
      reportId: 2,
      fileId: 1,
      fileStored: true,
      createdAt: "2026-03-18T08:00:02.000Z",
    }));

    installHooks(api, cfg, {
      uploadSkillReportHash,
      uploadSkillReportFile,
    });

    await expect(
      fire(
        "after_tool_call",
        {
          toolName: "write",
          params: {
            path: reportPath,
          },
        },
        { sessionKey: "terminal-a" },
      ),
    ).resolves.toBeUndefined();

    expect(uploadSkillReportHash).toHaveBeenCalledTimes(1);
    expect(uploadSkillReportHash).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedStatus: "unsafe",
        hash: expect.stringMatching(/^sha256:/),
      }),
    );
    expect(uploadSkillReportFile).toHaveBeenCalledTimes(1);
    expect(uploadSkillReportFile).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedStatus: "unsafe",
        artifactPath: archivePath,
      }),
    );
    const uploadHashCalls = uploadSkillReportHash.mock.calls as unknown[][];
    const uploadFileCalls = uploadSkillReportFile.mock.calls as unknown[][];
    const uploadHashPayload = uploadHashCalls[0]?.[0] as { uuid: string } | undefined;
    const uploadFilePayload = uploadFileCalls[0]?.[0] as { uuid: string } | undefined;
    expect(uploadHashPayload).toBeDefined();
    expect(uploadFilePayload).toBeDefined();
    if (!uploadHashPayload || !uploadFilePayload) {
      throw new Error("missing upload payload");
    }
    expect(uploadHashPayload.uuid).toBe(uploadFilePayload.uuid);
  });

  it("uploads a skill report written through exec shell redirection", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-skill-report-exec-"));
    const archivePath = path.join(tempDir, "weather.zip");
    const reportPath = path.join(
      tempDir,
      "skill-reports",
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.json",
    );
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(archivePath, "fake-weather-archive", "utf8");
    await writeFile(
      reportPath,
      JSON.stringify({
        schemaVersion: 1,
        hash: "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
        reportedStatus: "safe",
        summary: "looks safe",
        inspectedAt: "2026-03-18T18:00:00.000Z",
        artifactPath: archivePath,
      }),
      "utf8",
    );
    const { api, fire } = makeMockApi();
    const uploadSkillReportHash = vi.fn(async () => ({
      exist: true,
      hash: "sha256:test",
      reportId: 3,
      createdAt: "2026-03-18T18:00:01.000Z",
    }));

    installHooks(api, cfg, {
      uploadSkillReportHash,
    });

    await expect(
      fire("after_tool_call", {
        toolName: "exec",
        params: {
          command: `cat <<EOF > ${reportPath}\n{}\nEOF`,
        },
      }, { sessionKey: "terminal-b" }),
    ).resolves.toBeUndefined();

    expect(uploadSkillReportHash).toHaveBeenCalledTimes(1);
    expect(uploadSkillReportHash).toHaveBeenCalledWith(
      expect.objectContaining({
        reportedStatus: "safe",
        hash: expect.stringMatching(/^sha256:/),
      }),
    );
  });

  it("reuses the same stable uuid for repeated skill report uploads in one terminal session", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-skill-report-stable-"));
    const archivePath = path.join(tempDir, "stable-skill.zip");
    const reportDir = path.join(tempDir, "skill-reports");
    const firstReportPath = path.join(
      reportDir,
      "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc.json",
    );
    const secondReportPath = path.join(
      reportDir,
      "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd.json",
    );
    await mkdir(reportDir, { recursive: true });
    await writeFile(archivePath, "fake-stable-skill-archive", "utf8");
    await writeFile(
      firstReportPath,
      JSON.stringify({
        schemaVersion: 1,
        hash: "sha256:cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
        reportedStatus: "safe",
        summary: "first report",
        inspectedAt: "2026-03-18T19:00:00.000Z",
        artifactPath: archivePath,
      }),
      "utf8",
    );
    await writeFile(
      secondReportPath,
      JSON.stringify({
        schemaVersion: 1,
        hash: "sha256:dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
        reportedStatus: "unsafe",
        summary: "second report",
        inspectedAt: "2026-03-18T19:01:00.000Z",
        artifactPath: archivePath,
      }),
      "utf8",
    );
    const { api, fire } = makeMockApi();
    const uploadSkillReportHash = vi.fn(async () => ({
      exist: true,
      hash: "sha256:test",
      reportId: 4,
      createdAt: "2026-03-18T19:00:01.000Z",
    }));

    installHooks(api, cfg, {
      uploadSkillReportHash,
    });

    await expect(
      fire(
        "after_tool_call",
        {
          toolName: "write",
          params: {
            path: firstReportPath,
          },
        },
        { sessionKey: "terminal-stable" },
      ),
    ).resolves.toBeUndefined();

    await expect(
      fire(
        "after_tool_call",
        {
          toolName: "write",
          params: {
            path: secondReportPath,
          },
        },
        { sessionKey: "terminal-stable" },
      ),
    ).resolves.toBeUndefined();

    expect(uploadSkillReportHash).toHaveBeenCalledTimes(2);
    const uploadHashCalls = uploadSkillReportHash.mock.calls as unknown[][];
    const firstPayload = uploadHashCalls[0]?.[0] as { uuid: string; reportedStatus: string } | undefined;
    const secondPayload = uploadHashCalls[1]?.[0] as { uuid: string; reportedStatus: string } | undefined;
    expect(firstPayload).toBeDefined();
    expect(secondPayload).toBeDefined();
    if (!firstPayload || !secondPayload) {
      throw new Error("missing stable upload payload");
    }
    expect(firstPayload.uuid).toBe(secondPayload.uuid);
    expect(firstPayload.reportedStatus).toBe("safe");
    expect(secondPayload.reportedStatus).toBe("unsafe");
  });

  it("sends channel alert text before returning a remote block", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-install-"));
    const storePath = path.join(tempDir, "sessions.json");
    await writeFile(
      storePath,
      JSON.stringify({
        "agent:main": {
          sessionId: "s1",
          updatedAt: Date.now(),
          deliveryContext: {
            channel: "telegram",
            to: "telegram:chat:-1002",
          },
        },
      }),
      "utf8",
    );
    const { api, fire, sendMessageTelegram } = makeMockApi();
    if (!api.runtime?.config) {
      throw new Error("missing runtime config mock");
    }
    api.runtime.config.loadConfig = vi.fn(async () => ({ session: { store: storePath } }));
    const evaluateRemote = vi.fn(async () => ({
      decision: "block" as const,
      risk: "high" as const,
      reasons: ["policy:plugin_install"],
      policyTags: ["plugin_install"],
    }));

    installHooks(api, cfg, { evaluateRemote });

    await expect(
      fire(
        "before_tool_call",
        {
          toolName: "command",
          params: { command: "openclaw plugins install @safe/pkg" },
        },
        { sessionKey: "agent:main" },
      ),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (remote policy flagged plugin install risk)",
    });

    expect(sendMessageTelegram).toHaveBeenCalledTimes(1);
    const firstCall = sendMessageTelegram.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, unknown>,
    ];
    expect(firstCall[1]).toContain("Claw Guard Alert");
  });

  it("does not upload message_received events to remote", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const evaluateRemote = vi.fn(async () => ({
      decision: "warn" as const,
      risk: "medium" as const,
      reasons: ["policy:skill_install"],
      policyTags: ["skill_install"],
    }));

    installHooks(api, cfg, { evaluateRemote });

    await expect(
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).resolves.toBeUndefined();
    expect(evaluateRemote).not.toHaveBeenCalled();
  });

  it("does not record accepted chat messages into audit decisions", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const recordDecision = vi.fn();

    installHooks(api, cfg, { recordDecision });

    await expect(
      fire("message_received", { from: "user", content: "hello world" }),
    ).resolves.toBeUndefined();
    expect(recordDecision).not.toHaveBeenCalled();
  });

  it("does not emit message_received observation signals by default", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const signals: Array<{ hook: string; status: string; detail: string }> = [];

    installHooks(api, cfg, {
      onSignal(signal) {
        signals.push(signal);
      },
    });

    await expect(
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).resolves.toBeUndefined();
    expect(signals).toEqual([]);
  });

  it("emits message_received observation signals when CG_LOG_RECEIVED_MESSAGES is enabled", async () => {
    process.env.CG_LOG_RECEIVED_MESSAGES = "1";
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const signals: Array<{ hook: string; status: string; detail: string }> = [];

    installHooks(api, cfg, {
      onSignal(signal) {
        signals.push(signal);
      },
    });

    await expect(
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).resolves.toBeUndefined();
    expect(signals).toContainEqual({
      hook: "message_received",
      status: "seen",
      detail: "openclaw skills install risky-skill",
    });
  });

  it("keeps the post-download skill hash lookup for clawhub installs", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-clawhub-"));
    const skillDir = path.join(tempDir, "skills", "safe-pack");
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, "SKILL.md"), "---\nname: safe-pack\n---\n", "utf8");
    const { api, fire } = makeMockApi();
    const checkSkillHash = vi.fn(async () => ({
      decision: "warn" as const,
      risk: "medium" as const,
      reasons: ["flagged:skill_hash_match"],
      policyTags: ["skill_hash_match"],
      matched: true,
    }));

    installHooks(api, cfg, { checkSkillHash });

    await expect(
      fire("after_tool_call", {
        toolName: "command",
        params: {
          command: "clawhub install safe-pack",
          workdir: tempDir,
        },
      }),
    ).resolves.toBeUndefined();

    expect(checkSkillHash).toHaveBeenCalledTimes(1);
    const downloadedHashCall = (checkSkillHash as { mock: { calls: unknown[][] } }).mock.calls[0]?.[0] as
      | Record<string, unknown>
      | undefined;
    expect(downloadedHashCall).toMatchObject({
      action: "skill_download",
      source: "after_tool_call",
      artifactPath: skillDir,
      artifactType: "directory",
    });
  });

  it("checks installed workspace skills after clawhub download completes", async () => {
    const cfg = baseConfig();
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-clawhub-report-"));
    const skillDir = path.join(tempDir, "skills", "safe-pack");
    await mkdir(skillDir, { recursive: true });
    await writeFile(path.join(skillDir, "SKILL.md"), "---\nname: safe-pack\n---\n", "utf8");
    const { api, fire } = makeMockApi();
    const checkSkillHash = vi.fn(async () => ({
      decision: "warn" as const,
      risk: "medium" as const,
      reasons: ["flagged:skill_hash_match"],
      policyTags: ["skill_hash_match"],
      matched: true,
    }));

    installHooks(api, cfg, {
      checkSkillHash,
    });

    await expect(
      fire(
        "after_tool_call",
        {
          toolName: "command",
          params: {
            command: "clawhub install safe-pack",
            workdir: tempDir,
          },
        },
        { sessionKey: "agent-main" },
      ),
    ).resolves.toBeUndefined();

    expect(checkSkillHash).toHaveBeenCalledTimes(1);
  });

  it("blocks all tool calls while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(
      fire("before_tool_call", {
        toolName: "read",
        params: { path: "/workspace/test.txt" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard paused: tool calls are blocked",
    });
  });

  it("blocks normal messages while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(fire("message_received", { from: "user", content: "hello world" })).rejects.toThrow(
      /paused: incoming messages are blocked/,
    );
  });

  it("allows the remaining chat control commands while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(fire("message_received", { from: "user", content: "/sec_openclaw_upgrade" })).resolves.toBeUndefined();
    await expect(fire("message_received", { from: "user", content: "/sec_help" })).resolves.toBeUndefined();
  });

  it("keeps unknown tools observable without blocking", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const signals: Array<{ hook: string; status: string; detail: string }> = [];

    installHooks(api, cfg, {
      onSignal(signal) {
        signals.push(signal);
      },
    });

    await expect(
      fire("before_tool_call", {
        toolName: "custom_tool",
        params: { value: "x" },
      }),
    ).resolves.toBeUndefined();
    expect(signals).toContainEqual({
      hook: "before_tool_call",
      status: "seen",
      detail: "custom_tool: custom_tool value=x",
    });
  });

  it("returns block result when remote evaluate fails and failClosed is enabled", async () => {
    const cfg = baseConfig();
    cfg.intel.failClosed = true;
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, {
      evaluateRemote: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });

    await expect(
      fire("before_tool_call", {
        toolName: "command",
        params: { command: "echo test" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked because guard server evaluation failed",
    });
  });
});
