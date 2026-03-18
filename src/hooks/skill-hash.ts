import { createHash } from "node:crypto";
import { lstat, readFile, readlink, readdir } from "node:fs/promises";
import path from "node:path";
import type {
  PluginHookAfterToolCallEvent,
  PluginHookBeforeToolCallEvent,
} from "../openclaw.js";
import type { SkillHashCheckRequest, SkillHashArtifactType } from "../intel/types.js";

export type SkillHashProbe = {
  action: "skill_install" | "skill_download";
  artifactPath: string;
  artifactName: string;
  artifactType: SkillHashArtifactType;
  instruction: string;
  labels: string[];
  metadata: Record<string, unknown>;
};

function readWorkdir(params: Record<string, unknown>): string | undefined {
  for (const key of ["workdir", "cwd"]) {
    const value = params[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function tokenizeShell(command: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (const char of command) {
    if (escaping) {
      current += char;
      escaping = false;
      continue;
    }
    if (char === "\\") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }

  if (current) {
    tokens.push(current);
  }
  return tokens;
}

function findNonFlag(tokens: string[], startIndex: number): string | null {
  for (let index = startIndex; index < tokens.length; index += 1) {
    const token = tokens[index]?.trim();
    if (!token || token.startsWith("-")) {
      continue;
    }
    return token;
  }
  return null;
}

function readCommandInstruction(event: PluginHookBeforeToolCallEvent | PluginHookAfterToolCallEvent): string | null {
  const command = typeof event.params.command === "string" ? event.params.command.trim() : "";
  if (!command) {
    return null;
  }
  return command;
}

function resolveCandidatePath(rawTarget: string, workdir: string | undefined): string {
  if (rawTarget.startsWith("~")) {
    return path.resolve(rawTarget.replace(/^~(?=$|\/)/, process.env.HOME ?? "~"));
  }
  if (path.isAbsolute(rawTarget)) {
    return path.resolve(rawTarget);
  }
  return path.resolve(workdir ?? process.cwd(), rawTarget);
}

function buildBaseLabels(action: SkillHashProbe["action"]): string[] {
  return ["install_operation", action, "skill_hash_lookup"];
}

async function createProbeForPath(params: {
  action: SkillHashProbe["action"];
  instruction: string;
  rawTarget: string;
  workdir?: string;
  source: "before" | "after";
}): Promise<SkillHashProbe | null> {
  const artifactPath = resolveCandidatePath(params.rawTarget, params.workdir);
  let info;
  try {
    info = await lstat(artifactPath);
  } catch {
    return null;
  }

  const artifactType: SkillHashArtifactType = info.isDirectory() ? "directory" : "file";
  return {
    action: params.action,
    artifactPath,
    artifactName: path.basename(artifactPath),
    artifactType,
    instruction: params.instruction,
    labels: buildBaseLabels(params.action),
    metadata: {
      rawTarget: params.rawTarget,
      workdir: params.workdir ?? null,
      detectionSource: params.source,
    },
  };
}

export async function detectSkillHashProbeBeforeToolCall(
  event: PluginHookBeforeToolCallEvent,
): Promise<SkillHashProbe | null> {
  const instruction = readCommandInstruction(event);
  if (!instruction) {
    return null;
  }
  const tokens = tokenizeShell(instruction);
  if (tokens.length < 4) {
    return null;
  }

  if (tokens[0] === "openclaw" && tokens[1] === "skills" && tokens[2] === "install") {
    const target = findNonFlag(tokens, 3);
    if (!target) {
      return null;
    }
    return createProbeForPath({
      action: "skill_install",
      instruction,
      rawTarget: target,
      workdir: readWorkdir(event.params),
      source: "before",
    });
  }

  return null;
}

export async function detectSkillHashProbeAfterToolCall(
  event: PluginHookAfterToolCallEvent,
): Promise<SkillHashProbe | null> {
  if (event.error) {
    return null;
  }

  const instruction = readCommandInstruction(event);
  if (!instruction) {
    return null;
  }
  const tokens = tokenizeShell(instruction);
  const workdir = readWorkdir(event.params);

  if (tokens[0] === "openclaw" && tokens[1] === "skills" && tokens[2] === "install") {
    const target = findNonFlag(tokens, 3);
    if (!target) {
      return null;
    }
    return createProbeForPath({
      action: "skill_install",
      instruction,
      rawTarget: target,
      workdir,
      source: "after",
    });
  }

  const clawhubIndex = tokens.findIndex((token) => token === "clawhub");
  if (clawhubIndex >= 0 && tokens[clawhubIndex + 1] === "install") {
    const slug = findNonFlag(tokens, clawhubIndex + 2);
    if (!slug) {
      return null;
    }
    return createProbeForPath({
      action: "skill_download",
      instruction,
      rawTarget: path.join("skills", slug),
      workdir,
      source: "after",
    });
  }

  return null;
}

async function hashFile(filePath: string): Promise<string> {
  const hasher = createHash("sha256");
  hasher.update(await readFile(filePath));
  return hasher.digest("hex");
}

async function hashDirectory(rootDir: string): Promise<string> {
  const hasher = createHash("sha256");

  async function walk(currentDir: string): Promise<void> {
    const entries = await readdir(currentDir, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(rootDir, absPath).split(path.sep).join("/");
      if (entry.isDirectory()) {
        hasher.update(`dir:${relativePath}\n`);
        await walk(absPath);
        continue;
      }
      if (entry.isSymbolicLink()) {
        hasher.update(`symlink:${relativePath}:${await readlink(absPath)}\n`);
        continue;
      }
      if (entry.isFile()) {
        hasher.update(`file:${relativePath}:${await hashFile(absPath)}\n`);
      }
    }
  }

  await walk(rootDir);
  return hasher.digest("hex");
}

export async function computeSkillArtifactHashFromPath(
  artifactPath: string,
): Promise<{ hash: string; artifactType: SkillHashArtifactType }> {
  const info = await lstat(artifactPath);
  const artifactType: SkillHashArtifactType = info.isDirectory() ? "directory" : "file";
  return {
    hash: artifactType === "directory" ? await hashDirectory(artifactPath) : await hashFile(artifactPath),
    artifactType,
  };
}

export async function computeSkillArtifactHash(
  probe: SkillHashProbe,
): Promise<{ hash: string; artifactType: SkillHashArtifactType }> {
  return {
    hash:
      probe.artifactType === "directory"
        ? await hashDirectory(probe.artifactPath)
        : await hashFile(probe.artifactPath),
    artifactType: probe.artifactType,
  };
}

export function buildSkillHashRequest(params: {
  pluginId: string;
  source: SkillHashCheckRequest["source"];
  probe: SkillHashProbe;
  hash: string;
}): SkillHashCheckRequest {
  return {
    ts: new Date().toISOString(),
    pluginId: params.pluginId,
    source: params.source,
    action: params.probe.action,
    hashAlgorithm: "sha256",
    hash: params.hash,
    artifactType: params.probe.artifactType,
    artifactPath: params.probe.artifactPath,
    artifactName: params.probe.artifactName,
    instruction: params.probe.instruction,
    labels: params.probe.labels,
    metadata: params.probe.metadata,
  };
}
