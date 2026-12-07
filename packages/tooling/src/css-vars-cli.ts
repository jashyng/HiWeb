#!/usr/bin/env node
import { checkCssCustomProperties, formatCssVarViolations } from "./css-vars.js";

function parseCliArgs(argv: readonly string[]): {
  rootDir: string;
  srcDir: string;
  allowVars: string[];
  checkFallbackRefs: boolean;
} {
  let rootDir = process.cwd();
  let srcDir = "src";
  const allowVars: string[] = [];
  let checkFallbackRefs = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--root" && argv[i + 1]) {
      rootDir = argv[i + 1]!;
      i += 1;
      continue;
    }
    if (arg === "--src" && argv[i + 1]) {
      srcDir = argv[i + 1]!;
      i += 1;
      continue;
    }
    if (arg === "--allow" && argv[i + 1]) {
      allowVars.push(argv[i + 1]!);
      i += 1;
      continue;
    }
    if (arg === "--check-fallback") {
      checkFallbackRefs = true;
    }
  }

  return { rootDir, srcDir, allowVars, checkFallbackRefs };
}

const parsed = parseCliArgs(process.argv.slice(2));
const violations = checkCssCustomProperties({
  rootDir: parsed.rootDir,
  srcDir: parsed.srcDir,
  allowVars: parsed.allowVars,
  checkFallbackRefs: parsed.checkFallbackRefs,
});

if (violations.length > 0) {
  process.stderr.write(`${formatCssVarViolations(violations)}\n`);
  process.exit(1);
}

process.stdout.write("[hiweb-check-css-vars] ok (0 undefined CSS custom property references)\n");
