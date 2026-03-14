import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

export function createReleasePackageJson(pkg) {
  return {
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    type: pkg.type,
    main: "./dist/index.js",
    types: "./dist/index.d.ts",
    engines: pkg.engines,
    openclaw: {
      ...(pkg.openclaw ?? {}),
      extensions: ["./dist/index.js"],
    },
  };
}

if (process.argv[1] === __filename) {
  const packageJsonPath = path.join(repoRoot, "package.json");
  const outputPath = process.argv[2];
  const pkg = JSON.parse(await readFile(packageJsonPath, "utf8"));
  const releasePkg = createReleasePackageJson(pkg);
  const json = `${JSON.stringify(releasePkg, null, 2)}\n`;

  if (outputPath) {
    await writeFile(outputPath, json, "utf8");
  } else {
    process.stdout.write(json);
  }
}
