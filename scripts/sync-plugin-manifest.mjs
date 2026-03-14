import { copyFile, cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const srcManifest = path.join(repoRoot, "openclaw.plugin.json");
const srcAssetsDir = path.join(repoRoot, "dashboard-assets");
const distDir = path.join(repoRoot, "dist");
const distManifest = path.join(distDir, "openclaw.plugin.json");
const distAssetsDir = path.join(distDir, "dashboard-assets");

await mkdir(distDir, { recursive: true });
await copyFile(srcManifest, distManifest);
await cp(srcAssetsDir, distAssetsDir, { recursive: true, force: true });
