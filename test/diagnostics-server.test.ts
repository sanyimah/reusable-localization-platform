import { mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig } from "../src/config.js";
import { startDiagnosticsServer } from "../src/diagnostics-server.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("diagnostics server", () => {
  it("serves diagnostics and SSE only to local development origins", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "i18n-diagnostics-server-"));
    temporaryDirectories.push(cwd);
    await mkdir(path.join(cwd, "src"), { recursive: true });

    const server = await startDiagnosticsServer(resolveConfig({}, cwd), 0);
    try {
      const baseUrl = `http://127.0.0.1:${server.port}`;
      const response = await fetch(`${baseUrl}/diagnostics`, {
        headers: { Origin: "http://localhost:5173" },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("access-control-allow-origin")).toBe(
        "http://localhost:5173",
      );
      expect(await response.json()).toMatchObject({ issues: [] });

      const forbidden = await fetch(`${baseUrl}/diagnostics`, {
        headers: { Origin: "https://example.com" },
      });
      expect(forbidden.status).toBe(403);

      const events = await fetch(`${baseUrl}/events`, {
        headers: { Origin: "http://127.0.0.1:5173" },
      });
      expect(events.status).toBe(200);
      expect(events.headers.get("content-type")).toContain("text/event-stream");
    } finally {
      await server.close();
    }
  });
});
