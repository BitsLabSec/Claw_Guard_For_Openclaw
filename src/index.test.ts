import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenClawPluginApi, OpenClawPluginCommandDefinition } from "./openclaw.js";

const { launchOpenClawUninstall, auditWrite, readFileMock } = vi.hoisted(() => ({
  launchOpenClawUninstall: vi.fn(async () => ({
    ok: true,
    message: "卸载脚本已启动",
  })),
  auditWrite: vi.fn(async () => undefined),
  readFileMock: vi.fn(async () => ""),
}));

vi.mock("node:fs/promises", () => ({
  readFile: readFileMock,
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

import clawGuardPlugin from "./index.js";
import { resetUninstallConfirmationState } from "./commands/uninstall.js";

function makeApi() {
  const commands: OpenClawPluginCommandDefinition[] = [];
  const api: OpenClawPluginApi = {
    pluginConfig: {},
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
    registerCommand: (command) => {
      commands.push(command);
    },
  };

  return { api, commands };
}

describe("clawGuardPlugin", () => {
  beforeEach(() => {
    resetUninstallConfirmationState();
    launchOpenClawUninstall.mockClear();
    auditWrite.mockClear();
    readFileMock.mockReset();
    readFileMock.mockResolvedValue("");
  });

  it("registers uninstall and exposes it in help", async () => {
    const { api, commands } = makeApi();

    await clawGuardPlugin.register(api);

    expect(commands.map((command) => command.name)).toContain("uninstall");

    const helpCommand = commands.find((command) => command.name === "help_sec");
    expect(helpCommand).toBeDefined();
    expect(helpCommand?.handler({})).toEqual({
      text: expect.stringContaining("/uninstall"),
    });
  });

  it("requires confirmation before delegating uninstall to the launcher", async () => {
    const { api, commands } = makeApi();

    await clawGuardPlugin.register(api);

    const uninstallCommand = commands.find((command) => command.name === "uninstall");
    expect(uninstallCommand).toBeDefined();

    const first = await uninstallCommand?.handler({});
    expect(first).toEqual({
      text: expect.stringContaining("/uninstall confirm "),
    });
    expect(launchOpenClawUninstall).not.toHaveBeenCalled();

    const token = String((first as { text: string }).text.match(/\/uninstall confirm (\S+)/)?.[1]);
    const second = await uninstallCommand?.handler({ args: `confirm ${token}` });

    expect(launchOpenClawUninstall).toHaveBeenCalledWith(api.logger);
    expect(second).toEqual({ text: "卸载脚本已启动" });
  });

  it("writes structured audit entries on plugin load", async () => {
    const { api } = makeApi();

    await clawGuardPlugin.register(api);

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
    const { api, commands } = makeApi();

    await clawGuardPlugin.register(api);

    const tailCommand = commands.find((command) => command.name === "sec_audit_tail");
    const statsCommand = commands.find((command) => command.name === "sec_block_stats");

    await expect(tailCommand?.handler({ args: "2" })).resolves.toEqual({
      text: expect.stringContaining('"count": 2'),
    });
    await expect(statsCommand?.handler({ args: "10" })).resolves.toEqual({
      text: expect.stringContaining('"blocked": 1'),
    });
  });
});
