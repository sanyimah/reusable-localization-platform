import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";

const CONFIG_NAMES = [
  "i18n-keys.config.ts",
  "i18n-keys.config.mts",
  "i18n-keys.config.js",
  "i18n-keys.config.mjs",
  "i18n-keys.config.cjs",
  "i18n-keys.config.json",
];

const ENTRYPOINTS = [
  "src/main.tsx",
  "src/main.ts",
  "src/main.jsx",
  "src/main.js",
  "src/main.mjs",
  "src/main.cjs",
  "src/index.tsx",
  "src/index.ts",
  "src/index.jsx",
  "src/index.js",
  "src/index.mjs",
  "src/index.cjs",
];

function configTemplate(runtimeCatalog: string, appId: string, projectName: string): string {
  return `const appId = process.env.I18N_APP_ID || ${JSON.stringify(appId)};
const baseUrl = process.env.TRANSLATIONS_API_URL;
const token = process.env.TRANSLATIONS_API_TOKEN;

export default {
  projectName: process.env.I18N_PROJECT_NAME || ${JSON.stringify(projectName)},
  appId,
  include: ["src/**/*.{js,jsx,ts,tsx}"],
  exclude: ["**/*.test.*", "**/*.stories.*", "**/*.generated.*"],
  functions: ["t"],
  hooks: [],
  i18nObjects: [],
  transComponents: [],
  dynamicKeys: "warn",
  translationsDir: "Translations",
  runtimeCatalog: ${JSON.stringify(runtimeCatalog)},
  api: baseUrl
    ? {
        baseUrl,
        headers: token ? { Authorization: \`Bearer \${token}\` } : undefined,
        getUrl: (id) => \`/generics/translations/\${encodeURIComponent(id)}\`,
        postUrl: (id) => \`/generics/translations/\${encodeURIComponent(id)}\`,
        buildPayload: (keys, appId, catalog = {}) => ({
          appId,
          strings: keys.map((key) => ({
            key,
            translations: Object.fromEntries(
              Object.entries(catalog)
                .filter(([, dictionary]) => typeof dictionary[key] === "string")
                .map(([locale, dictionary]) => [locale, dictionary[key]]),
            ),
          })),
        }),
      }
    : undefined,
};
`;
}

const EMPTY_CATALOG = `globalThis.__SWD_TRANSLATION_CATALOGS__ = { "en": {} };
`;

export interface InitializeResult {
  entrypoint: string;
  configCreated: boolean;
  hooksAdded: string[];
  hooksReady: boolean;
  devWatchEnabled: boolean;
  overlayEnabled: boolean;
}

export class EntrypointNotFoundError extends Error {
  constructor() {
    super(
      "Could not detect an app entrypoint under src/. Add src/main.js, src/main.tsx, src/index.js, or rerun init with --entry <path>.",
    );
    this.name = "EntrypointNotFoundError";
  }
}

function resolveEntrypoint(cwd: string, requested?: string): string {
  const candidate = requested
    ? path.resolve(cwd, requested)
    : ENTRYPOINTS.map((file) => path.join(cwd, file)).find((file) =>
        existsSync(file),
      );
  if (!candidate) {
    throw new EntrypointNotFoundError();
  }
  const relative = path.relative(cwd, candidate);
  if (
    path.isAbsolute(relative) ||
    (relative !== "src" && !relative.startsWith(`src${path.sep}`))
  ) {
    throw new Error("The --entry path must point to a file inside the project src/ folder.");
  }
  if (!existsSync(candidate)) {
    throw new Error(`Entrypoint not found: ${path.relative(cwd, candidate)}`);
  }
  return candidate;
}

function entrypointUsesEsm(
  entrypoint: string,
  source: string,
  packageType: unknown,
): boolean {
  if (/\.(?:cjs|cts)$/i.test(entrypoint)) return false;
  if (/\.(?:mjs|mts)$/i.test(entrypoint)) return true;
  return (
    packageType === "module" ||
    /\.(?:tsx|ts|jsx)$/i.test(entrypoint) ||
    /^\s*(?:import|export)\s/m.test(source)
  );
}

