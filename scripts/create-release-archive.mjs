import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createReleasePackageJson } from "./create-release-package-json.mjs";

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
const releasePackageJson = createReleasePackageJson(packageJson);
const version = String(packageJson.version ?? "0.0.0");
const archiveName = `claw-guard-v${version}.zip`;
const archivePath = path.join(releaseDir, archiveName);
const releaseDistDir = path.join(stagingDir, "dist");

function shouldIncludeReleaseDistPath(srcPath) {
  const relativePath = path.relative(distDir, srcPath);
  if (!relativePath || relativePath.startsWith("..")) {
    return true;
  }

  const normalized = relativePath.replaceAll(path.sep, "/");
  const baseName = path.basename(normalized);

  if (normalized === "openclaw.plugin.json") {
    return false;
  }
  if (normalized.endsWith(".d.ts") || normalized.endsWith(".d.ts.map")) {
    return false;
  }
  if (normalized.endsWith(".map")) {
    return false;
  }
  if (baseName.includes(".test.")) {
    return false;
  }
  return true;
}

await rm(releaseDir, { recursive: true, force: true });
await mkdir(stagingDir, { recursive: true });
await cp(distDir, releaseDistDir, {
  recursive: true,
  filter: shouldIncludeReleaseDistPath,
});
await writeFile(
  path.join(stagingDir, "package.json"),
  `${JSON.stringify(releasePackageJson, null, 2)}\n`,
  "utf8",
);
await copyFile(manifestPath, path.join(stagingDir, "openclaw.plugin.json"));

await execFileAsync("zip", ["-r", archivePath, "claw-guard"], {
  cwd: releaseDir,
});

console.log(archivePath);
