import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import initSqlJs from "sql.js";

const require = createRequire(import.meta.url);
const wasmPath = path.join(path.dirname(require.resolve("sql.js")), "sql-wasm.wasm");

function firstRow(db, query, values = []) {
  const statement = db.prepare(query);
  try {
    statement.bind(values);
    return statement.step() ? statement.getAsObject() : undefined;
  } finally {
    statement.free();
  }
}

function persist(db, filePath) {
  const temporaryPath = `${filePath}.tmp`;
  writeFileSync(temporaryPath, Buffer.from(db.export()));
  renameSync(temporaryPath, filePath);
}

export async function openTranslationStore(filePath) {
  const absolutePath = path.resolve(filePath);
  mkdirSync(path.dirname(absolutePath), { recursive: true });

  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const db = existsSync(absolutePath)
    ? new SQL.Database(readFileSync(absolutePath))
    : new SQL.Database();

  db.run("PRAGMA foreign_keys = ON");
  db.run(`
    CREATE TABLE IF NOT EXISTS strings (
      id INTEGER PRIMARY KEY,
      source_text TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS translations (
      id INTEGER PRIMARY KEY,
      string_id INTEGER NOT NULL REFERENCES strings(id),
      locale TEXT NOT NULL,
      value TEXT NOT NULL,
      UNIQUE (string_id, locale, value)
    );
    CREATE TABLE IF NOT EXISTS app_strings (
      app_id TEXT NOT NULL,
      string_id INTEGER NOT NULL REFERENCES strings(id),
      PRIMARY KEY (app_id, string_id)
    );
    CREATE TABLE IF NOT EXISTS app_translations (
      app_id TEXT NOT NULL,
      string_id INTEGER NOT NULL,
      locale TEXT NOT NULL,
      translation_id INTEGER NOT NULL REFERENCES translations(id),
      PRIMARY KEY (app_id, string_id, locale),
      FOREIGN KEY (app_id, string_id) REFERENCES app_strings(app_id, string_id)
    );
  `);

  function addTranslation(appId, { key, value, locale = "en" }) {
    db.run("BEGIN IMMEDIATE");
    let transactionOpen = true;
    try {
      db.run(
        "INSERT INTO strings (source_text) VALUES (?) ON CONFLICT (source_text) DO NOTHING",
        [key],
      );
      const string = firstRow(db, "SELECT id FROM strings WHERE source_text = ?", [key]);
      const associated = firstRow(
        db,
        "SELECT translation_id FROM app_translations WHERE app_id = ? AND string_id = ? AND locale = ?",
        [appId, string.id, locale],
      );
      if (associated) {
        db.run("ROLLBACK");
        transactionOpen = false;
        return { status: "duplicate" };
      }

      db.run(
        `INSERT INTO translations (string_id, locale, value)
         VALUES (?, ?, ?)
         ON CONFLICT (string_id, locale, value) DO NOTHING`,
        [string.id, locale, value],
      );
      const translation = firstRow(
        db,
        "SELECT id FROM translations WHERE string_id = ? AND locale = ? AND value = ?",
        [string.id, locale, value],
      );
      db.run(
        "INSERT INTO app_strings (app_id, string_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
        [appId, string.id],
      );
      db.run(
        `INSERT INTO app_translations (app_id, string_id, locale, translation_id)
         VALUES (?, ?, ?, ?)`,
        [appId, string.id, locale, translation.id],
      );
      db.run("COMMIT");
      transactionOpen = false;
      persist(db, absolutePath);
      return {
        status: "registered",
        stringId: string.id,
        translationId: translation.id,
      };
    } catch (error) {
      if (transactionOpen) db.run("ROLLBACK");
      throw error;
    }
  }

  function getAppTranslations(appId) {
    const statement = db.prepare(`
      SELECT strings.source_text, translations.locale, translations.value
      FROM app_translations
      JOIN strings ON strings.id = app_translations.string_id
      JOIN translations ON translations.id = app_translations.translation_id
      WHERE app_translations.app_id = ?
      ORDER BY translations.locale, strings.source_text
    `);
    const result = {};
    try {
      statement.bind([appId]);
      while (statement.step()) {
        const row = statement.getAsObject();
        result[row.locale] ??= {};
        result[row.locale][row.source_text] = row.value;
      }
    } finally {
      statement.free();
    }
    return result;
  }

  function counts() {
    const row = firstRow(
      db,
      `SELECT
        (SELECT COUNT(*) FROM strings) AS strings,
        (SELECT COUNT(*) FROM translations) AS translations,
        (SELECT COUNT(*) FROM app_strings) AS appStrings,
        (SELECT COUNT(*) FROM app_translations) AS appTranslations`,
    );
    return row;
  }

  function close() {
    db.close();
  }

  return { addTranslation, getAppTranslations, counts, close };
}
