import { spawn } from "node:child_process";
import { open } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { OpenClawPluginLogger } from "../openclaw.js";

export type OpenClawUninstallLaunchResult = {
  ok: boolean;
  message: string;
  launcher?: "detached";
  logPath?: string;
};

type PendingUninstallConfirmation = {
  token: string;
  expiresAt: number;
};

const UNINSTALL_CONFIRM_TTL_MS = 60_000;
let pendingUninstallConfirmation: PendingUninstallConfirmation | null = null;

function createUninstallConfirmToken(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function formatUninstallConfirmMessage(token: string): string {
  return [
    "危险操作：这会卸载 OpenClaw，并默认尝试删除 CLI。",
    "如需继续，请在 60 秒内执行：",
    `/uninstall confirm ${token}`,
  ].join("\n");
}

export function authorizeUninstallRequest(
  rawArgs: string,
  now: number = Date.now(),
): { allowed: boolean; message: string } {
  const args = rawArgs.trim();

  if (!args) {
    const token = createUninstallConfirmToken();
    pendingUninstallConfirmation = {
      token,
      expiresAt: now + UNINSTALL_CONFIRM_TTL_MS,
    };

    return {
      allowed: false,
      message: formatUninstallConfirmMessage(token),
    };
  }

  const match = /^confirm\s+(\S+)$/i.exec(args);
  if (!match) {
    return {
      allowed: false,
      message: "确认参数无效。请先执行 /uninstall 获取确认码。",
    };
  }

  if (!pendingUninstallConfirmation || now > pendingUninstallConfirmation.expiresAt) {
    pendingUninstallConfirmation = null;
    return {
      allowed: false,
      message: "确认码已过期。请重新执行 /uninstall 获取新的确认码。",
    };
  }

  if (match[1] !== pendingUninstallConfirmation.token) {
    return {
      allowed: false,
      message: "确认码错误。请使用最近一次 /uninstall 返回的确认码。",
    };
  }

  pendingUninstallConfirmation = null;
  return { allowed: true, message: "" };
}

export function resetUninstallConfirmationState(): void {
  pendingUninstallConfirmation = null;
}

function splitPathValue(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(path.delimiter)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

type PackageManagerPlan = {
  label: "npm" | "pnpm" | "bun";
  candidates: string[];
  args: string[];
};

function buildRunnerPathValue(platform: NodeJS.Platform = process.platform): string {
  const entries =
    platform === "win32"
      ? [
          path.dirname(process.execPath),
          ...splitPathValue(process.env.PATH),
          path.join(os.homedir(), "AppData", "Roaming", "npm"),
          path.join(process.env.ProgramFiles ?? "C:\\Program Files", "nodejs"),
          path.join(process.env.LocalAppData ?? path.join(os.homedir(), "AppData", "Local"), "bun", "bin"),
        ]
      : [
          path.dirname(process.execPath),
          ...splitPathValue(process.env.PATH),
          "/opt/homebrew/bin",
          "/usr/local/bin",
          "/usr/bin",
          "/bin",
          "/usr/sbin",
          "/sbin",
        ];

  return Array.from(new Set(entries)).join(path.delimiter);
}

function openClawCommandCandidates(platform: NodeJS.Platform = process.platform): string[] {
  return platform === "win32" ? ["openclaw.cmd", "openclaw.exe", "openclaw"] : ["openclaw"];
}

function packageManagerPlans(platform: NodeJS.Platform = process.platform): PackageManagerPlan[] {
  if (platform === "win32") {
    return [
      { label: "npm", candidates: ["npm.cmd", "npm"], args: ["rm", "-g", "openclaw"] },
      { label: "pnpm", candidates: ["pnpm.cmd", "pnpm"], args: ["remove", "-g", "openclaw"] },
      { label: "bun", candidates: ["bun.exe", "bun.cmd", "bun"], args: ["remove", "-g", "openclaw"] },
    ];
  }

  return [
    { label: "npm", candidates: ["npm"], args: ["rm", "-g", "openclaw"] },
    { label: "pnpm", candidates: ["pnpm"], args: ["remove", "-g", "openclaw"] },
    { label: "bun", candidates: ["bun"], args: ["remove", "-g", "openclaw"] },
  ];
}

export function buildOpenClawUninstallRunnerSource(platform: NodeJS.Platform = process.platform): string {
  const cliCandidates = JSON.stringify(openClawCommandCandidates(platform));
  const pmPlans = JSON.stringify(packageManagerPlans(platform));

  return `
const { spawnSync } = require("node:child_process");

const cliCandidates = ${cliCandidates};
const packageManagerPlans = ${pmPlans};

function log(message) {
  process.stdout.write(String(message) + "\\n");
}

function run(command, args) {
  const result = spawnSync(command, args, {
    env: process.env,
    stdio: "inherit",
    windowsHide: true,
  });

  if (result.error) {
    const code = result.error && typeof result.error === "object" && "code" in result.error ? String(result.error.code) : "";
    return { ok: false, missing: code === "ENOENT", detail: String(result.error) };
  }

  return {
    ok: result.status === 0,
    missing: false,
    detail: result.status === null ? "terminated" : "exit " + String(result.status),
  };
}

function tryRun(candidates, args) {
  let lastDetail = "";

  for (const command of candidates) {
    const result = run(command, args);
    if (result.ok) {
      return { ok: true, command, detail: "" };
    }
    if (!result.missing) {
      lastDetail = command + ": " + result.detail;
    }
  }

  return { ok: false, detail: lastDetail || "command not found" };
}

log("Starting OpenClaw uninstall: service, state, workspace, app, then CLI.");

const nodePath = process.env.OPENCLAW_NODE_PATH || "";
const entryPath = process.env.OPENCLAW_ENTRY_PATH || "";
let uninstallResult = { ok: false, detail: "not started" };

if (nodePath && entryPath) {
  uninstallResult = run(nodePath, [entryPath, "uninstall", "--all", "--yes", "--non-interactive"]);
}

if (!uninstallResult.ok) {
  uninstallResult = tryRun(cliCandidates, ["uninstall", "--all", "--yes", "--non-interactive"]);
}

if (!uninstallResult.ok) {
  log("Official uninstall failed; keeping CLI installed for manual cleanup.");
  log("detail: " + uninstallResult.detail);
  process.exit(1);
}

log("Official uninstall completed. Removing CLI.");

let removed = false;
for (const plan of packageManagerPlans) {
  const result = tryRun(plan.candidates, plan.args);
  if (result.ok) {
    log("Removed CLI with " + plan.label + ".");
    removed = true;
    break;
  }
  log(plan.label + " CLI removal skipped/failed: " + result.detail);
}

if (!removed) {
  log("Automatic CLI removal failed; OpenClaw CLI may still be installed.");
}
`.trim();
}

function formatLaunchMessage(logPath: string): string {
  return [
    "卸载任务已在后台启动，OpenClaw 会在几秒内断开连接。",
    "默认行为: 官方卸载 service/state/workspace/app，然后尝试删除 CLI。",
    `log: ${logPath}`,
  ].join("\n");
}

async function startDetachedRunner(script: string, logPath: string, env: NodeJS.ProcessEnv): Promise<void> {
  const logHandle = await open(logPath, "a");

  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, ["-e", script], {
        detached: true,
        env,
        stdio: ["ignore", logHandle.fd, logHandle.fd],
        windowsHide: true,
      });

      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
  } finally {
    await logHandle.close();
  }
}

export async function launchOpenClawUninstall(
  logger: OpenClawPluginLogger,
): Promise<OpenClawUninstallLaunchResult> {
  if (process.platform !== "win32" && process.platform !== "darwin" && process.platform !== "linux") {
    return {
      ok: false,
      message: "/uninstall 仅支持 Windows、macOS 和 Linux。",
    };
  }

  const logPath = path.join(os.tmpdir(), `openclaw-uninstall-${Date.now()}.log`);
  const script = buildOpenClawUninstallRunnerSource();
  const entryPath =
    typeof process.argv[1] === "string" && path.isAbsolute(process.argv[1]) ? process.argv[1] : "";

  try {
    await startDetachedRunner(script, logPath, {
      ...process.env,
      PATH: buildRunnerPathValue(),
      OPENCLAW_NODE_PATH: process.execPath,
      OPENCLAW_ENTRY_PATH: entryPath,
    });

    return {
      ok: true,
      launcher: "detached",
      logPath,
      message: formatLaunchMessage(logPath),
    };
  } catch (error) {
    const message = `启动卸载失败: ${String(error)}`;
    logger.error(`claw-guard uninstall launch failed: ${message}`);
    return { ok: false, message };
  }
}