export function initializeProject(
  cwd: string,
  requestedEntrypoint?: string,
): InitializeResult {
  const packageFile = path.join(cwd, "package.json");
  if (!existsSync(packageFile)) {
    throw new Error("package.json not found. Run `i18n-keys init` from the client app folder.");
  }

  const packageJson = JSON.parse(readFileSync(packageFile, "utf8")) as {
    type?: unknown;
    scripts?: Record<string, string>;
  } & Record<string, unknown>;
  const entrypoint = resolveEntrypoint(cwd, requestedEntrypoint);
  let source = readFileSync(entrypoint, "utf8");
  const esm = entrypointUsesEsm(entrypoint, source, packageJson.type);
  const configPath = CONFIG_NAMES
    .map((name) => path.join(cwd, name))
    .find((file) => existsSync(file));
  const configCreated = !configPath;
  const projectName = typeof packageJson.name === "string" ? packageJson.name : path.basename(cwd);
  const appId = `${projectName.replace(/[^a-zA-Z0-9_-]/g, "-")}-${randomUUID()}`;
  const srcDirectory = path.join(cwd, "src");
  const catalogName = esm ? "i18n.generated.js" : "i18n.generated.cjs";
  const runtimeCatalog = path.join("src", catalogName).replace(/\\/g, "/");
  const catalogPath = path.join(cwd, runtimeCatalog);
  const overlayEnabled = esm && Boolean(packageJson.scripts?.dev);

  mkdirSync(srcDirectory, { recursive: true });
  if (configCreated) {
    writeFileSync(
      path.join(cwd, "i18n-keys.config.mjs"),
      configTemplate(runtimeCatalog, appId, projectName),
      "utf8",
    );
  }
  if (!existsSync(catalogPath)) {
    writeFileSync(catalogPath, EMPTY_CATALOG, "utf8");
  }

  const bootstraps: string[] = [];
  if (!source.includes(catalogName)) {
    const relativeCatalog = path
      .relative(path.dirname(entrypoint), catalogPath)
      .replace(/\\/g, "/");
    const importPath = relativeCatalog.startsWith(".")
      ? relativeCatalog
      : `./${relativeCatalog}`;
    const bootstrap = esm
      ? `import ${JSON.stringify(importPath)};\n`
      : `require(${JSON.stringify(importPath)});\n`;
    bootstraps.push(bootstrap);
  }
  if (
    overlayEnabled &&
    !source.includes("@sanyimah/swd-translation-checker/overlay")
  ) {
    bootstraps.push(
      'import { startTranslationDiagnosticsOverlay } from "@sanyimah/swd-translation-checker/overlay";\n' +
        "startTranslationDiagnosticsOverlay();\n",
    );
  }
  if (bootstraps.length) {
    const shebangEnd = source.startsWith("#!")
      ? source.indexOf("\n") + 1
      : 0;
    source = `${source.slice(0, shebangEnd)}${bootstraps.join("")}${source.slice(shebangEnd)}`;
    writeFileSync(entrypoint, source, "utf8");
  }

  const scripts = packageJson.scripts ?? {};
  const hooksAdded: string[] = [];
  let hooksReady = false;
  const originalDevCommand = "i18n-keys:dev:original";
  let devWatchEnabled = false;
  if (scripts.dev) {
    if (scripts.dev === "i18n-keys dev") {
      devWatchEnabled = typeof scripts[originalDevCommand] === "string";
    } else {
      if (
        scripts[originalDevCommand] &&
        scripts[originalDevCommand] !== scripts.dev
      ) {
        throw new Error(
          `Cannot enable live translation watching: package.json already defines the reserved "${originalDevCommand}" script.`,
        );
      }
      scripts[originalDevCommand] = scripts.dev;
      scripts.dev = "i18n-keys dev";
      devWatchEnabled = true;
    }
  }
  for (const command of ["dev", "start", "build", "serve", "preview"]) {
    if (!scripts[command]) continue;
    const hook = `pre${command}`;
    const current = scripts[hook] ?? "";
    if (/\bi18n-keys\s+generate\b/.test(scripts[command])) {
      hooksReady = true;
      continue;
    }
    if (command === "dev" || command === "start") {
      if (/\bi18n-keys\s+prepare\b/.test(current)) {
        hooksReady = true;
        continue;
      }
      if (/\bi18n-keys\s+generate\b/.test(current)) {
        scripts[hook] = current.replace(/\bi18n-keys\s+generate\b/, "i18n-keys prepare");
        hooksAdded.push(hook);
        hooksReady = true;
        continue;
      }
    } else if (/\bi18n-keys\s+generate\b/.test(current)) {
      hooksReady = true;
      continue;
    }
    const commandToRun = command === "dev" || command === "start"
      ? "i18n-keys prepare"
      : "i18n-keys generate";
    scripts[hook] = current
      ? `${current} && ${commandToRun}`
      : commandToRun;
    hooksAdded.push(hook);
    hooksReady = true;
  }
  packageJson.scripts = scripts;
  writeFileSync(packageFile, `${JSON.stringify(packageJson, null, 2)}\n`, "utf8");

  return {
    entrypoint: path.relative(cwd, entrypoint),
    configCreated,
    hooksAdded,
    hooksReady,
    devWatchEnabled,
    overlayEnabled,
  };
}
