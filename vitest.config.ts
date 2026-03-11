import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["dist/**", "ref/**", "node_modules/**"],
    environment: "node",
  },
});

