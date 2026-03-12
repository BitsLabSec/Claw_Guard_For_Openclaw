import { beforeEach, describe, expect, it, vi } from "vitest";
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
});
