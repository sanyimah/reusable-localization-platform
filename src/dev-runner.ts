import { createRequire } from "node:module";
import path from "node:path";

const concurrently = createRequire(import.meta.url)("concurrently") as typeof import("concurrently").default;
type CloseEvent = import("concurrently").CloseEvent;

export async function runDevWithTranslationWatch(
  cwd: string,
  devCommand: string,
  cliFile: string,
): Promise<number> {
  const watchCommand = `${JSON.stringify(process.execPath)} ${JSON.stringify(path.resolve(cliFile))} watch --no-initial`;
  const { result } = concurrently(
    [
      { command: devCommand, name: "app" },
      { command: watchCommand, name: "translations" },
    ],
    {
      cwd,
      prefix: "name",
      killOthers: ["success", "failure"],
      successCondition: "first",
      handleInput: process.stdin.isTTY === true,
    },
  );

  let events: CloseEvent[];
  try {
    events = await result;
  } catch (error) {
    if (!Array.isArray(error)) throw error;
    events = error as CloseEvent[];
  }

  const app = events.find((event) => event.index === 0);
  if (app && !app.killed) {
    const appExitCode = Number(app.exitCode);
    if (Number.isInteger(appExitCode)) return appExitCode;
  }
  const watcher = events.find((event) => event.index === 1);
  return watcher && typeof watcher.exitCode === "number" ? watcher.exitCode : 1;
}
