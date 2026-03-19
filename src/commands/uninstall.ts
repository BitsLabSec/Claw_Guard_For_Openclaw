import { spawn } from "node:child_process";
import { open } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { SupportedLocale } from "../i18n/types.js";
import type { OpenClawPluginLogger } from "../openclaw.js";

export type OpenClawUninstallLaunchResult = {
  ok: boolean;
  mode: "launch_started" | "unsupported_platform" | "launch_failed";
  launcher?: "detached";
  logPath?: string;
  error?: string;
};

type PendingUninstallConfirmation = {
  token: string;
  expiresAt: number;
};

export type UninstallAuthorizationResult =
  | { allowed: true; mode: "allowed" }
  | { allowed: false; mode: "confirm"; token: string }
  | { allowed: false; mode: "invalid_args" }
  | { allowed: false; mode: "expired" }
  | { allowed: false; mode: "invalid_token" };

const UNINSTALL_CONFIRM_TTL_MS = 60_000;
let pendingUninstallConfirmation: PendingUninstallConfirmation | null = null;

function createUninstallConfirmToken(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export function authorizeUninstallRequest(
  rawArgs: string,
  now: number = Date.now(),
): UninstallAuthorizationResult {
  const args = rawArgs.trim();

  if (!args) {
    const token = createUninstallConfirmToken();
    pendingUninstallConfirmation = {
      token,
      expiresAt: now + UNINSTALL_CONFIRM_TTL_MS,
    };

    return {
      allowed: false,
      mode: "confirm",
      token,
    };
  }

  const match = /^confirm\s+(\S+)$/i.exec(args);
  if (!match) {
    return {
      allowed: false,
      mode: "invalid_args",
    };
  }

  if (!pendingUninstallConfirmation || now > pendingUninstallConfirmation.expiresAt) {
    pendingUninstallConfirmation = null;
    return {
      allowed: false,
      mode: "expired",
    };
  }

  if (match[1] !== pendingUninstallConfirmation.token) {
    return {
      allowed: false,
      mode: "invalid_token",
    };
  }

  pendingUninstallConfirmation = null;
  return { allowed: true, mode: "allowed" };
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
const { lstatSync, realpathSync } = require("node:fs");
const path = require("node:path");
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

function resolveCommandPath(command) {
  const candidates = [];
  const pathValue = String(process.env.PATH || "");
  const pathEntries = pathValue.split(path.delimiter).map((entry) => entry.trim()).filter(Boolean);

  if (path.isAbsolute(command)) {
    candidates.push(command);
  } else {
    for (const entry of pathEntries) {
      candidates.push(path.join(entry, command));
    }
  }

  if (process.platform === "win32") {
    const withExt = [];
    const extList = String(process.env.PATHEXT || ".COM;.EXE;.BAT;.CMD")
      .split(";")
      .map((ext) => ext.trim())
      .filter(Boolean);
    for (const candidate of candidates) {
      withExt.push(candidate);
      if (!path.extname(candidate)) {
        for (const ext of extList) {
          withExt.push(candidate + ext);
        }
      }
    }
    return withExt.find((candidate) => {
      const result = runCapture(candidate, ["--version"]);
      return result.ok || !result.missing;
    }) || null;
  }

  return candidates.find((candidate) => {
    const result = runCapture(candidate, ["--version"]);
    return result.ok || !result.missing;
  }) || null;
}

function inspectCliInstall() {
  for (const command of cliCandidates) {
    const executablePath = resolveCommandPath(command);
    if (!executablePath) {
      continue;
    }

    let realPath = executablePath;
    let symlink = false;
    try {
      symlink = lstatSync(executablePath).isSymbolicLink();
      realPath = realpathSync(executablePath);
    } catch {}

    const normalizedExecutable = executablePath.replace(/\\\\/g, "/");
    const normalizedReal = realPath.replace(/\\\\/g, "/");
    const fromNodeModules =
      normalizedReal.includes("/node_modules/openclaw/") ||
      normalizedExecutable.includes("/node_modules/.bin/openclaw");

    return {
      command,
      executablePath,
      realPath,
      symlink,
      removableByPackageManager: fromNodeModules,
    };
  }

  return null;
}

function runCapture(command, args) {
  const result = spawnSync(command, args, {
    env: process.env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const stdout = typeof result.stdout === "string" ? result.stdout : "";
  const stderr = typeof result.stderr === "string" ? result.stderr : "";

  if (result.error) {
    const code = result.error && typeof result.error === "object" && "code" in result.error ? String(result.error.code) : "";
    return { ok: false, missing: code === "ENOENT", detail: String(result.error), stdout, stderr };
  }

  return {
    ok: result.status === 0,
    missing: false,
    detail: result.status === null ? "terminated" : "exit " + String(result.status),
    stdout,
    stderr,
  };
}

function listLingeringGatewayPids() {
  if (process.platform === "win32") {
    const script = [
      "$matches = Get-CimInstance Win32_Process | Where-Object {",
      '  $_.CommandLine -and ($_.CommandLine -match "openclaw") -and ($_.CommandLine -match "gateway")',
      "}",
      "$matches | ForEach-Object { $_.ProcessId }",
    ].join("; ");
    const result = runCapture("powershell.exe", ["-NoProfile", "-Command", script]);
    if (!result.ok) {
      return [];
    }
    return result.stdout
      .split(/\\r?\\n/)
      .map((line) => line.trim())
      .filter((line) => /^\\d+$/.test(line))
      .map((line) => Number.parseInt(line, 10));
  }

  const result = runCapture("ps", ["-axo", "pid=,command="]);
  if (!result.ok) {
    return [];
  }
  return result.stdout
    .split(/\\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(\\d+)\\s+(.+)$/.exec(line);
      if (!match) {
        return null;
      }
      return {
        pid: Number.parseInt(match[1], 10),
        commandLine: match[2],
      };
    })
    .filter((entry) => entry && entry.pid !== process.pid)
    .filter((entry) => /(^|\\s|\\/|\\\\)openclaw(\\s|$)/.test(entry.commandLine) && /(^|\\s)gateway(\\s|$)/.test(entry.commandLine))
    .map((entry) => entry.pid);
}

function stopLingeringGatewayProcesses() {
  // Official uninstall handles launchd/systemd/schtasks services, but test runs often
  // start a foreground gateway process that survives service removal.
  const pids = Array.from(new Set(listLingeringGatewayPids()));
  if (pids.length === 0) {
    log("No lingering OpenClaw gateway processes detected.");
    return true;
  }

  log("Stopping lingering OpenClaw gateway processes: " + pids.join(", "));
  let allStopped = true;

  for (const pid of pids) {
    const result =
      process.platform === "win32"
        ? run("taskkill", ["/PID", String(pid), "/T", "/F"])
        : run("kill", ["-TERM", String(pid)]);

    if (!result.ok) {
      allStopped = false;
      log("Failed to stop PID " + String(pid) + ": " + result.detail);
    }
  }

  return allStopped;
}

log("Starting OpenClaw uninstall: service, state, workspace, app, then CLI.");

const nodePath = process.env.OPENCLAW_NODE_PATH || "";
const entryPath = process.env.OPENCLAW_ENTRY_PATH || "";
let uninstallResult = { ok: false, detail: "not started" };
const cliInstall = inspectCliInstall();

if (cliInstall) {
  log("Detected OpenClaw CLI at " + cliInstall.executablePath + ".");
}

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
const stoppedLingering = stopLingeringGatewayProcesses();
if (!stoppedLingering) {
  log("Some lingering OpenClaw gateway processes could not be stopped automatically.");
}

if (!cliInstall) {
  log("OpenClaw CLI executable not found on PATH after uninstall.");
} else if (cliInstall.removableByPackageManager) {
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
    log("Detected executable: " + cliInstall.executablePath);
  }
} else {
  log("CLI removal skipped because the executable does not look like a package-manager global install.");
  log("Detected executable: " + cliInstall.executablePath);
  if (cliInstall.realPath && cliInstall.realPath !== cliInstall.executablePath) {
    log("Resolved target: " + cliInstall.realPath);
  }
  log("Remove this install manually after confirming how it was launched.");
}
`.trim();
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
  _locale: SupportedLocale,
): Promise<OpenClawUninstallLaunchResult> {
  if (process.platform !== "win32" && process.platform !== "darwin" && process.platform !== "linux") {
    return {
      ok: false,
      mode: "unsupported_platform",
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
      mode: "launch_started",
      launcher: "detached",
      logPath,
    };
  } catch (error) {
    const message = String(error);
    logger.error(`claw-guard uninstall launch failed: ${message}`);
    return { ok: false, mode: "launch_failed", error: message };
  }
}
