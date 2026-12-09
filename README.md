# swd-translation-checker

Set up runtime translations for a JavaScript or TypeScript app, scan its `src/`
folder for existing `t("...")` calls, and generate per-language catalogs.
Translation generation does not connect to your app's API or database.

## Features

- The `init` setup scans only existing direct `t("...")` calls under `src/`.
- Exports `t()` and `setLocale()` from the package runtime entrypoint.
- Detects the browser language and falls back to English, then to the original
  key when no English value exists.
- Adds generation hooks to existing npm `dev`, `start`, `build`, `serve`, and
  `preview` scripts without replacing their commands.
- Preserves JSX and source text; setup only adds a generated-catalog bootstrap
  import to the detected app entrypoint.
- Converts plain JSX child text to calls to an existing translation function
  only with the separate opt-in `convert` command.
- Reports dynamic key usages that cannot be resolved statically.
- Adds a localhost development overlay for spelling, grammar, and unwrapped
  user-facing strings in JSX/TSX, with source locations and suggestions.
- Writes `Translations/en.json`, `fr.json`, `zh.json`, `es.json`, `de.json`,
  `it.json`, and `pt.json`.
- Preserves existing translations and translates only missing entries.
- Prompts before applying grammar suggestions.

## Requirements

- Node.js 16 or later.
- Internet access when generating translations or checking grammar.

## Install

Run this from the client app folder (the folder containing its `package.json`):

```sh
npm install swd-translation-checker@latest
```

For projects with a conventional `src/main.*` or `src/index.*` entrypoint,
installation automatically creates the scan config, adds the catalog bootstrap,
and hooks generation into existing app scripts. If install scripts are disabled
or the entrypoint cannot be detected, use the manual setup command below.

If npm reports a peer-dependency resolution error, retry with:

```sh
npm install swd-translation-checker@latest --legacy-peer-deps
```

## Quick start

```sh
npm install swd-translation-checker@latest
```

The package's npm postinstall automatically creates the scanner config, adds
the generated-catalog bootstrap to a detected entrypoint under `src/`, and adds
`i18n-keys generate` before existing `dev`, `start`, `build`, `serve`, and
`preview` commands. It wraps `npm run dev` with the original dev command plus a
source watcher; the original command is retained as an internal npm script.
When a `.js`, `.jsx`, `.ts`, or `.tsx` file changes under `src/`, the watcher
regenerates missing translations and updates the runtime catalog for the
framework's normal hot reload. If the entrypoint is not detected, specify it with
`npx i18n-keys init --entry src/path/to/main.tsx`.

