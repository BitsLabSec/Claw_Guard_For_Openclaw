import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

export function createReleasePackageJson(pkg, options = {}) {
  const entry = options.entry ?? "./dist/index.js";
  const releasePkg = {
    name: pkg.name,
    version: pkg.version,
    type: pkg.type,
    main: entry,
    engines: pkg.engines,
    openclaw: {
      ...(pkg.openclaw ?? {}),
      extensions: [entry],
    },
  };

  if (typeof pkg.description === "string" && pkg.description.trim()) {
    releasePkg.description = pkg.description;
  }

  return releasePkg;
}

if (process.argv[1] === __filename) {
  const packageJsonPath = path.join(repoRoot, "package.json");
  const outputPath = process.argv[2];
  const entry = process.argv[3];
  const pkg = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const releasePkg = createReleasePackageJson(pkg, {
    entry: entry || "./dist/index.js",
  });
  const json = `${JSON.stringify(releasePkg, null, 2)}\n`;

  if (outputPath) {
    await writeFile(outputPath, json, "utf8");
  } else {
    process.stdout.write(json);
  }
}
