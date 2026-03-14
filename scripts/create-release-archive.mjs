import { copyFile, cp, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const releaseDir = path.join(repoRoot, "release");
const stagingDir = path.join(releaseDir, "claw-guard");
const distDir = path.join(repoRoot, "dist");
const packageJsonPath = path.join(repoRoot, "package.json");
const manifestPath = path.join(repoRoot, "openclaw.plugin.json");
const packageJson = JSON.parse(await readFile(packageJsonPath, "utf8"));
const version = String(packageJson.version ?? "0.0.0");
const archiveName = `claw-guard-v${version}.zip`;
const archivePath = path.join(releaseDir, archiveName);

await rm(releaseDir, { recursive: true, force: true });
await mkdir(stagingDir, { recursive: true });
await cp(distDir, path.join(stagingDir, "dist"), { recursive: true });
await copyFile(packageJsonPath, path.join(stagingDir, "package.json"));
await copyFile(manifestPath, path.join(stagingDir, "openclaw.plugin.json"));

await execFileAsync("zip", ["-r", archivePath, "claw-guard"], {
  cwd: releaseDir,
});

console.log(archivePath);
