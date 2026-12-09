import { createServer } from "node:http";
import {
  mkdir,
  mkdtemp,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveConfig } from "../src/config.js";
import { collectSourceDiagnostics } from "../src/source-diagnostics.js";

const temporaryDirectories: string[] = [];
const previousLanguageToolUrl = process.env.LANGUAGETOOL_URL;

afterEach(async () => {
  if (previousLanguageToolUrl === undefined) {
    delete process.env.LANGUAGETOOL_URL;
  } else {
    process.env.LANGUAGETOOL_URL = previousLanguageToolUrl;
  }
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe("source diagnostics", () => {
  it("reports spelling, grammar, and unwrapped JSX text with source locations", async () => {
    const cwd = await mkdtemp(path.join(os.tmpdir(), "i18n-diagnostics-"));
    temporaryDirectories.push(cwd);
    await mkdir(path.join(cwd, "src"), { recursive: true });
    const sourceFile = path.join(cwd, "src", "App.tsx");
    const source = `import { t } from "@sanyimah/swd-translation-checker/runtime";
export const App = () => (
  <main>
    <p>{t("Svae changes")}</p>
    <p>Unwrapped label</p>
    <input placeholder="Raw placeholder" />
  </main>
);
`;
    await writeFile(sourceFile, source);

    let receivedText = "";
    const languageTool = createServer((request, response) => {
      let body = "";
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        receivedText = new URLSearchParams(body).get("text") ?? "";
        const spellingOffset = receivedText.indexOf("Svae");
        const grammarOffset = receivedText.indexOf("Unwrapped");
        response.writeHead(200, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            matches: [
              {
                message: "Possible spelling mistake",
                offset: spellingOffset,
                length: 4,
                rule: {
                  id: "MORFOLOGIK_RULE",
                  issueType: "misspelling",
                  category: { id: "TYPOS" },
                },
                replacements: [{ value: "Save" }],
              },
              {
                message: "Grammar issue",
                offset: grammarOffset,
                length: 9,
                rule: {
                  id: "GRAMMAR_RULE",
                  issueType: "grammar",
                  category: { id: "GRAMMAR" },
                },
                replacements: [{ value: "A label without errors" }],
              },
            ],
          }),
        );
      });
    });

    await new Promise<void>((resolve, reject) => {
      languageTool.once("error", reject);
      languageTool.listen(0, "127.0.0.1", resolve);
    });
    const address = languageTool.address();
    if (!address || typeof address === "string") {
      throw new Error("Expected LanguageTool test server to have a TCP address.");
    }
    process.env.LANGUAGETOOL_URL =
      `http://127.0.0.1:${address.port}/check`;

    try {
      const diagnostics = await collectSourceDiagnostics(
        resolveConfig(
          { include: ["src/**/*.{jsx,tsx}"] },
          cwd,
        ),
      );

      expect(receivedText).toBe(
        "Svae changes\nUnwrapped label\nRaw placeholder",
      );
      expect(
        diagnostics.map(({ category }) => category).sort(),
      ).toEqual(["grammar", "spelling", "unwrapped", "unwrapped"]);
      expect(
        diagnostics.find(({ category }) => category === "spelling"),
      ).toMatchObject({
        file: "src/App.tsx",
        line: 4,
        text: "Svae changes",
        suggestions: ["Save"],
        codeLine: '<p>{t("Svae changes")}</p>',
      });
      expect(
        diagnostics.find(({ category }) => category === "grammar"),
      ).toMatchObject({
        file: "src/App.tsx",
        line: 5,
        text: "Unwrapped label",
      });
      expect(
        diagnostics.filter(({ category }) => category === "unwrapped").map(
          ({ text, line }) => ({ text, line }),
        ),
      ).toEqual([
        { text: "Unwrapped label", line: 5 },
        { text: "Raw placeholder", line: 6 },
      ]);
    } finally {
      await new Promise<void>((resolve, reject) => {
        languageTool.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
