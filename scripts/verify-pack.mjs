import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(root, "artifacts/manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const rootPkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

const DEV_ONLY_PACKAGES = new Set(["@jashyng/hiweb-contract", "@jashyng/hiweb-tooling"]);

function run(cmd, args, cwd, stdio = "inherit") {
  return execFileSync(cmd, args, { cwd, stdio, encoding: "utf8" });
}

function buildSharedConsumerFiles(consumerDir, pkgSpecs, extraOverrides = {}) {
  const dependencies = {};
  const devDependencies = {};
  for (const [name, ref] of Object.entries(pkgSpecs)) {
    if (DEV_ONLY_PACKAGES.has(name)) devDependencies[name] = ref;
    else dependencies[name] = ref;
  }

  const consumerPkg = {
    name: "hiweb-consumer-smoke",
    version: "0.0.0",
    private: true,
    type: "module",
    packageManager: rootPkg.packageManager,
    dependencies: {
      ...dependencies,
      "@base-ui/react": rootPkg.devDependencies["@base-ui/react"],
      "class-variance-authority": rootPkg.devDependencies["class-variance-authority"],
      clsx: rootPkg.devDependencies.clsx,
      "lucide-react": rootPkg.devDependencies["lucide-react"],
      next: rootPkg.devDependencies.next,
      react: rootPkg.devDependencies.react,
      "react-dom": rootPkg.devDependencies["react-dom"],
      "server-only": rootPkg.devDependencies["server-only"],
      sonner: rootPkg.devDependencies.sonner,
      "tailwind-merge": rootPkg.devDependencies["tailwind-merge"],
      tailwindcss: rootPkg.devDependencies.tailwindcss,
      "tw-animate-css": rootPkg.devDependencies["tw-animate-css"],
      zod: rootPkg.devDependencies.zod,
    },
    devDependencies: {
      ...devDependencies,
      "@tailwindcss/postcss": rootPkg.devDependencies["@tailwindcss/postcss"],
      "@types/node": rootPkg.devDependencies["@types/node"],
      "@types/react": rootPkg.devDependencies["@types/react"],
      "@types/react-dom": rootPkg.devDependencies["@types/react-dom"],
      "@vitejs/plugin-react": rootPkg.devDependencies["@vitejs/plugin-react"],
      typescript: rootPkg.devDependencies.typescript,
      vite: rootPkg.devDependencies.vite,
    },
    ...extraOverrides,
  };

  writeFileSync(path.join(consumerDir, "package.json"), `${JSON.stringify(consumerPkg, null, 2)}\n`);
  writeFileSync(
    path.join(consumerDir, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2023",
          module: "ESNext",
          moduleResolution: "bundler",
          jsx: "react-jsx",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
        },
        include: ["src/**/*.ts", "src/**/*.tsx"],
      },
      null,
      2,
    ),
  );

  mkdirSync(path.join(consumerDir, "src"), { recursive: true });
  writeFileSync(path.join(consumerDir, "src/vite-env.d.ts"), `/// <reference types="vite/client" />\n`);
  writeFileSync(
    path.join(consumerDir, "src/styles.css"),
    `@import "tailwindcss";\n@import "tw-animate-css";\n@import "@jashyng/hiweb-suite/tokens.css";\n.env-smoke { color: var(--primary); }\n`,
  );
  writeFileSync(
    path.join(consumerDir, "src/index.html"),
    `<!doctype html><html><head><script type="module" src="/src/app.tsx"></script></head><body><div id="root"></div></body></html>\n`,
  );
  writeFileSync(
    path.join(consumerDir, "src/app.tsx"),
    `import "./styles.css";
import { createLogger } from "@jashyng/hiweb-base/logger";
import { sanitizeNextPath } from "@jashyng/hiweb-core/url";
import { createBrowserApiClient } from "@jashyng/hiweb-net/browser-client";
import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@jashyng/hiweb-suite/accordion";
import { Button } from "@jashyng/hiweb-suite/button";
import { Callout } from "@jashyng/hiweb-suite/callout";
import { Checkbox } from "@jashyng/hiweb-suite/checkbox";
import { cn, mergeSlotClassName, type SlotClassName } from "@jashyng/hiweb-suite/cn";
import { ConfirmDialog } from "@jashyng/hiweb-suite/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@jashyng/hiweb-suite/dropdown-menu";
import { ScrollableTable } from "@jashyng/hiweb-suite/scrollable-table";
import { SuiteAppShell } from "@jashyng/hiweb-suite/shell";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@jashyng/hiweb-suite/table";
import { TableRowActions } from "@jashyng/hiweb-suite/table-row-actions";
import { SuiteThemeToggle, ThemeProvider } from "@jashyng/hiweb-suite/theme";
import { useDebouncedSearch } from "@jashyng/hiweb-suite/use-debounced-search";
import { useZoomPan, ZoomPanViewport } from "@jashyng/hiweb-suite/zoom-pan-viewport";

const logger = createLogger({ service: "smoke" });
logger.info("boot", { next: sanitizeNextPath("/ok") });
void createBrowserApiClient();
void createBrowserStore({ namespace: "smoke" });
const smokeSlotClass: SlotClassName<{ open: boolean }> = (state) => (state.open ? "px-4" : undefined);
void [cn("px-2", "px-4"), mergeSlotClassName("px-2", smokeSlotClass)];

export function Demo() {
  const search = useDebouncedSearch({ committedValue: "", onCommit: () => {} });
  const zoomPan = useZoomPan({
    active: true,
    focusTarget: { contentWidth: 400, contentHeight: 300, focusX: 200, focusY: 150 },
  });
  return (
    <ThemeProvider namespace="smoke">
      <SuiteAppShell currentPath="/" brand={<span>Brand</span>} navItems={[{ key: "h", href: "/", label: "Home" }]} headerRight={<SuiteThemeToggle />}>
        <Button onClick={() => search.flushNow()}>HiWeb {search.value}</Button>
        <DropdownMenu>
          <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>General</DropdownMenuLabel>
              <DropdownMenuItem className={(state) => (state.highlighted ? "px-3" : undefined)}>Edit</DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Callout tone="info" title="Notice">
          Smoke callout content
        </Callout>
        <Accordion defaultValue={["faq-1"]}>
          <AccordionItem value="faq-1">
            <AccordionTrigger>Question</AccordionTrigger>
            <AccordionContent>Answer</AccordionContent>
          </AccordionItem>
        </Accordion>
        <Checkbox checked={false} onCheckedChange={() => {}} />
        <ScrollableTable label="Smoke table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Row</TableCell>
                <TableCell>
                  <TableRowActions
                    rowLabel="Row"
                    actions={[
                      { key: "open", label: "Open", href: "/rows/1" },
                      { key: "edit", label: "Edit", onClick: () => {} },
                      { key: "archive", label: "Archive", group: "status", onClick: () => {} },
                      { key: "delete", label: "Delete", group: "danger", onClick: () => {} },
                    ]}
                  />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </ScrollableTable>
        <ZoomPanViewport controller={zoomPan} contentWidth={400} contentHeight={300}>
          <span>Viewport</span>
        </ZoomPanViewport>
        <ConfirmDialog open={false} onOpenChange={() => {}} title="Confirm" onConfirm={() => {}} />
      </SuiteAppShell>
    </ThemeProvider>
  );
}
`,
  );
  writeFileSync(
    path.join(consumerDir, "src/server-check.ts"),
    `import { createExpiredSessionRedirect } from "@jashyng/hiweb-next/bff";
import { applySecurityHeaders, buildSecurityHeaders } from "@jashyng/hiweb-next/headers";
import { createSessionProxyHandler } from "@jashyng/hiweb-next/proxy";
import { runServerPageQuery } from "@jashyng/hiweb-next/rsc";
import { parseOpenApiDocument } from "@jashyng/hiweb-contract";
import { checkCssCustomProperties } from "@jashyng/hiweb-tooling/css-vars";
import { createCodeQualityRules, createLayeredImportRestrictions } from "@jashyng/hiweb-tooling/eslint";

void [
  createExpiredSessionRedirect,
  applySecurityHeaders,
  buildSecurityHeaders,
  createSessionProxyHandler,
  runServerPageQuery,
  parseOpenApiDocument,
  checkCssCustomProperties,
  createLayeredImportRestrictions,
  createCodeQualityRules,
];
`,
  );
  writeFileSync(
    path.join(consumerDir, "vite.config.mjs"),
    `import tailwindcss from "@tailwindcss/postcss";
import react from "@vitejs/plugin-react";
export default {
  plugins: [react()],
  css: { postcss: { plugins: [tailwindcss()] } },
  build: { outDir: "dist", rollupOptions: { input: "src/app.tsx" } },
};
`,
  );
  writeFileSync(
    path.join(consumerDir, "runtime-smoke.mjs"),
    `import assert from "node:assert/strict";
import { createLogger } from "@jashyng/hiweb-base/logger";
import { createSessionCipher } from "@jashyng/hiweb-core/session-crypto";
import { sanitizeNextPath } from "@jashyng/hiweb-core/url";
import { createStandardEnvelopeDecoder } from "@jashyng/hiweb-net/envelope";
import { buildSecurityHeaders } from "@jashyng/hiweb-next/headers";
import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
import { cn, mergeSlotClassName } from "@jashyng/hiweb-suite/cn";
import { createThemeInitScript } from "@jashyng/hiweb-suite/theme-script";
import { parseOpenApiDocument } from "@jashyng/hiweb-contract";
import { checkCssCustomProperties } from "@jashyng/hiweb-tooling/css-vars";
import { createCodeQualityRules, createLayeredImportRestrictions } from "@jashyng/hiweb-tooling/eslint";
import { createPrettierPreset } from "@jashyng/hiweb-tooling/prettier";

const lines = [];
createLogger({
  service: "smoke",
  lockedKeys: ["serviceEnv"],
  getLockedContext: () => ({ serviceEnv: "test" }),
  sink: (_e, s) => lines.push(s),
}).info("ok", { token: "abc", service: "evil", serviceEnv: "production" });
const parsedLog = JSON.parse(lines[0]);
assert.equal(parsedLog.token, "[REDACTED]");
assert.equal(parsedLog.service, "smoke");
assert.equal(parsedLog.serviceEnv, "test");

const cipher = createSessionCipher({ secret: "0123456789abcdef0123456789abcdef", keyPrefix: "s", validate: (r) => r });
const sealed = await cipher.seal({ user: "u1" });
assert.deepEqual(await cipher.open(sealed), { user: "u1" });
assert.equal(sanitizeNextPath("https://evil.com"), "/");
assert.equal(createStandardEnvelopeDecoder().decode(200, true, { code: 200, message: "ok", data: 1 }, "err").ok, true);
assert.equal(buildSecurityHeaders()["content-security-policy"], "frame-ancestors 'none'");
const store = createBrowserStore({ namespace: "smoke" });
store.set("k", 123);
assert.equal(store.get("k"), 123);
assert.equal(cn("px-2", "px-4"), "px-4");
assert.equal(mergeSlotClassName("py-2", "py-4"), "py-4");
assert.equal(mergeSlotClassName("py-2", (s) => (s.open ? "py-4" : undefined))({ open: true }), "py-4");
assert.ok(createThemeInitScript({ namespace: "smoke" }).includes("smoke:theme"));
assert.ok(parseOpenApiDocument("openapi: 3.1.0\\npaths: {}").paths);
assert.ok(createLayeredImportRestrictions().length >= 8);
assert.equal(createCodeQualityRules()[0].rules["max-lines"][1].max, 400);
assert.equal(createPrettierPreset().printWidth, 120);
assert.deepEqual(checkCssCustomProperties({ rootDir: process.cwd() }), []);
console.log("runtime-smoke: ok");
`,
  );
}

