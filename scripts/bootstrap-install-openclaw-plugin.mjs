#!/usr/bin/env node

import { constants } from "node:fs";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const OPENCLAW_CANDIDATES = process.platform === "win32"
  ? ["openclaw.cmd", "openclaw.exe", "openclaw"]
  : ["openclaw"];

function printUsage() {
  console.error([
    "Usage:",
    "  node scripts/bootstrap-install-openclaw-plugin.mjs --source local --path <plugin-path>",
    "  node scripts/bootstrap-install-openclaw-plugin.mjs --source repo --repo <git-url> [--ref <git-ref>]",
    "  node scripts/bootstrap-install-openclaw-plugin.mjs --source npm --spec <npm-spec>  (reserved, not enabled)",
    "",
    "Options:",
    "  --skip-doctor   Skip `openclaw doctor` after install",
    "  --no-restart    Skip `openclaw gateway restart`",
    "  --dry-run       Print plan only, do not execute",
    "  --keep-temp     Keep cloned repo when --source repo",
  ].join("\n"));
}

function parseArgs(argv) {
  const options = {
    source: "",
    localPath: "",
    repo: "",
    ref: "",
    npmSpec: "",
    skipDoctor: false,
    noRestart: false,
    dryRun: false,
    keepTemp: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--source") {
      options.source = String(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--path") {
      options.localPath = String(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--repo") {
      options.repo = String(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--ref") {
      options.ref = String(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--spec") {
      options.npmSpec = String(argv[i + 1] ?? "");
      i += 1;
      continue;
    }
    if (arg === "--skip-doctor") {
      options.skipDoctor = true;
      continue;
    }
    if (arg === "--no-restart") {
      options.noRestart = true;
      continue;
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    if (arg === "--keep-temp") {
      options.keepTemp = true;
      continue;
    }
    if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  if (!options.source) {
    throw new Error("Missing --source");
  }
  if (options.source !== "local" && options.source !== "repo" && options.source !== "npm") {
    throw new Error(`Unsupported --source: ${options.source}`);
  }

  if (options.source === "local" && !options.localPath.trim()) {
    throw new Error("Missing --path for --source local");
  }
  if (options.source === "repo" && !options.repo.trim()) {
    throw new Error("Missing --repo for --source repo");
  }
  if (options.source === "npm" && !options.npmSpec.trim()) {
    throw new Error("Missing --spec for --source npm");
  }

  return options;
}

function runCommand(command, args, cwd) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
    cwd,
    windowsHide: true,
  });

  if (result.error) {
    const code = result.error && typeof result.error === "object" && "code" in result.error
      ? String(result.error.code)
      : "";
    return {
      ok: false,
      missing: code === "ENOENT",
      detail: String(result.error),
    };
  }

  return {
    ok: result.status === 0,
    missing: false,
    detail: result.status === null ? "terminated" : `exit ${String(result.status)}`,
  };
}

function runOpenClaw(args, cwd) {
  let lastDetail = "";
  for (const candidate of OPENCLAW_CANDIDATES) {
    const result = runCommand(candidate, args, cwd);
    if (result.ok) {
      return;
    }
    if (!result.missing) {
      lastDetail = `${candidate}: ${result.detail}`;
    }
  }
  throw new Error(lastDetail || "openclaw command not found in PATH");
}

function runGit(args, cwd) {
  const candidates = process.platform === "win32" ? ["git.exe", "git.cmd", "git"] : ["git"];
  let lastDetail = "";
  for (const candidate of candidates) {
    const result = runCommand(candidate, args, cwd);
    if (result.ok) {
      return;
    }
    if (!result.missing) {
      lastDetail = `${candidate}: ${result.detail}`;
    }
  }
  throw new Error(lastDetail || "git command not found in PATH");
}

async function ensureReadable(filePath) {
  await access(filePath, constants.R_OK);
}

async function validatePluginPath(pluginPath) {
  const manifestPath = path.join(pluginPath, "openclaw.plugin.json");
  const packagePath = path.join(pluginPath, "package.json");

  await ensureReadable(manifestPath);
  await ensureReadable(packagePath);

  const manifestRaw = await readFile(manifestPath, "utf8");
  const packageRaw = await readFile(packagePath, "utf8");

  const manifest = JSON.parse(manifestRaw);
  const pkg = JSON.parse(packageRaw);
  const extensions = pkg?.openclaw?.extensions;

  if (!manifest || typeof manifest !== "object") {
    throw new Error("Invalid openclaw.plugin.json");
  }

  if (!Array.isArray(extensions) || extensions.length === 0) {
    throw new Error("package.json missing openclaw.extensions");
  }
}

async function resolveInstallPath(options) {
  if (options.source === "local") {
    return {
      installPath: path.resolve(options.localPath),
      tempPath: "",
    };
  }

  if (options.source === "repo") {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "claw-guard-bootstrap-"));
    const repoDir = path.join(tempRoot, "repo");
    const cloneArgs = ["clone", "--depth", "1"];
    if (options.ref.trim()) {
      cloneArgs.push("--branch", options.ref.trim());
    }
    cloneArgs.push(options.repo.trim(), repoDir);
    runGit(cloneArgs, process.cwd());
    return {
      installPath: repoDir,
      tempPath: tempRoot,
    };
  }

  return {
    installPath: "",
    tempPath: "",
  };
}

function buildPlan(options, installPath) {
  const plan = [];
  plan.push({
    step: "install",
    command: `openclaw plugins install ${installPath}`,
  });
  if (!options.skipDoctor) {
    plan.push({
      step: "doctor",
      command: "openclaw doctor",
    });
  }
  if (!options.noRestart) {
    plan.push({
      step: "restart",
      command: "openclaw gateway restart (fallback: openclaw gateway start)",
    });
  }
  return plan;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(String(error));
    printUsage();
    process.exit(1);
  }

  if (options.source === "npm") {
    console.error("npm 安装接口已预留，但当前版本未启用。请使用 --source local 或 --source repo。");
    process.exit(2);
  }

  let tempPath = "";
  let installPath = "";
  try {
    const resolved = await resolveInstallPath(options);
    tempPath = resolved.tempPath;
    installPath = resolved.installPath;
    await validatePluginPath(installPath);

    const plan = buildPlan(options, installPath);
    if (options.dryRun) {
      console.log(JSON.stringify({ ok: true, installPath, plan }, null, 2));
      return;
    }

    runOpenClaw(["plugins", "install", installPath], process.cwd());
    if (!options.skipDoctor) {
      runOpenClaw(["doctor"], process.cwd());
    }
    if (!options.noRestart) {
      try {
        runOpenClaw(["gateway", "restart"], process.cwd());
      } catch (restartError) {
        console.warn(`gateway restart failed: ${String(restartError)}`);
        runOpenClaw(["gateway", "start"], process.cwd());
      }
    }

    console.log(JSON.stringify({
      ok: true,
      source: options.source,
      installPath,
      tempPath: tempPath || undefined,
      restarted: !options.noRestart,
    }, null, 2));
  } finally {
    if (tempPath && !options.keepTemp) {
      await rm(tempPath, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

void main();
