import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const version = process.argv[2];

if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: npm run release:version -- <major.minor.patch>");
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

const files = [
  path.join(repoRoot, "package.json"),
  path.join(repoRoot, "openclaw.plugin.json"),
];

for (const filePath of files) {
  const raw = await readFile(filePath, "utf8");
  const parsed = JSON.parse(raw);
  parsed.version = version;
  await writeFile(filePath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  console.log(`updated ${path.basename(filePath)} -> ${version}`);
}
