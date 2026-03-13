import { describe, expect, it } from "vitest";
import { normalizeHookToolName, readToolEventWithMetadata } from "./tool-metadata.js";

describe("normalizeHookToolName", () => {
  it("maps official aliases to canonical names", () => {
    expect(normalizeHookToolName("Bash")).toBe("exec");
    expect(normalizeHookToolName("apply-patch")).toBe("apply_patch");
  });

  it("keeps unknown names normalized", () => {
    expect(normalizeHookToolName("Custom_Tool")).toBe("custom_tool");
  });
});

describe("readToolEventWithMetadata", () => {
  it("maps command tool events", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "exec",
        params: { command: "npm run build", args: "--watch" },
      }),
    ).toEqual({ kind: "command", command: "npm run build", args: "--watch" });
  });

  it("maps command aliases", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "shell",
        params: { command: "echo 1" },
      }),
    ).toEqual({ kind: "command", command: "echo 1", args: undefined });
  });

  it("maps official file tools", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "read",
        params: { path: "/workspace/a.ts" },
      }),
    ).toEqual({ kind: "file", action: "read", path: "/workspace/a.ts" });
    expect(
      readToolEventWithMetadata({
        toolName: "edit",
        params: { path: "/workspace/a.ts" },
      }),
    ).toEqual({ kind: "file", action: "write", path: "/workspace/a.ts" });
    expect(
      readToolEventWithMetadata({
        toolName: "apply_patch",
        params: { path: "/workspace/a.ts" },
      }),
    ).toEqual({ kind: "file", action: "write", path: "/workspace/a.ts" });
  });

  it("maps legacy file tools", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "delete_file",
        params: { path: "/workspace/a.ts" },
      }),
    ).toEqual({ kind: "file", action: "delete", path: "/workspace/a.ts" });
  });

  it("maps url tools from direct and nested params", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "web_fetch",
        params: { url: "https://example.com" },
      }),
    ).toEqual({ kind: "url", url: "https://example.com" });
    expect(
      readToolEventWithMetadata({
        toolName: "browser",
        params: { request: { url: "https://openclaw.dev" } },
      }),
    ).toEqual({ kind: "url", url: "https://openclaw.dev" });
  });

  it("returns null for unknown or incomplete tools", () => {
    expect(
      readToolEventWithMetadata({
        toolName: "unknown_tool",
        params: {},
      }),
    ).toBeNull();
    expect(
      readToolEventWithMetadata({
        toolName: "read",
        params: {},
      }),
    ).toBeNull();
  });
});
