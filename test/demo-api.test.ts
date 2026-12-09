import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openTranslationStore } from "../demo/sqlite-store.mjs";

async function withStore(run: (store: Awaited<ReturnType<typeof openTranslationStore>>, file: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "i18n-keys-sqlite-"));
  const file = path.join(directory, "translations.sqlite");
  const store = await openTranslationStore(file);
  try {
    await run(store, file);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

describe("local SQLite API store", () => {
  it("shares identical source and translation records while isolating app GET results", async () => {
    await withStore(async (store, file) => {
      const first = store.addTranslation("app-one", {
        key: "cumbersome",
        value: "lourd",
        locale: "fr",
      });
      const second = store.addTranslation("app-two", {
        key: "cumbersome",
        value: "lourd",
        locale: "fr",
      });

      expect(second).toMatchObject({
        status: "registered",
        stringId: first.stringId,
        translationId: first.translationId,
      });
      expect(store.counts()).toEqual({
        strings: 1,
        translations: 1,
        appStrings: 2,
        appTranslations: 2,
      });
      expect(store.getAppTranslations("app-one")).toEqual({
        fr: { cumbersome: "lourd" },
      });
      expect(store.getAppTranslations("app-two")).toEqual({
        fr: { cumbersome: "lourd" },
      });

      const reopened = await openTranslationStore(file);
      try {
        expect(reopened.getAppTranslations("app-two")).toEqual({
          fr: { cumbersome: "lourd" },
        });
      } finally {
        reopened.close();
      }
    });
  });

  it("stores different translations as variants and rejects an app's duplicate locale entry", async () => {
    await withStore(async (store) => {
      store.addTranslation("app-one", {
        key: "cumbersome",
        value: "lourd",
        locale: "fr",
      });
      store.addTranslation("app-two", {
        key: "cumbersome",
        value: "encombrant",
        locale: "fr",
      });
      const duplicate = store.addTranslation("app-one", {
        key: "cumbersome",
        value: "lourd",
        locale: "fr",
      });

      expect(store.counts()).toEqual({
        strings: 1,
        translations: 2,
        appStrings: 2,
        appTranslations: 2,
      });
      expect(duplicate).toEqual({ status: "duplicate" });
      expect(store.getAppTranslations("app-one")).toEqual({
        fr: { cumbersome: "lourd" },
      });
      expect(store.getAppTranslations("app-two")).toEqual({
        fr: { cumbersome: "encombrant" },
      });
    });
  });

  it("lets one app link a source string to multiple locales", async () => {
    await withStore(async (store) => {
      store.addTranslation("app-one", {
        key: "cumbersome",
        value: "cumbersome",
        locale: "en",
      });
      store.addTranslation("app-one", {
        key: "cumbersome",
        value: "lourd",
        locale: "fr",
      });

      expect(store.counts()).toMatchObject({ strings: 1, translations: 2 });
      expect(store.getAppTranslations("app-one")).toEqual({
        en: { cumbersome: "cumbersome" },
        fr: { cumbersome: "lourd" },
      });
    });
  });
});
