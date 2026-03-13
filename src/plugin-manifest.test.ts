import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("openclaw.plugin.json", () => {
  it("accepts HH:mm values for auto upgrade dailyTime", async () => {
    const content = await readFile(path.join(process.cwd(), "openclaw.plugin.json"), "utf8");
    const manifest = JSON.parse(content) as {
      configSchema?: {
        properties?: {
          autoUpgrade?: {
            properties?: {
              dailyTime?: {
                pattern?: string;
              };
            };
          };
        };
      };
    };

    const pattern = manifest.configSchema?.properties?.autoUpgrade?.properties?.dailyTime?.pattern;
    expect(typeof pattern).toBe("string");

    const re = new RegExp(pattern ?? "");
    expect(re.test("17:20")).toBe(true);
    expect(re.test("24:00")).toBe(false);
  });
});
