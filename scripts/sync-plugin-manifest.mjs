import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
const srcManifest = path.join(repoRoot, "openclaw.plugin.json");
const distDir = path.join(repoRoot, "dist");
const distManifest = path.join(distDir, "openclaw.plugin.json");

await mkdir(distDir, { recursive: true });
await copyFile(srcManifest, distManifest);