function assertBuiltArtifactsInConsumer(consumerDir) {
  for (const clientFile of [
    "accordion.js",
    "dialog.js",
    "confirm-dialog.js",
    "checkbox.js",
    "dropdown-menu.js",
    "scrollable-table.js",
    "table-row-actions.js",
    "use-debounced-search.js",
    "zoom-pan-viewport.js",
  ]) {
    const dist = readFileSync(path.join(consumerDir, "node_modules/@jashyng/hiweb-suite/dist", clientFile), "utf8");
    if (!dist.startsWith('"use client";') && !dist.startsWith("'use client';")) {
      throw new Error(`${clientFile} lost leading 'use client' directive`);
    }
  }
  const calloutDist = readFileSync(path.join(consumerDir, "node_modules/@jashyng/hiweb-suite/dist/callout.js"), "utf8");
  if (calloutDist.startsWith('"use client"') || calloutDist.startsWith("'use client'")) {
    throw new Error("callout.js should remain Server Component compatible without 'use client' directive");
  }
  const bffDist = readFileSync(path.join(consumerDir, "node_modules/@jashyng/hiweb-next/dist/bff.js"), "utf8");
  if (!bffDist.startsWith('import "server-only";')) {
    throw new Error("bff.js lost leading import 'server-only'");
  }
  const tokensDist = readFileSync(path.join(consumerDir, "node_modules/@jashyng/hiweb-suite/dist/tokens.css"), "utf8");
  if (!tokensDist.includes('@source "./";')) {
    throw new Error("tokens.css missing @source directive");
  }

  run("./node_modules/.bin/tsc", ["--noEmit"], consumerDir);
  run("node", ["runtime-smoke.mjs"], consumerDir);
  run("./node_modules/.bin/hiweb-check-css-vars", ["--root", consumerDir], consumerDir);
  run("./node_modules/.bin/vite", ["build", "--config", "vite.config.mjs"], consumerDir);

  const distAssets = path.join(consumerDir, "dist/assets");
  const cssFile = readdirSync(distAssets).find((f) => f.endsWith(".css"));
  if (!cssFile) throw new Error("Vite build produced no CSS bundle");
  const cssOut = readFileSync(path.join(distAssets, cssFile), "utf8");
  if (!cssOut.includes("--primary") || !cssOut.includes(".bg-primary") || !cssOut.includes(".rounded-xl")) {
    throw new Error("Tailwind v4 did not compile tokens or suite utility classes");
  }
  if (
    !cssOut.includes(".bg-status-info-bg") ||
    !cssOut.includes("accordion-content") ||
    !cssOut.includes("prefers-reduced-motion:reduce")
  ) {
    throw new Error("Tailwind v4 did not compile Callout status classes or Accordion print/reduced-motion CSS");
  }
}

