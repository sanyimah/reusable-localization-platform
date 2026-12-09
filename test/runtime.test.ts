import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getLocale,
  registerTranslations,
  setLocale,
  t,
} from "../src/runtime.js";

afterEach(() => {
  vi.unstubAllGlobals();
  registerTranslations({});
  setLocale("en");
});

describe("runtime translations", () => {
  it("uses the active locale and falls back to English or the key", () => {
    registerTranslations({
      en: { Save: "Save", Cancel: "Cancel" },
      fr: { Save: "Enregistrer" },
    });

    setLocale("fr-FR");
    expect(getLocale()).toBe("fr");
    expect(t("Save")).toBe("Enregistrer");
    expect(t("Cancel")).toBe("Cancel");
    expect(t("Missing")).toBe("Missing");

    setLocale("ja-JP");
    expect(getLocale()).toBe("en");
    expect(t("Save")).toBe("Save");
  });

  it("detects the browser language at startup", async () => {
    vi.stubGlobal("navigator", { language: "fr-CA" });
    Reflect.deleteProperty(globalThis, "__SWD_ACTIVE_LOCALE__");
    vi.resetModules();

    const runtime = await import("../src/runtime.js");
    expect(runtime.getLocale()).toBe("fr");
  });

  it("exposes the runtime to CommonJS consumers", () => {
    const require = createRequire(import.meta.url);
    const runtime = require("@sanyimah/swd-translation-checker/runtime");
    registerTranslations({ en: { Save: "Save" }, fr: { Save: "Enregistrer" } });

    runtime.setLocale("fr");
    expect(getLocale()).toBe("fr");
    expect(runtime.t("Save")).toBe("Enregistrer");
  });
});
