export type TranslationCatalog = Record<string, Record<string, string>>;

type TranslationGlobal = typeof globalThis & {
  __SWD_TRANSLATION_CATALOGS__?: TranslationCatalog;
  __SWD_ACTIVE_LOCALE__?: string;
};

const translationGlobal = globalThis as TranslationGlobal;
const supportedLocales = new Set(["en", "fr", "zh", "es", "de", "it", "pt"]);

function normalizeLocale(locale: string): string {
  const language = locale.trim().toLowerCase().split(/[-_]/, 1)[0];
  return supportedLocales.has(language) ? language : "en";
}

function detectLocale(): string {
  if (typeof navigator === "undefined") return "en";
  return normalizeLocale(navigator.language || "en");
}

function activeLocale(): string {
  translationGlobal.__SWD_ACTIVE_LOCALE__ ??= detectLocale();
  return translationGlobal.__SWD_ACTIVE_LOCALE__;
}

export function setLocale(locale: string): void {
  translationGlobal.__SWD_ACTIVE_LOCALE__ = normalizeLocale(locale);
}

export function getLocale(): string {
  return activeLocale();
}

export function registerTranslations(catalogs: TranslationCatalog): void {
  translationGlobal.__SWD_TRANSLATION_CATALOGS__ = catalogs;
}

export function t(key: string): string {
  const catalogs = translationGlobal.__SWD_TRANSLATION_CATALOGS__ ?? {};
  return catalogs[activeLocale()]?.[key] ?? catalogs.en?.[key] ?? key;
}
