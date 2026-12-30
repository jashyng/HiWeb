import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { checkCssCustomProperties, formatCssVarViolations } from "./css-vars.js";
import { createCodeQualityRules, createLayeredImportRestrictions } from "./eslint.js";
import { createPrettierPreset } from "./prettier.js";
import { createVitestTestConfig } from "./vitest.js";

function lintImports(
  code: string,
  filename: string,
  options: Parameters<typeof createLayeredImportRestrictions>[0] = {},
) {
  const linter = new Linter({ configType: "flat" });
  const configs = [
    {
      files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
    },
    ...createLayeredImportRestrictions(options),
  ];
  return linter.verify(code, configs as Linter.Config[], { filename });
}

function lintQuality(code: string, filename: string, options: Parameters<typeof createCodeQualityRules>[0] = {}) {
  const linter = new Linter({ configType: "flat" });
  const configs = [
    {
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { ecmaFeatures: { jsx: true } },
      },
      plugins: {
        "@typescript-eslint": tseslint.plugin,
      },
    },
    ...createCodeQualityRules({ jsxMaxDepth: false, ...options }),
  ];
  return linter.verify(code, configs as Linter.Config[], { filename });
}

describe("tooling presets", () => {
  it("createLayeredImportRestrictions（配置 S）强制五层矩阵与双公开入口", () => {
    // 1. 路由层：page.tsx / layout.tsx 允许公共入口与 server.ts，禁止深层、三级相对与非 UI hiweb 包
    expect(
      lintImports(
        `import { OrderList } from "@/features/orders";
         import { getOrders } from "@/features/orders/server";
         import { UserBadge } from "@/entities/user";
         import { cn } from "@/shared/lib/cn";
         import { env } from "@/server/env";
         import { Button } from "@jashyng/hiweb-suite/button";
         void [OrderList, getOrders, UserBadge, cn, env, Button];`,
        "src/app/(dashboard)/orders/page.tsx",
      ),
    ).toEqual([]);

    const pageViolations = lintImports(
      `import { OrderTable } from "@/features/orders/components/order-table";
       import { query } from "@/features/orders/server/queries";
       import { schema } from "@/entities/user/schema";
       import { x } from "../../../features/orders";
       import { createBrowserApiClient } from "@jashyng/hiweb-net/browser-client";
       import { bff } from "@jashyng/hiweb-next/bff";
       void [OrderTable, query, schema, x, createBrowserApiClient, bff];`,
      "src/app/(dashboard)/orders/page.tsx",
    );
    expect(pageViolations.map((m) => m.ruleId)).toEqual([
      "no-restricted-imports",
      "no-restricted-imports",
      "no-restricted-imports",
      "no-restricted-imports",
      "no-restricted-imports",
      "no-restricted-imports",
    ]);

    const layoutViolations = lintImports(
      `import { sanitizeNextPath } from "@jashyng/hiweb-core/url";
       void sanitizeNextPath;`,
      "src/app/layout.tsx",
    );
    expect(layoutViolations).toHaveLength(1);

    const appHelperViolations = lintImports(
      `import { createLogger } from "@jashyng/hiweb-base/logger";
       void createLogger;`,
      "src/app/orders/helpers.ts",
    );
    expect(appHelperViolations).toHaveLength(1);

    // 路由 API route.ts 允许使用 @jashyng/hiweb-next/bff，但仍禁止功能内部深层导入
    expect(
      lintImports(
        `import { parseJsonBody } from "@jashyng/hiweb-next/bff";
         import { saveOrder } from "@/features/orders/server";
         void [parseJsonBody, saveOrder];`,
        "src/app/api/orders/route.ts",
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { saveOrder } from "@/features/orders/server/mutations";
         void saveOrder;`,
        "src/app/api/orders/route.ts",
      ),
    ).toHaveLength(1);

    // 2. 功能服务端入口与 server/ 目录：允许导入 ./server/* 与 @/server/*，禁止深层跨功能、app 与非 UI hiweb
    expect(
      lintImports(
        `import "server-only";
         import { getOrderList } from "./server/queries";
         import { env } from "@/server/env";
         import { getUser } from "@/features/users/server";
         export { getOrderList, env, getUser };`,
        "src/features/orders/server.ts",
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { Page } from "@/app/page";
         import { Card } from "@/features/users/components/card";
         import { createUpstreamClient } from "@jashyng/hiweb-net/upstream-client";
         void [Page, Card, createUpstreamClient];`,
        "src/features/orders/server/queries.ts",
      ),
    ).toHaveLength(3);

    // 3. 功能客户端代码：禁止 ./server/*、@/server/*、@/features/*/server、@jashyng/hiweb-next/* 与非 UI hiweb
    expect(
      lintImports(
        `import { Table } from "@jashyng/hiweb-suite/table";
         import { UserBadge } from "@/entities/user";
         import { api } from "@/shared/api/http";
         import { useOrders } from "../hooks/use-orders";
         void [Table, UserBadge, api, useOrders];`,
        "src/features/orders/components/order-table.tsx",
      ),
    ).toEqual([]);

    // actions.ts 允许导入 ./server/* 与 @/server/*
    expect(
      lintImports(
        `"use server";
         import { saveOrder } from "./server/mutations";
         import { env } from "@/server/env";
         void [saveOrder, env];`,
        "src/features/orders/actions.ts",
      ),
    ).toEqual([]);

    for (const clientFile of [
      "src/features/orders/index.ts",
      "src/features/orders/helpers.ts",
      "src/features/orders/components/order-table.tsx",
      "src/features/orders/hooks/use-orders.ts",
      "src/features/orders/model/reducer.ts",
      "src/features/orders/api/queries.ts",
    ]) {
      const violations = lintImports(
        `import { q } from "./server/queries";
         import { q2 } from "../server/queries";
         import { env } from "@/server/env";
         import { s } from "@/features/users/server";
         import { bff } from "@jashyng/hiweb-next/bff";
         import { createLogger } from "@jashyng/hiweb-base/logger";
         void [q, q2, env, s, bff, createLogger];`,
        clientFile,
      );
      expect(violations, `${clientFile} 应拦截全部 6 处违规导入`).toHaveLength(6);
    }

    // extraFeaturePatterns 同步继承到功能客户端文件
    expect(
      lintImports(`import { x } from "axios"; void x;`, "src/features/orders/components/order-table.tsx", {
        extraFeaturePatterns: [{ regex: "^axios$", message: "请使用统一 HTTP 适配层" }],
      }),
    ).toHaveLength(1);

    // 4. 实体层：禁止 app / features / server / 实体深层 / 非 UI hiweb
    expect(
      lintImports(
        `import { Badge } from "@jashyng/hiweb-suite/badge";
         import { formatDate } from "@/shared/lib/format";
         void [Badge, formatDate];`,
        "src/entities/user/index.ts",
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { Order } from "@/features/orders";
         import { Item } from "@/entities/order/item";
         import { env } from "@/server/env";
         import { createLogger } from "@jashyng/hiweb-base/logger";
         void [Order, Item, env, createLogger];`,
        "src/entities/user/index.ts",
      ),
    ).toHaveLength(4);

    // 5. 共享层：shared/api 与 shared/lib 允许适配非 UI hiweb，shared/ui 与 shared/hooks 仅限 hiweb-suite
    expect(
      lintImports(
        `import { createBrowserApiClient } from "@jashyng/hiweb-net/browser-client";
         import { createLogger } from "@jashyng/hiweb-base/logger";
         void [createBrowserApiClient, createLogger];`,
        "src/shared/api/http.ts",
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { createBrowserApiClient } from "@jashyng/hiweb-net/browser-client";
         import { Button } from "@jashyng/hiweb-suite/button";
         void [createBrowserApiClient, Button];`,
        "src/shared/ui/custom-button.tsx",
      ),
    ).toHaveLength(1);
    expect(
      lintImports(
        `import { env } from "@/server/env";
         import { User } from "@/entities/user";
         import { Order } from "@/features/orders";
         void [env, User, Order];`,
        "src/shared/lib/cn.ts",
      ),
    ).toHaveLength(3);

    // 6. 服务端基础层：允许 @/shared 与 @jashyng/hiweb-*，禁止逆向依赖 app/features/entities
    expect(
      lintImports(
        `import { createDeploymentGuard } from "@jashyng/hiweb-core/deployment";
         import { formatDate } from "@/shared/lib/format";
         void [createDeploymentGuard, formatDate];`,
        "src/server/deployment.ts",
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { Order } from "@/features/orders";
         import { User } from "@/entities/user";
         void [Order, User];`,
        "src/server/env.ts",
      ),
    ).toHaveLength(2);

    // 7. 测试文件默认豁免
    expect(
      lintImports(
        `import { getOrders } from "@/features/orders/server/queries";
         void getOrders;`,
        "src/features/orders/order.test.tsx",
      ),
    ).toEqual([]);
  });

  it("createLayeredImportRestrictions（配置 C / SPA）约束 routes 并全面禁止 server", () => {
    const violations = lintImports(
      `import { s } from "@/features/orders/server";
       import { internal } from "@/features/orders/components/list";
       import { env } from "@/server/env";
       import { api } from "@jashyng/hiweb-net/browser-client";
       void [s, internal, env, api];`,
      "src/routes/orders.tsx",
      { runtime: "spa" },
    );
    expect(violations).toHaveLength(4);

    const routeViolationInFeature = lintImports(
      `import { Route } from "@/routes/orders";
       void Route;`,
      "src/features/orders/components/list.tsx",
      { runtime: "spa" },
    );
    expect(routeViolationInFeature).toHaveLength(1);
  });

  it("createLayeredImportRestrictions（配置 C 静态内容站）对无后端 API 的静态内容模块与页面路由开箱兼容无误报", () => {
    const spaStaticOptions = { runtime: "spa" as const, ignores: ["src/routeTree.gen.ts"] };

    // 1. 路由入口与嵌套内容页：允许导入功能公开入口、实体公开入口、共享模块、静态内容源与 hiweb-suite UI 子路径
    expect(
      lintImports(
        `import { GuidePage, TableOfContents } from "@/features/guides";
         import { GuideMeta } from "@/entities/guide";
         import { siteConfig } from "@/shared/config/site";
         import { themeStorage } from "@/shared/lib/storage";
         import { chapters } from "@/content/chapters";
         import { Callout } from "@jashyng/hiweb-suite/callout";
         import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@jashyng/hiweb-suite/accordion";
         import { ThemeProvider } from "@jashyng/hiweb-suite/theme";
         void [GuidePage, TableOfContents, GuideMeta, siteConfig, themeStorage, chapters, Callout, Accordion, AccordionContent, AccordionItem, AccordionTrigger, ThemeProvider];`,
        "src/routes/guides/$section/$slug.tsx",
        spaStaticOptions,
      ),
    ).toEqual([]);

    // 路由根装配文件（src/app/router.tsx）允许组合 routes 与 routeTree.gen
    expect(
      lintImports(
        `import { routeTree } from "../routeTree.gen";
         import { Providers } from "@/app/providers";
         import { siteConfig } from "@/shared/config/site";
         void [routeTree, Providers, siteConfig];`,
        "src/app/router.tsx",
        spaStaticOptions,
      ),
    ).toEqual([]);

    // 顶层静态内容模块与自动生成的 routeTree.gen.ts 均不触发误报
    expect(
      lintImports(
        `import { Route as GuideRoute } from "./routes/guides/$section/$slug";
         void GuideRoute;`,
        "src/routeTree.gen.ts",
        spaStaticOptions,
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { Callout } from "@jashyng/hiweb-suite/callout";
         export const chapters = [{ slug: "intro", component: Callout }];`,
        "src/content/chapters.ts",
        spaStaticOptions,
      ),
    ).toEqual([]);

    // 2. 静态内容功能模块（model 纯函数与展示组件）：允许同功能相对导入（含 server-guide 等非 server 目录名）、实体入口、共享工具与 hiweb-suite
    expect(
      lintImports(
        `import { Callout } from "@jashyng/hiweb-suite/callout";
         import { Accordion } from "@jashyng/hiweb-suite/accordion";
         import { GuideMeta } from "@/entities/guide";
         import { formatSlug } from "@/shared/lib/slug";
         import { buildToc } from "../model/toc";
         import { serverGuideSection } from "../model/server-guide";
         void [Callout, Accordion, GuideMeta, formatSlug, buildToc, serverGuideSection];`,
        "src/features/guides/components/article-view.tsx",
        spaStaticOptions,
      ),
    ).toEqual([]);

    // 3. 共享非 UI 适配层（shared/lib、shared/config）允许封装 hiweb-store / hiweb-base，shared/ui 仅限 hiweb-suite
    expect(
      lintImports(
        `import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
         import { createDateFormatter } from "@jashyng/hiweb-base/format";
         void [createBrowserStore, createDateFormatter];`,
        "src/shared/lib/storage.ts",
        spaStaticOptions,
      ),
    ).toEqual([]);
    expect(
      lintImports(
        `import { Callout } from "@jashyng/hiweb-suite/callout";
         void Callout;`,
        "src/shared/ui/notice-banner.tsx",
        spaStaticOptions,
      ),
    ).toEqual([]);

    // 4. 负向红线仍精确阻断：页面/功能直引非 UI hiweb 包、hiweb-next、跨功能深层导入、逆向依赖 routes 与 server 层
    expect(
      lintImports(
        `import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
         import { buildSecurityHeaders } from "@jashyng/hiweb-next/headers";
         import { raw } from "@/features/search/model/index-builder";
         import { env } from "@/server/env";
         void [createBrowserStore, buildSecurityHeaders, raw, env];`,
        "src/routes/search.tsx",
        spaStaticOptions,
      ),
    ).toHaveLength(4);

    expect(
      lintImports(
        `import { Route } from "@/routes/guides/$section/$slug";
         import { internal } from "@/features/search/components/search-box";
         import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
         void [Route, internal, createBrowserStore];`,
        "src/features/guides/model/toc.ts",
        spaStaticOptions,
      ),
    ).toHaveLength(3);

    expect(
      lintImports(
        `import { createBrowserStore } from "@jashyng/hiweb-store/browser-store";
         import { GuidePage } from "@/features/guides";
         void [createBrowserStore, GuidePage];`,
        "src/shared/ui/notice-banner.tsx",
        spaStaticOptions,
      ),
    ).toHaveLength(2);
  });

  it("createCodeQualityRules 强制 3.0 规模上限与质量规则并支持豁免", () => {
    const longBody = Array.from({ length: 155 }, (_, i) => `  const v${i} = ${i};`).join("\n");
    const longFile = Array.from({ length: 405 }, (_, i) => `export const c${i} = ${i};`).join("\n");

    const fnViolations = lintQuality(
      `console.log("debug");\nexport function tooLong(x: any) {\n${longBody}\n  return x;\n}\n`,
      "src/features/orders/view.ts",
    );
    const ruleIds = new Set(fnViolations.map((m) => m.ruleId));
    expect(ruleIds.has("no-console")).toBe(true);
    expect(ruleIds.has("max-lines-per-function")).toBe(true);
    expect(ruleIds.has("@typescript-eslint/no-explicit-any")).toBe(true);

    const fileViolations = lintQuality(longFile, "src/features/orders/big.ts");
    expect(fileViolations.some((m) => m.ruleId === "max-lines")).toBe(true);

    // 复杂度与嵌套深度检查
    const complexFn = `export function complex(a: number) {
      if (a > 0) { if (a > 1) { if (a > 2) { if (a > 3) { if (a > 4) { return 1; } } } } }
      return a === 1 ? 1 : a === 2 ? 2 : a === 3 ? 3 : a === 4 ? 4 : a === 5 ? 5 : a === 6 ? 6 : a === 7 ? 7 : a === 8 ? 8 : a === 9 ? 9 : a === 10 ? 10 : a === 11 ? 11 : 0;
    }`;
    const complexViolations = lintQuality(complexFn, "src/features/orders/logic.ts");
    expect(complexViolations.some((m) => m.ruleId === "max-depth")).toBe(true);
    expect(complexViolations.some((m) => m.ruleId === "complexity")).toBe(true);

    // shared/ui 与 logger 豁免
    expect(lintQuality(longFile, "src/shared/ui/data-table.tsx")).toEqual([]);
    expect(lintQuality(`console.log("ok");\n`, "src/server/logger.ts")).toEqual([]);

    // 默认包含 react/jsx-max-depth 且支持关闭或调级
    const defaultRules = createCodeQualityRules();
    expect(defaultRules[0]?.rules?.["react/jsx-max-depth"]).toEqual(["warn", { max: 6 }]);
  });

  it("Prettier 与 Vitest 预设保持正确", () => {
    const prettier = createPrettierPreset({ tailwindStylesheet: "./src/app/globals.css" });
    expect(prettier.printWidth).toBe(120);
    expect(prettier.plugins).toEqual(["prettier-plugin-tailwindcss"]);

    const vitest = createVitestTestConfig({ setupFiles: ["./vitest.setup.ts"] });
    expect(vitest.environment).toBe("jsdom");
    expect(vitest.restoreMocks).toBe(true);
  });

  it("checkCssCustomProperties 识别本地、tokens.css 与运行时声明并拦截未定义引用", () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "hiweb-css-vars-"));
    try {
      mkdirSync(path.join(tmpDir, "src/app"), { recursive: true });
      mkdirSync(path.join(tmpDir, "node_modules/@jashyng/hiweb-suite/dist"), { recursive: true });
      writeFileSync(
        path.join(tmpDir, "node_modules/@jashyng/hiweb-suite/dist/tokens.css"),
        ":root { --primary: oklch(0.5 0.1 250); }\n",
      );
      writeFileSync(
        path.join(tmpDir, "src/app/layout.tsx"),
        `const font = { variable: "--font-demo" };\nconst themeVars = { "--brand-accent": "#000" };\nvoid [font, themeVars];\n`,
      );
      writeFileSync(
        path.join(tmpDir, "src/app/globals.css"),
        [
          ":root {",
          "  --env-test-bg: #fff;",
          "}",
          "/* var(--commented-out) 不应报警 */",
          ".ok-banner {",
          "  color: var(--primary);",
          "  background: var(--env-test-bg);",
          "  font-family: var(--font-demo);",
          "  border-color: var(--brand-accent);",
          "  outline-color: var(--missing-with-fallback, #111);",
          "  box-shadow: var(--tw-shadow);",
          "}",
          ".broken-banner {",
          "  background: var(--env-legacy-bg);",
          "}",
        ].join("\n"),
      );

      const violations = checkCssCustomProperties({ rootDir: tmpDir });
      expect(violations).toEqual([
        {
          file: "src/app/globals.css",
          line: 14,
          variable: "--env-legacy-bg",
        },
      ]);
      expect(formatCssVarViolations(violations)).toBe(
        "[hiweb-check-css-vars] src/app/globals.css:14 undefined CSS custom property --env-legacy-bg",
      );
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
