import { spawn } from "node:child_process";
import { open } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { formatUpgradeCommand } from "../i18n/index.js";
import type { SupportedLocale } from "../i18n/types.js";
import type { OpenClawPluginLogger } from "../openclaw.js";

export type OpenClawUpgradeLaunchOptions = {
  logger: OpenClawPluginLogger;
  configPath?: string;
  target?: string;
  locale: SupportedLocale;
};

export type OpenClawUpgradeLaunchResult = {
  ok: boolean;
  message: string;
  target: string;
  launcher?: "detached";
  logPath?: string;
  backupPath?: string;
};

type PendingUpgradeConfirmation = {
  token: string;
  expiresAt: number;
  target: string;
};

type PackageManagerPlan = {
  label: "npm" | "pnpm" | "bun";
  candidates: string[];
  args: string[];
};

const UPGRADE_CONFIRM_TTL_MS = 60_000;
const DEFAULT_UPGRADE_TARGET = "latest";
let pendingUpgradeConfirmation: PendingUpgradeConfirmation | null = null;

function createUpgradeConfirmToken(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export function authorizeUpgradeRequest(
  rawArgs: string,
  locale: SupportedLocale,
  now: number = Date.now(),
): { allowed: boolean; message: string; target: string } {
  const args = rawArgs.trim();

  if (!args) {
    const token = createUpgradeConfirmToken();
    pendingUpgradeConfirmation = {
      token,
      expiresAt: now + UPGRADE_CONFIRM_TTL_MS,
      target: DEFAULT_UPGRADE_TARGET,
    };

    return {
      allowed: false,
      target: DEFAULT_UPGRADE_TARGET,
      message: formatUpgradeCommand(locale, {
        mode: "confirm",
        token,
        target: DEFAULT_UPGRADE_TARGET,
      }),
    };
  }

  const match = /^confirm\s+(\S+)$/i.exec(args);
  if (!match) {
    return {
      allowed: false,
      target: DEFAULT_UPGRADE_TARGET,
      message: formatUpgradeCommand(locale, { mode: "invalid_args" }),
    };
  }

  if (!pendingUpgradeConfirmation || now > pendingUpgradeConfirmation.expiresAt) {
    pendingUpgradeConfirmation = null;
    return {
      allowed: false,
      target: DEFAULT_UPGRADE_TARGET,
      message: formatUpgradeCommand(locale, { mode: "expired" }),
    };
  }

  if (match[1] !== pendingUpgradeConfirmation.token) {
    return {
      allowed: false,
      target: pendingUpgradeConfirmation.target,
      message: formatUpgradeCommand(locale, { mode: "invalid_token" }),
    };
  }

  const target = pendingUpgradeConfirmation.target;
  pendingUpgradeConfirmation = null;
  return { allowed: true, message: "", target };
}

export function resetUpgradeConfirmationState(): void {
  pendingUpgradeConfirmation = null;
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

function packageManagerPlans(
  target: string = DEFAULT_UPGRADE_TARGET,
  platform: NodeJS.Platform = process.platform,
): PackageManagerPlan[] {
  const npmSpec = `openclaw@${target}`;

  if (platform === "win32") {
    return [
      { label: "npm", candidates: ["npm.cmd", "npm"], args: ["install", "-g", npmSpec] },
      { label: "pnpm", candidates: ["pnpm.cmd", "pnpm"], args: ["add", "-g", npmSpec] },
      { label: "bun", candidates: ["bun.exe", "bun.cmd", "bun"], args: ["add", "-g", npmSpec] },
    ];
  }

  return [
    { label: "npm", candidates: ["npm"], args: ["install", "-g", npmSpec] },
    { label: "pnpm", candidates: ["pnpm"], args: ["add", "-g", npmSpec] },
    { label: "bun", candidates: ["bun"], args: ["add", "-g", npmSpec] },
  ];
}

function formatBackupPath(configPath: string, stamp: string): string {
  const parsed = path.parse(configPath);
  const base = parsed.ext ? parsed.name : parsed.base;
  const ext = parsed.ext || ".json";
  return path.join(parsed.dir, `${base}.upgrade-${stamp}${ext}.bak`);
}

export function buildOpenClawUpgradeRunnerSource(
  target: string = DEFAULT_UPGRADE_TARGET,
  platform: NodeJS.Platform = process.platform,
): string {
  const cliCandidates = JSON.stringify(openClawCommandCandidates(platform));
  const pmPlans = JSON.stringify(packageManagerPlans(target, platform));

  return `
const { copyFileSync, existsSync } = require("node:fs");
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

function tryRunOpenClaw(args, preferEntry) {
  const nodePath = process.env.OPENCLAW_NODE_PATH || "";
  const entryPath = process.env.OPENCLAW_ENTRY_PATH || "";

  if (preferEntry && nodePath && entryPath) {
    const result = run(nodePath, [entryPath, ...args]);
    if (result.ok) {
      return { ok: true, command: entryPath, detail: "" };
    }
    if (!result.missing) {
      const cliResult = tryRun(cliCandidates, args);
      return cliResult.ok ? cliResult : { ok: false, detail: cliResult.detail || result.detail };
    }
  }

  const cliResult = tryRun(cliCandidates, args);
  if (cliResult.ok) {
    return cliResult;
  }

  if (!preferEntry && nodePath && entryPath) {
    const result = run(nodePath, [entryPath, ...args]);
    if (result.ok) {
      return { ok: true, command: entryPath, detail: "" };
    }
    if (!result.missing) {
      return { ok: false, detail: result.detail };
    }
  }

  return { ok: false, detail: cliResult.detail };
}

const target = process.env.OPENCLAW_TARGET || "latest";
const configPath = process.env.OPENCLAW_CONFIG_PATH || "";
const backupPath = process.env.OPENCLAW_BACKUP_PATH || "";

log("Starting OpenClaw upgrade.");
log("target: " + target);

if (configPath && backupPath && existsSync(configPath)) {
  try {
    copyFileSync(configPath, backupPath);
    log("Backed up config to: " + backupPath);
  } catch (error) {
    log("Config backup failed: " + String(error));
  }
} else if (configPath) {
  log("Config backup skipped: source config missing: " + configPath);
} else {
  log("Config backup skipped: config path unavailable.");
}

let updateResult = tryRunOpenClaw(["update", "--no-restart"], true);

if (!updateResult.ok) {
  log("Official update command failed; falling back to package-manager upgrade.");
  log("detail: " + updateResult.detail);

  for (const plan of packageManagerPlans) {
    const result = tryRun(plan.candidates, plan.args);
    if (result.ok) {
      log("Upgraded OpenClaw with " + plan.label + ".");
      updateResult = result;
      break;
    }
    log(plan.label + " upgrade skipped/failed: " + result.detail);
  }
}

if (!updateResult.ok) {
  log("OpenClaw upgrade failed.");
  process.exit(1);
}

const doctorResult = tryRunOpenClaw(["doctor"], false);
if (!doctorResult.ok) {
  log("OpenClaw doctor failed after upgrade.");
  log("detail: " + doctorResult.detail);
  process.exit(1);
}

log("OpenClaw upgrade completed. Restarting Gateway.");

let gatewayResult = tryRunOpenClaw(["gateway", "restart"], false);
if (!gatewayResult.ok) {
  log("Gateway restart failed; attempting gateway start.");
  log("restart detail: " + gatewayResult.detail);
  gatewayResult = tryRunOpenClaw(["gateway", "start"], false);
}

if (!gatewayResult.ok) {
  log("Gateway recovery failed after upgrade.");
  log("detail: " + gatewayResult.detail);
  process.exit(1);
}

log("Gateway is running.");
`.trim();
}

function formatLaunchMessage(locale: SupportedLocale, params: {
  target: string;
  logPath: string;
  backupPath?: string;
}): string {
  return formatUpgradeCommand(locale, {
    mode: "launch_started",
    target: params.target,
    logPath: params.logPath,
    backupPath: params.backupPath,
  });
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

export async function launchOpenClawUpgrade(
  options: OpenClawUpgradeLaunchOptions,
): Promise<OpenClawUpgradeLaunchResult> {
  const target = options.target?.trim() || DEFAULT_UPGRADE_TARGET;

  if (process.platform !== "win32" && process.platform !== "darwin" && process.platform !== "linux") {
    return {
      ok: false,
      target,
      message: formatUpgradeCommand(options.locale, { mode: "unsupported_platform" }),
    };
  }

  const logPath = path.join(os.tmpdir(), `openclaw-upgrade-${Date.now()}.log`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+$/, "Z");
  const backupPath = options.configPath?.trim() ? formatBackupPath(options.configPath.trim(), stamp) : undefined;
  const script = buildOpenClawUpgradeRunnerSource(target);
  const entryPath =
    typeof process.argv[1] === "string" && path.isAbsolute(process.argv[1]) ? process.argv[1] : "";

  try {
    await startDetachedRunner(script, logPath, {
      ...process.env,
      PATH: buildRunnerPathValue(),
      OPENCLAW_NODE_PATH: process.execPath,
      OPENCLAW_ENTRY_PATH: entryPath,
      OPENCLAW_TARGET: target,
      OPENCLAW_CONFIG_PATH: options.configPath?.trim() ?? "",
      OPENCLAW_BACKUP_PATH: backupPath ?? "",
    });

    return {
      ok: true,
      target,
      launcher: "detached",
      logPath,
      backupPath,
      message: formatLaunchMessage(options.locale, { target, logPath, backupPath }),
    };
  } catch (error) {
    const message = formatUpgradeCommand(options.locale, {
      mode: "launch_failed",
      error: String(error),
    });
    options.logger.error(`claw-guard upgrade launch failed: ${message}`);
    return {
      ok: false,
      target,
      backupPath,
      message,
    };
  }
}
