import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { openTranslationStore } from "./sqlite-store.mjs";

const appId = "demo-app";
const dbFile = fileURLToPath(new URL("./.i18n-test-db.sqlite", import.meta.url));
const seedKeys = [
  "Active",
  "Customer Information",
  "Customer Name",
  "Inactive",
  "Logout",
  "Save Changes",
  "Welcome Back",
];

const seedEntries = [
  ...seedKeys.map((key) => ({ appId, key, value: key, locale: "en" })),
  { appId, key: "Welcome Back", value: "Bon retour", locale: "fr" },
  { appId: "demo-other-app", key: "Welcome Back", value: "Welcome Back", locale: "en" },
  { appId: "demo-other-app", key: "Welcome Back", value: "Bon retour", locale: "fr" },
];

function respond(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function appIdFromPath(url, method) {
  const match = url.pathname.match(/^\/generics\/translations\/([^/]+)$/);
  if (!match) return undefined;
  if (method !== "GET" && method !== "POST") return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

const store = await openTranslationStore(dbFile);
for (const entry of seedEntries) store.addTranslation(entry.appId, entry);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const requestAppId = appIdFromPath(url, req.method);
    if (!requestAppId) return respond(res, 404, { error: "Unknown endpoint or app" });

    if (req.method === "GET") {
      return respond(res, 200, store.getAppTranslations(requestAppId));
    }

    if (req.method === "POST") {
      req.setEncoding("utf8");
      let raw = "";
      for await (const chunk of req) raw += chunk;

      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return respond(res, 400, { error: "Expected a JSON request body" });
      }
      const { appId: payloadAppId, strings } = payload ?? {};
      if (payloadAppId !== requestAppId) {
        return respond(res, 400, { error: "appId must match the app in the request URL" });
      }
      if (!Array.isArray(strings) || !strings.length) {
        return respond(res, 400, { error: "Expected a non-empty strings array" });
      }

      for (const item of strings) {
        if (
          !item ||
          typeof item.key !== "string" ||
          !item.key.trim() ||
          !item.translations ||
          typeof item.translations !== "object" ||
          Array.isArray(item.translations) ||
          !Object.keys(item.translations).length ||
          Object.entries(item.translations).some(
            ([locale, value]) =>
              !/^[a-zA-Z0-9-]+$/.test(locale) || typeof value !== "string",
          )
        ) {
          return respond(res, 400, {
            error: "Each string needs a non-empty key and locale-to-string translations",
          });
        }
      }

      let registeredCount = 0;
      for (const { key, translations } of strings) {
        for (const [locale, value] of Object.entries(translations)) {
          const result = store.addTranslation(requestAppId, { key, value, locale });
          if (result.status === "registered") registeredCount += 1;
        }
      }
      if (!registeredCount) {
        return respond(res, 409, { error: "Key already registered" });
      }
      return respond(res, 201, { appId: requestAppId, registeredTranslations: registeredCount });
    }
  } catch (error) {
    console.error(error);
    respond(res, 500, { error: "Test database request failed" });
  }
});

const sync = process.argv.includes("--sync");
const configuredPort = Number(process.env.I18N_DEMO_API_PORT ?? 4179);
const port = sync ? 0 : configuredPort;
if (!sync && (!Number.isSafeInteger(port) || port < 0 || port > 65535)) {
  throw new Error("I18N_DEMO_API_PORT must be an integer between 0 and 65535.");
}

server.listen(port, "127.0.0.1", () => {
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  console.log(`Local SQLite translation API listening at ${baseUrl}`);
  console.log(`Database: ${dbFile}`);
  console.log(`Records: ${JSON.stringify(store.counts())}`);

  if (sync) {
    const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
    const child = spawn(process.execPath, [cli, "sync", "--apply", "--yes"], {
      cwd: new URL("./", import.meta.url),
      env: { ...process.env, I18N_DEMO_API_URL: baseUrl },
      stdio: "inherit",
    });
    child.on("error", (error) => console.error(error));
    child.on("close", (code) => {
      process.exitCode = code ?? 1;
      server.close(() => store.close());
    });
  }
});