For ESM projects with a `dev` script, setup also adds a development-only source
diagnostics overlay to the detected entrypoint. On localhost, a floating status
bar reports spelling, grammar, and unwrapped user-facing strings found in JSX/TSX
files; opening it shows suggestions, the source line, and a link to the file in
VS Code. Spelling and grammar checks use the configured `LANGUAGETOOL_URL` (or
LanguageTool's public service by default), so source text is sent there during
development. Issues can be ignored and restored from the overlay; ignored issue
locations are remembered in the browser's local storage. The diagnostics server
listens on `127.0.0.1:43771`.

You can also run `npx i18n-keys init` manually to apply or retry setup.

Import the runtime in the components where translations are needed:

```tsx
import { t, setLocale } from "swd-translation-checker/runtime";

export function SaveButton() {
  return <button>{t("Save")}</button>;
}

setLocale("fr"); // optional: override browser language
```

CommonJS projects can load the same runtime with
`const { t, setLocale } = require("swd-translation-checker/runtime");`.

The runtime recognizes `en`, `fr`, `zh`, `es`, `de`, `it`, and `pt` (including
regional browser tags such as `fr-CA`). Unsupported locales use English.
`init` does not add or rewrite `t()` calls or translate raw JSX text.

The npm lifecycle hooks generate catalogs before the matching commands. During
`npm run dev`, source changes are watched and missing translations are
generated automatically. To watch separately, run `npx i18n-keys watch`. To
generate once directly:

```sh
npx i18n-keys generate
```

`generate` scans `src/**/*.{js,jsx,ts,tsx}` and, in an initialized project,
collects only direct `t("...")` calls. It does not collect plain JSX text,
attributes, `i18n.t()`, or translation hooks. It creates one JSON file per
locale in `Translations/` and updates the generated runtime catalog module in
`src/`. English text is used as the key in every locale file, and as the value
in `en.json`.
The output directory and locale files are created before grammar or translation
requests start, then updated after each reviewed English string and each
completed translation. If MyMemory reports a translation quota or rate limit,
generation stops making translation requests, saves completed translations,
leaves untranslated entries absent, and exits successfully so the project can
build and run. Other translation errors still fail generation after preserving
completed work.

New translations are sent through MyMemory by default (`api.mymemory.translated.net`),
without an initial setup prompt, and generated text is checked through Gramma's
default LanguageTool service. Use `--skip-translation` to fill missing locale
values with English placeholders instead. For other translation errors in an
interactive run, you can retry, configure a custom service, skip that string,
or abort. Grammar corrections are shown one at a time and are applied only
when selected. In a non-interactive run, suggestions are printed but not
applied.

Set a real email in the same PowerShell session before running an app command
that triggers generation:

```powershell
$env:MYMEMORY_EMAIL = "your-real-email@example.com"
npm run dev
```

`npm install` only performs setup; it does not make translation requests. The
email is sent in MyMemory's optional `de` parameter and does not guarantee
additional quota. `TRANSLATE_EMAIL` is also accepted.

To use DeepL's API instead, set `TRANSLATE_ENGINE=deepl` and
`TRANSLATE_KEY=<your-api-key>` in the app's `.env`. Free API keys are routed to
DeepL's free endpoint automatically. The generator sends the key in DeepL's
authorization header; do not commit `.env`. Other providers supported by the
`translate` package can be selected with `TRANSLATE_ENGINE`, `TRANSLATE_KEY`,
and optionally `TRANSLATE_URL`.

Existing locale values are preserved on reruns; only missing keys are
translated. Current locale values are grammar-checked on each run, but
corrections are applied only after an explicit selection. Review generated
translations before shipping.

## Configure

`npx i18n-keys init` creates `i18n-keys.config.json`. Its defaults scan only
direct `t()` calls in `src/`; customize the paths and output directory as
needed:

```js
import { defineConfig } from "swd-translation-checker";

export default defineConfig({
  include: ["src/**/*.{js,jsx,ts,tsx}"],
  exclude: ["**/*.test.*", "**/*.stories.*", "**/*.generated.*"],
  functions: ["t"],
  hooks: [],
  i18nObjects: [],
  transComponents: [],
  dynamicKeys: "warn",
  translationsDir: "Translations",
  runtimeCatalog: "src/i18n.generated.js",
});
```

The CLI also supports JavaScript and JSON config files. The generator does not
need `appId`, API credentials, or an API section.

## Usage

```sh
# Generate or update locale JSON files.
npx i18n-keys generate

# Skip translation requests and use English placeholders.
npx i18n-keys generate --skip-translation

# Scan and list discovered text without translating.
npx i18n-keys scan

# Optional: preview plain JSX text conversion; add --apply to rewrite source files.
npx i18n-keys convert
npx i18n-keys convert --apply

# Legacy API workflow (optional).
npx i18n-keys check
```

`convert` only rewrites JSX text inside files where it can identify an existing
translation function, such as a named `t` import or a configured hook (by
default, `useTranslation`). It does not add imports or hook bindings, and it
skips `<Trans>`, code-like elements, JSX attributes, and text without a
recognized binding. It previews changes by default; run `generate` after
applying conversions to create or update locale files.

`generate` uses MyMemory and LanguageTool over the network by default. The
translation service can be configured interactively at runtime, or by setting
`MYMEMORY_EMAIL` / `TRANSLATE_EMAIL` for MyMemory, or `TRANSLATE_ENGINE`,
`TRANSLATE_KEY`, and optionally `TRANSLATE_URL` to use a custom provider via
the `translate` package. The legacy `check` and `sync` commands still use their
configured API or `--mock` adapter; they are separate from the per-locale
generator.

## Key detection

The default scanner recognizes calls to `t`, `i18n.t`, and `i18next.t`,
including `t` or `i18n` obtained from `useTranslation()`. The config generated
by `init` deliberately narrows extraction to direct `t()` calls. Plain JSX
child text is not included in scan results unless the separate `convert
--apply` command is used. JSX attributes and `<Trans i18nKey="...">` are not
currently extracted.

Static string literals, string concatenations, arrays of keys, and both
branches of a conditional expression are collected. Expressions that depend
on runtime values are reported as dynamic usages. For dynamic keys, declare
the possible keys on the same line or the line above:

```ts
// i18n-keys: "Active", "Inactive"
t(status);
```

Translation strings containing brace placeholders such as `({0} item)` are
ignored rather than exported as incomplete keys.

Add `// i18n-keys-ignore` on a translation call or the line immediately above
it to omit that call from scanning. `dynamicKeys` controls whether unresolved
dynamic usages are warnings, errors, or ignored. `ignoreDynamic` can also
filter dynamic usages by regular expression.

## Options

```text
--config <file>   Use a specific config file
--entry <path>    App entrypoint relative to the project root (init)
--translations-dir <dir> Output directory for generated locale files
--yes             (sync --apply) Skip the confirmation prompt
--skip-translation Use English text for missing locale values
--since <ref>     Scan only files changed since a git ref
--staged          Scan only git-staged files
--apply           (convert) Rewrite source; (sync) Send registration requests; otherwise dry run
--limit <n>       (sync) Register at most n missing keys
--mock            Use the local JSON mock instead of the configured API
--fail-on-missing Exit 1 if keys are still missing afterwards (see below)
--json <file>     Write a JSON report
--export-missing <file> Write missing keys as locale dictionaries
--list            (scan) Print each discovered key
--locations       (scan --list) Show file and line for each key
--filter <text>   (scan --list) Show only keys containing text
--verbose         Don't truncate long lists
```

`--staged` and `--since` limit the source scan.

### Exit codes

| Code | Meaning |
| ---- | ------- |
| 0 | Success |
| 1 | Key errors, dynamic-key errors, failed registrations, or declined confirmation |
| 2 | Usage, config, git, or fetch error |

## Configure a shared translations API

The optional `check` and `sync` commands connect an app to an API that you
provide. The toolkit does not create or host that API or its production
database. The built-in HTTP adapter supports a configurable GET and POST
contract; if your API has a different workflow, implement the `ApiAdapter`
interface instead.

### 1. Give each application a stable ID

In the application folder, create or update `i18n-keys.config.mjs`. Each
application using the service needs its own stable `appId`. `projectName` is
only a friendly label for CLI output and reports; it is not used as the
identity. Keep API credentials in the app's `.env`, not in source control:

```env
TRANSLATIONS_API_URL=https://translations.example.com
TRANSLATIONS_API_TOKEN=replace-with-a-secret-token
```

```js
export default {
  appId: "customer-portal-prod",
  projectName: "Customer Portal",
  api: {
    baseUrl: process.env.TRANSLATIONS_API_URL,
    headers: () => ({
      Authorization: `Bearer ${process.env.TRANSLATIONS_API_TOKEN}`,
    }),
    getUrl: (appId) =>
      `/v1/apps/${encodeURIComponent(appId)}/strings`,
    postUrl: (appId) =>
      `/v1/apps/${encodeURIComponent(appId)}/strings`,
    // The CLI's default GET parser reads keys from body.en.
    // Supply parseExisting if your API returns a different shape.
    buildPayload: (keys, appId) => ({
      appId,
      strings: keys.map((key) => ({
        key,
        locale: "en",
        value: key,
      })),
    }),
  },
};
```

The GET endpoint should return this app's existing keys. By default, the
response must contain a language dictionary, for example:

```json
{
  "en": {
    "Save": "Save",
    "cumbersome": "cumbersome"
  }
}
```

The adapter compares the `en` dictionary's keys with strings found in the
application's source. If your API returns another format, configure
`parseExisting(body)` to return a flat `string[]` of the app's existing source
keys. The `buildPayload(keys, appId)` callback controls the POST body, and
`getUrl` / `postUrl` control the endpoints.

### 2. Implement global deduplication in the API/database

The server—not the CLI—must make shared records and app membership reliable.
A relational model can use:

```text
strings
  id | source_text                 UNIQUE(source_text)

translations
  id | string_id | locale | value UNIQUE(string_id, locale, value)

app_strings
  app_id | string_id               UNIQUE(app_id, string_id)

app_translations
  app_id | string_id | locale | translation_id
  UNIQUE(app_id, string_id, locale)
```

If source strings can be in different languages, include the source locale in
the identity/uniqueness rule. If identical text can have different meanings
because of context, include a context identifier too; only deduplicate records
that are semantically interchangeable.

For each POST, the API should:

1. Validate the app identity and each key, locale, and value.
2. Find or create the shared source-string record.
3. Find or create the shared translation record for that source, locale, and
   exact translated value.
4. Link the app to the source string and translation in a transaction.

If the source and translation already exist globally but this app has not used
them, create the app links and report success. If the same app already has an
entry for that source and locale, treat it as a duplicate or an idempotent
success. Use database uniqueness constraints and conflict-safe inserts/upserts
so simultaneous requests cannot create duplicate rows. Return `409 Conflict`
if you want the CLI to report an already-associated entry as a duplicate; the
HTTP adapter treats `409` as duplicate by default.

Do not treat `appId` by itself as authorization: authenticate the caller and
verify that its credentials are allowed to read or write that app. The demo
server is local-only and intentionally does not implement authentication.

GET must filter by the requested `appId` and return only entries associated
with that app. For example, if two apps both use `"cumbersome" → "lourd"` in
French, keep one source row and one French translation row, with links to both
apps. A third app must not receive that string unless it is linked to it.
Different values for the same source and locale are distinct translation
records; the API should follow your product's policy for whether an app may
choose among variants.

### 3. Check and push keys

Run commands from the application folder so its config and `.env` are loaded:

```sh
# Fetch existing keys and preview the difference. Does not write to the API.
npx i18n-keys check

# Preview the POST payload and planned registrations.
npx i18n-keys sync

# Push missing source keys and their configured source-locale values.
npx i18n-keys sync --apply
```

Use `--limit 1` for a cautious first live push, and `--yes` to skip the
interactive confirmation prompt in automation. The CLI scans translation calls
according to the configured scanner options; customize `include`, `functions`,
and related config for a different source tree or translation library.

**Scope:** `check` and `sync` GET the app's existing keys to compare with the
source scan, and `sync --apply` POSTs missing keys. They do not download all
locale values from the API into `Translations/` or the runtime catalog. Use
your API's client or a separate export/import step for pulling full translated
catalogs. The independent `generate` command creates local locale files and
uses its configured translation provider; it does not use this API workflow.

### 4. Try the local SQLite API

This repository includes a local SQLite-backed API for testing app-scoped
POST/GET requests and shared records. It listens only on `127.0.0.1`; it is for
single-process development only, not production authentication, multi-instance
writes, or deployment. Start it with:

```sh
npm run demo:api
```

The API listens at `http://127.0.0.1:4179` and stores data in the ignored
`demo/.i18n-test-db.sqlite` file. It seeds the same source string and French
translation for two app IDs. Test app-scoped retrieval and submission with
PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:4179/generics/translations/demo-app

$body = @{
  appId = "new-demo-app"
  key = "Welcome Back"
  value = "Bon retour"
  locale = "fr"
} | ConvertTo-Json
Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:4179/generics/translations/new-demo-app `
  -ContentType "application/json" -Body $body
```

The POST adds app links when the shared source and translation already exist.
Restarting the server preserves database records. Run `npm run demo` to build
and exercise the API with the CLI. For a real service, implement
authentication and equivalent uniqueness and app-scoping rules in your
production database.

If you already have a client implementation instead of an HTTP API, configure
`adapter` with `fetchExisting(appId)` and `register(keys, appId)`; see the
exported `ApiAdapter` type.
