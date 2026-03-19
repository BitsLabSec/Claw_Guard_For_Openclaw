import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createReleasePackageJson } from "./create-release-package-json.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const srcManifest = path.join(repoRoot, "openclaw.plugin.json");
const srcPackageJson = path.join(repoRoot, "package.json");
const srcAssetsDir = path.join(repoRoot, "dashboard-assets");
const srcSystemPromptsDir = path.join(repoRoot, "src", "system-prompts");
const distDir = path.join(repoRoot, "dist");
const distManifest = path.join(distDir, "openclaw.plugin.json");
const distPackageJson = path.join(distDir, "package.json");
const distAssetsDir = path.join(distDir, "dashboard-assets");
const distSystemPromptsDir = path.join(distDir, "system-prompts");

await mkdir(distDir, { recursive: true });
await copyFile(srcManifest, distManifest);
const packageJson = JSON.parse(await readFile(srcPackageJson, "utf8"));
const distPluginPackageJson = createReleasePackageJson(packageJson, {
  entry: "./index.js",
});
await writeFile(distPackageJson, `${JSON.stringify(distPluginPackageJson, null, 2)}\n`, "utf8");
await cp(srcAssetsDir, distAssetsDir, { recursive: true, force: true });
await rm(distSystemPromptsDir, { recursive: true, force: true });
await cp(srcSystemPromptsDir, distSystemPromptsDir, { recursive: true, force: true });
