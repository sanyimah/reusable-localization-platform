import { readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { checkWithLanguageTool } from "./generator.js";
import { discoverFiles } from "./scanner.js";
import { decodeJsxEntities, normalizeJsxText } from "./converter.js";
import { extractFromSource } from "./extractor.js";
import type { ResolvedConfig, SourceDiagnostic } from "./types.js";

const USER_FACING_ATTRIBUTES = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "label",
  "placeholder",
  "title",
]);
const CODE_ELEMENTS = new Set(["code", "pre", "script", "style", "textarea"]);
const LANGUAGE_TOOL_LANGUAGE = "en-GB";

interface TextCandidate {
  file: string;
  absoluteFile: string;
  text: string;
  line: number;
  column: number;
  start: number;
  end: number;
  unwrapped: boolean;
  codeLine: string;
}

function isSourceFile(file: string): boolean {
  return /\.(?:jsx|tsx)$/i.test(file);
}

function lineAndColumn(sourceFile: ts.SourceFile, position: number) {
  const result = sourceFile.getLineAndCharacterOfPosition(position);
  return { line: result.line + 1, column: result.character + 1 };
}

function excludedFromTranslation(node: ts.Node, config: ResolvedConfig): boolean {
  const excluded = new Set([
    ...config.transComponents,
    ...CODE_ELEMENTS,
  ]);
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (ts.isJsxElement(current) || ts.isJsxSelfClosingElement(current)) {
      const opening = ts.isJsxElement(current) ? current.openingElement : current;
      if (ts.isIdentifier(opening.tagName) && excluded.has(opening.tagName.text)) {
        return true;
      }
    }
    current = current.parent;
  }
  return false;
}

function ignoredByComment(node: ts.Node, sourceFile: ts.SourceFile, lines: string[]) {
  const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  return (
    (lines[line] ?? "").includes("i18n-keys-ignore") ||
    (lines[line - 1] ?? "").includes("i18n-keys-ignore")
  );
}

function hasWords(value: string): boolean {
  return /[A-Za-z]{2,}/.test(value);
}

function collectCandidates(
  file: string,
  absoluteFile: string,
  source: string,
  config: ResolvedConfig,
): TextCandidate[] {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JSX,
  );
  const lines = source.split(/\r?\n/);
  const candidates: TextCandidate[] = [];

  const add = (node: ts.Node, value: string, unwrapped: boolean) => {
    const text = value.trim();
    if (
      !text ||
      !hasWords(text) ||
      excludedFromTranslation(node, config) ||
      ignoredByComment(node, sourceFile, lines)
    ) {
      return;
    }
    const start = node.getStart(sourceFile);
    const { line, column } = lineAndColumn(sourceFile, start);
    candidates.push({
      file,
      absoluteFile,
      text,
      line,
      column,
      start,
      end: node.end,
      unwrapped,
      codeLine: (lines[line - 1] ?? "").trim(),
    });
  };

  const extraction = extractFromSource(file, source, config);
  for (const occurrence of extraction.keys) {
    if (occurrence.start === undefined || occurrence.end === undefined) continue;
    const { line, column } = lineAndColumn(sourceFile, occurrence.start);
    candidates.push({
      file,
      absoluteFile,
      text: occurrence.key,
      line,
      column,
      start: occurrence.start,
      end: occurrence.end,
      unwrapped: false,
      codeLine: (lines[line - 1] ?? "").trim(),
    });
  }

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      const normalized = normalizeJsxText(node.getText(sourceFile));
      const decoded = decodeJsxEntities(normalized);
      if (decoded !== undefined) add(node, decoded, true);
    } else if (ts.isJsxAttribute(node) && node.initializer) {
      const name = ts.isIdentifier(node.name) ? node.name.text.toLowerCase() : "";
      const initializer = node.initializer;
      if (
        USER_FACING_ATTRIBUTES.has(name) &&
        (ts.isStringLiteral(initializer) ||
          ts.isNoSubstitutionTemplateLiteral(initializer))
      ) {
        const decoded = decodeJsxEntities(initializer.text);
        if (decoded !== undefined) add(initializer, decoded, true);
      }
    } else if (ts.isJsxExpression(node) && node.expression) {
      const expression = node.expression;
      if (
        ts.isStringLiteral(expression) ||
        ts.isNoSubstitutionTemplateLiteral(expression)
      ) {
        add(expression, expression.text, true);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return candidates.sort((a, b) => a.start - b.start);
}

export async function collectSourceDiagnostics(
  config: ResolvedConfig,
): Promise<SourceDiagnostic[]> {
  const files = (await discoverFiles(config)).filter(isSourceFile);
  const diagnostics: SourceDiagnostic[] = [];

  for (const absoluteFile of files) {
    const relativeFile = path.relative(config.cwd, absoluteFile).replace(/\\/g, "/");
    const source = await readFile(absoluteFile, "utf8");
    const candidates = collectCandidates(
      relativeFile,
      absoluteFile,
      source,
      config,
    );

    for (const candidate of candidates) {
      if (candidate.unwrapped) {
        diagnostics.push({
          category: "unwrapped",
          file: candidate.file,
          absoluteFile: candidate.absoluteFile,
          line: candidate.line,
          column: candidate.column,
          text: candidate.text,
          codeLine: candidate.codeLine,
          message: "This user-facing string is not wrapped in a translation call.",
          suggestions: [],
        });
      }
    }

    if (!candidates.length) continue;
    const sections: { candidate: TextCandidate; start: number; end: number }[] = [];
    let combinedText = "";
    for (const candidate of candidates) {
      if (combinedText) combinedText += "\n";
      const start = combinedText.length;
      combinedText += candidate.text;
      sections.push({
        candidate,
        start,
        end: combinedText.length,
      });
    }

    const result = await checkWithLanguageTool(
      combinedText,
      LANGUAGE_TOOL_LANGUAGE,
    );
    for (const match of result.matches) {
      const section = sections.find(
        ({ start, end }) => match.offset >= start && match.offset < end,
      );
      if (!section) continue;
      const category =
        match.issueType?.toLowerCase() === "misspelling" ||
        match.category?.toUpperCase().includes("TYPO")
          ? "spelling"
          : "grammar";
      diagnostics.push({
        category,
        file: section.candidate.file,
        absoluteFile: section.candidate.absoluteFile,
        line: section.candidate.line,
        column: section.candidate.column,
        text: section.candidate.text,
        codeLine: section.candidate.codeLine,
        message: match.message,
        suggestions: match.replacements
          .map((replacement) => replacement.value)
          .filter(Boolean),
      });
    }
  }

  return diagnostics.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      a.category.localeCompare(b.category),
  );
}
