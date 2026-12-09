import { existsSync } from "node:fs";
import path from "node:path";
import {
  EntrypointNotFoundError,
  initializeProject,
} from "./initializer.js";

const appDirectory = process.env.INIT_CWD;

if (!appDirectory || !existsSync(path.join(appDirectory, "package.json"))) {
  console.warn(
    "[swd-translation-checker] Automatic setup skipped: npm did not provide a client app folder. Run `npx i18n-keys init` from the client app folder.",
  );
} else if (existsSync(path.join(appDirectory, "src", "initializer.ts"))) {
  console.log(
    "[swd-translation-checker] Skipping automatic setup in the package source checkout.",
  );
} else {
  try {
    const result = initializeProject(appDirectory);
    console.log(
      `[swd-translation-checker] Automatic setup completed for ${result.entrypoint}.`,
    );
    if (result.hooksAdded.length) {
      console.log(
        `[swd-translation-checker] Added translation preparation hooks: ${result.hooksAdded.join(", ")}.`,
      );
    } else if (result.hooksReady) {
      console.log(
        "[swd-translation-checker] Translation preparation is already included in your app scripts.",
      );
    } else {
      console.warn(
        "[swd-translation-checker] No supported app script was found. Run `npx i18n-keys prepare` before your app command.",
      );
    }
    if (result.devWatchEnabled) {
      console.log(
        "[swd-translation-checker] Live translation watching is enabled for `npm run dev`.",
      );
    }
  } catch (error) {
    if (error instanceof EntrypointNotFoundError) {
      console.warn(
        `[swd-translation-checker] Automatic setup skipped: ${error.message} Run \`npx i18n-keys init --entry src/path/to/main.tsx\` to configure it manually.`,
      );
    } else {
      throw error;
    }
  }
}