function verifyPnpmConsumerWithGuard() {
  const sandboxDir = mkdtempSync(path.join(os.tmpdir(), "hiweb-pnpm-smoke-"));
  try {
    const fakeHiwebDir = path.join(sandboxDir, "HiWeb");
    mkdirSync(path.join(fakeHiwebDir, "scripts"), { recursive: true });
    cpSync(path.join(root, "artifacts"), path.join(fakeHiwebDir, "artifacts"), { recursive: true });
    cpSync(path.join(root, "scripts/hiweb-guard.mjs"), path.join(fakeHiwebDir, "scripts/hiweb-guard.mjs"));
    for (const pkgDirName of readdirSync(path.join(root, "packages"))) {
      const srcPkgJson = path.join(root, "packages", pkgDirName, "package.json");
      if (!existsSync(srcPkgJson)) continue;
      mkdirSync(path.join(fakeHiwebDir, "packages", pkgDirName), { recursive: true });
      cpSync(srcPkgJson, path.join(fakeHiwebDir, "packages", pkgDirName, "package.json"));
    }
    run("git", ["init", "-b", "dev"], fakeHiwebDir, "pipe");
    run("git", ["config", "user.name", "Smoke"], fakeHiwebDir, "pipe");
    run("git", ["config", "user.email", "smoke@example.com"], fakeHiwebDir, "pipe");
    run("git", ["add", "."], fakeHiwebDir, "pipe");
    run("git", ["commit", "-m", "init"], fakeHiwebDir, "pipe");

    const consumerDir = path.join(sandboxDir, "pnpm-consumer");
    mkdirSync(path.join(consumerDir, "scripts"), { recursive: true });
    cpSync(path.join(root, "scripts/hiweb-guard.mjs"), path.join(consumerDir, "scripts/hiweb-guard.mjs"));
    writeFileSync(path.join(consumerDir, ".gitignore"), "node_modules/\ndist/\n", "utf8");

    const pkgSpecs = {};
    for (const name of Object.keys(manifest.packages)) {
      pkgSpecs[name] = "file:./vendor/hiweb/placeholder.tgz";
    }
    buildSharedConsumerFiles(consumerDir, pkgSpecs);
    writeFileSync(
      path.join(consumerDir, "pnpm-workspace.yaml"),
      `saveExact: true\nminimumReleaseAge: 1440\noverrides:\n  react: "${rootPkg.devDependencies.react}"\n`,
      "utf8",
    );

    run("git", ["init", "-b", "dev"], consumerDir, "pipe");
    run("git", ["config", "user.name", "Smoke"], consumerDir, "pipe");
    run("git", ["config", "user.email", "smoke@example.com"], consumerDir, "pipe");
    run("git", ["add", "."], consumerDir, "pipe");
    run("git", ["commit", "-m", "init consumer"], consumerDir, "pipe");

    // 1. hiweb-guard --sync 同步权威脚本、.tgz、hiweb.lock.json 与 pnpm-workspace.yaml#overrides
    run("node", ["scripts/hiweb-guard.mjs", "--sync"], consumerDir);
    // 2. pnpm install 生成 pnpm-lock.yaml 并校验本地离线安装
    run("pnpm", ["install", "--prefer-offline", "--ignore-scripts"], consumerDir);
    // 3. 有同级 HiWeb 时校验通过
    run("node", ["scripts/hiweb-guard.mjs", "--verify"], consumerDir);

    run("git", ["add", "."], consumerDir, "pipe");
    run("git", ["commit", "-m", "synced hiweb"], consumerDir, "pipe");

    // 4. 嵌套 linked worktree 环境下自动回落解析主工作区同级 HiWeb 校验通过
    const nestedDir = path.join(sandboxDir, "nested");
    mkdirSync(nestedDir, { recursive: true });
    const wtDir = path.join(nestedDir, "wt-consumer");
    run("git", ["worktree", "add", "-b", "feat/smoke", wtDir], consumerDir, "pipe");
    run("node", ["scripts/hiweb-guard.mjs", "--verify"], wtDir);

    // 5. 移除同级 HiWeb 后执行单仓离线校验与 frozen-lockfile 安装
    rmSync(fakeHiwebDir, { recursive: true, force: true });
    run("node", ["scripts/hiweb-guard.mjs", "--verify"], consumerDir);
    run("pnpm", ["install", "--frozen-lockfile", "--offline", "--ignore-scripts"], consumerDir);

    assertBuiltArtifactsInConsumer(consumerDir);
  } finally {
    rmSync(sandboxDir, { recursive: true, force: true });
  }
}

function verifyNpmConsumer() {
  const tempDir = mkdtempSync(path.join(os.tmpdir(), "hiweb-npm-smoke-"));
  try {
    const pkgSpecs = {};
    const overrides = {};
    for (const [name, info] of Object.entries(manifest.packages)) {
      const absTgz = path.join(root, "artifacts/tgz", info.tarball);
      if (!existsSync(absTgz)) throw new Error(`Missing tarball: ${absTgz}`);
      const fileRef = `file:${absTgz}`;
      pkgSpecs[name] = fileRef;
      overrides[name] = fileRef;
    }

    buildSharedConsumerFiles(tempDir, pkgSpecs, { overrides });
    run("npm", ["install", "--prefer-offline", "--no-audit", "--no-fund"], tempDir, "pipe");
    assertBuiltArtifactsInConsumer(tempDir);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}

verifyPnpmConsumerWithGuard();
verifyNpmConsumer();
console.log("verify-pack: ok (pnpm + hiweb-guard + npm consumers, tsc, directives, and Vite + Tailwind v4 verified)");
