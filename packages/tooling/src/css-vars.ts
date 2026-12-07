import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export interface CssVarViolation {
  readonly file: string;
  readonly line: number;
  readonly variable: string;
}

export interface CheckCssCustomPropertiesOptions {
  readonly rootDir?: string;
  readonly srcDir?: string;
  readonly extraCssFiles?: readonly string[];
  readonly allowVars?: readonly string[];
  readonly allowPrefixes?: readonly string[];
  readonly checkFallbackRefs?: boolean;
}

const DEFAULT_ALLOWED_PREFIXES: readonly string[] = ["--tw-"];
const CSS_DECL_RE = /(?<![A-Za-z0-9_-])(--[A-Za-z0-9_-]+)\s*:/g;
const CSS_VAR_REF_RE = /\bvar\(\s*(--[A-Za-z0-9_-]+)\s*(,|\))/g;
const RUNTIME_CSS_VAR_PATTERNS: readonly RegExp[] = [
  /\bvariable\s*:\s*["'](--[A-Za-z0-9_-]+)["']/g,
  /["'](--[A-Za-z0-9_-]+)["']\s*:/g,
  /\bsetProperty\s*\(\s*["'](--[A-Za-z0-9_-]+)["']/g,
];

function stripCssCommentsPreserveLines(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\r\n]/g, " "));
}

function collectFilesByExt(dir: string, exts: ReadonlySet<string>, skipTests: boolean): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist") continue;
      if (skipTests && entry.name === "testing") continue;
      results.push(...collectFilesByExt(fullPath, exts, skipTests));
      continue;
    }
    const ext = path.extname(entry.name);
    if (!exts.has(ext)) continue;
    if (skipTests && (entry.name.includes(".test.") || entry.name.includes(".spec."))) continue;
    results.push(fullPath);
  }
  return results.sort();
}

function collectDeclaredVarsFromCss(cssContent: string, target: Set<string>): void {
  const cleaned = stripCssCommentsPreserveLines(cssContent);
  for (const match of cleaned.matchAll(CSS_DECL_RE)) {
    const name = match[1];
    if (name) target.add(name);
  }
}

function collectRuntimeDeclaredVars(sourceContent: string, target: Set<string>): void {
  for (const pattern of RUNTIME_CSS_VAR_PATTERNS) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    const re = new RegExp(pattern.source, flags);
    for (const match of sourceContent.matchAll(re)) {
      const name = match[1];
      if (name) target.add(name);
    }
  }
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/**
 * 扫描项目 CSS 中的 `var(--...)` 引用，校验其是否在项目 CSS、HiWeb tokens.css 或运行时样式声明中定义。
 */
export function checkCssCustomProperties(options: CheckCssCustomPropertiesOptions = {}): CssVarViolation[] {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const srcRoot = path.resolve(rootDir, options.srcDir ?? "src");
  const cssFiles = collectFilesByExt(srcRoot, new Set([".css"]), false);
  if (cssFiles.length === 0) return [];

  const declaredVars = new Set<string>(options.allowVars ?? []);
  const allowedPrefixes = [...DEFAULT_ALLOWED_PREFIXES, ...(options.allowPrefixes ?? [])];

  const defaultSuiteTokens = path.join(rootDir, "node_modules/@jashyng/hiweb-suite/dist/tokens.css");
  const extraCssCandidates = [
    defaultSuiteTokens,
    ...(options.extraCssFiles ?? []).map((p) => path.resolve(rootDir, p)),
  ];
  for (const cssPath of extraCssCandidates) {
    if (existsSync(cssPath)) {
      collectDeclaredVarsFromCss(readFileSync(cssPath, "utf8"), declaredVars);
    }
  }

  const cssContents = new Map<string, string>();
  for (const cssPath of cssFiles) {
    const raw = readFileSync(cssPath, "utf8");
    const cleaned = stripCssCommentsPreserveLines(raw);
    cssContents.set(cssPath, cleaned);
    collectDeclaredVarsFromCss(cleaned, declaredVars);
  }

  const sourceFiles = collectFilesByExt(srcRoot, new Set([".ts", ".tsx", ".js", ".jsx"]), true);
  for (const srcPath of sourceFiles) {
    collectRuntimeDeclaredVars(readFileSync(srcPath, "utf8"), declaredVars);
  }

  const violations: CssVarViolation[] = [];
  for (const cssPath of cssFiles) {
    const cleaned = cssContents.get(cssPath) ?? "";
    const relFile = path.relative(rootDir, cssPath).split(path.sep).join("/");
    for (const match of cleaned.matchAll(CSS_VAR_REF_RE)) {
      const variable = match[1];
      const separator = match[2];
      if (!variable) continue;
      if (separator === "," && options.checkFallbackRefs !== true) continue;
      if (declaredVars.has(variable)) continue;
      if (allowedPrefixes.some((prefix) => variable.startsWith(prefix))) continue;
      violations.push({
        file: relFile,
        line: lineNumberAt(cleaned, match.index ?? 0),
        variable,
      });
    }
  }

  return violations;
}

/** 格式化 CSS 自定义属性校验失败列表。 */
export function formatCssVarViolations(violations: readonly CssVarViolation[]): string {
  return violations
    .map((v) => `[hiweb-check-css-vars] ${v.file}:${v.line} undefined CSS custom property ${v.variable}`)
    .join("\n");
}
