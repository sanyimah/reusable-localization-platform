import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { watchSourceChanges } from "../src/watcher.js";

describe("translation source watcher", () => {
  it("regenerates after source changes but ignores its generated catalog", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "i18n-keys-watch-"));
    const sourceDirectory = path.join(cwd, "src");
    await mkdir(sourceDirectory);
    const sourceFile = path.join(sourceDirectory, "App.tsx");
    await writeFile(sourceFile, 't("Hello");\n');
    const generate = vi.fn(async () => {});
    const sourceWatcher = watchSourceChanges(sourceDirectory, generate);

    try {
      await new Promise<void>((resolve) =>
        sourceWatcher.watcher.once("ready", resolve),
      );
      await writeFile(sourceFile, 't("Hello Friend");\n');
      await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1), {
        timeout: 3000,
      });

      await writeFile(
        path.join(sourceDirectory, "i18n.generated.js"),
        "globalThis.__SWD_TRANSLATION_CATALOGS__ = {};\n",
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(generate).toHaveBeenCalledTimes(1);
    } finally {
      await sourceWatcher.close();
      await rm(cwd, { recursive: true, force: true });
    }
  });
});
