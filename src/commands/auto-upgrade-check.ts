import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";

type OpenClawInstallKind = "git" | "package" | "unknown";

type UpdateStatusPayload = {
  update?: {
    installKind?: unknown;
  };
  channel?: {
    value?: unknown;
  };
  availability?: {
    available?: unknown;
    latestVersion?: unknown;
  };
};

type RunResult = {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
  error?: string;
};

export type OpenClawUpdateCheckResult = {
  ok: boolean;
  available: boolean;
  latestVersion: string | null;
  installKind: OpenClawInstallKind;
  channel: string | null;
  error?: string;
};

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeInstallKind(value: unknown): OpenClawInstallKind {
  return value === "git" || value === "package" ? value : "unknown";
}

async function runCommand(argv: string[], timeoutMs: number): Promise<RunResult> {
  return await new Promise<RunResult>((resolve) => {
    const [command, ...args] = argv;
    const child = spawn(command, args, {
      env: {
        ...process.env,
        PATH: buildRunnerPathValue(),
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill("SIGTERM");
      resolve({
        ok: false,
        code: null,
        stdout,
        stderr,
        error: `timeout after ${timeoutMs}ms`,
      });
    }, timeoutMs);

    const finish = (result: RunResult) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.once("error", (error) => {
      finish({
        ok: false,
        code: null,
        stdout,
        stderr,
        error: String(error),
      });
    });
    child.once("close", (code) => {
      finish({
        ok: code === 0,
        code,
        stdout,
        stderr,
      });
    });
  });
}

async function runOpenClawStatusCommand(timeoutMs: number): Promise<RunResult> {
  const args = ["update", "status", "--json", "--timeout", String(Math.max(1, Math.ceil(timeoutMs / 1000)))];
  const entryPath =
    typeof process.argv[1] === "string" && path.isAbsolute(process.argv[1]) ? process.argv[1] : "";

  if (entryPath) {
    const runtimeResult = await runCommand([process.execPath, entryPath, ...args], timeoutMs);
    if (runtimeResult.ok) {
      return runtimeResult;
    }
  }

  for (const candidate of openClawCommandCandidates()) {
    const cliResult = await runCommand([candidate, ...args], timeoutMs);
    if (cliResult.ok) {
      return cliResult;
    }
  }

  return {
    ok: false,
    code: null,
    stdout: "",
    stderr: "",
    error: "openclaw update status command unavailable",
  };
}

export async function checkForOpenClawUpdate(
  timeoutMs: number = 10_000,
): Promise<OpenClawUpdateCheckResult> {
  const result = await runOpenClawStatusCommand(timeoutMs);
  if (!result.ok) {
    return {
      ok: false,
      available: false,
      latestVersion: null,
      installKind: "unknown",
      channel: null,
      error: result.error ?? result.stderr.trim() ?? "update status failed",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout) as unknown;
  } catch (error) {
    return {
      ok: false,
      available: false,
      latestVersion: null,
      installKind: "unknown",
      channel: null,
      error: `invalid update status json: ${String(error)}`,
    };
  }

  const payload = isRecord(parsed) ? (parsed as UpdateStatusPayload) : {};
  const availability = isRecord(payload.availability) ? payload.availability : {};
  const channel = isRecord(payload.channel) ? payload.channel : {};
  const update = isRecord(payload.update) ? payload.update : {};

  return {
    ok: true,
    available: availability.available === true,
    latestVersion: typeof availability.latestVersion === "string" ? availability.latestVersion : null,
    installKind: normalizeInstallKind(update.installKind),
    channel: typeof channel.value === "string" ? channel.value : null,
  };
}
