# UI 组件、设计令牌与主题契约

本规范约束 `@jashyng/hiweb-suite` 的设计令牌、主题管理与通用组件实现。

## 1. 设计令牌（`tokens.css`）

- `@jashyng/hiweb-suite/tokens.css` 内置 `@source "./";` 声明，使使用 Tailwind CSS v4 的消费项目在 `@import "@jashyng/hiweb-suite/tokens.css";` 时自动扫描组件产物中的工具类，无需手工配置 `node_modules` 扫描路径。
- 令牌全部采用语义命名（`--background`、`--foreground`、`--card`、`--primary`、`--secondary`、`--muted`、`--accent`、`--destructive`、`--border`、`--input`、`--ring`、`--sidebar-*` 及状态令牌 `--status-info-*` / `--status-success-*` / `--status-warning-*` / `--status-danger-*`）。
- 消费项目可在自身的 `globals.css` 中覆写任意语义变量以呈现独特品牌视觉，组件内部禁止写死具体色号（如 `#005eeb`、`bg-slate-900`）。
- **默认缓动令牌（`--ease-out`）**：`:root` 声明 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1);`，消费项目可在自身 `globals.css` 中覆写，基础交互组件统一经 `ease-(--ease-out)` 引用。
- **双主题 `color-scheme` 与语义细滚动条**：`:root` 声明 `color-scheme: light`，`:root.dark, :root[data-theme="dark"]` 声明 `color-scheme: dark`，使浅/深双态下的原生表单控件与滚动条底槽同向自适应；文件末尾基于既有语义变量 `var(--muted-foreground)` 定义通用纤细低干扰滚动条（覆盖标准 `scrollbar-width` / `scrollbar-color` 与 `::-webkit-scrollbar` 系列伪元素），严禁硬编码十六进制色号，确保下游 `hiweb-check-css-vars` 校验通过。

## 2. 主题切换与首屏防闪烁

- 支持 `"light" | "dark" | "system"` 三态主题模式，状态通过 `@jashyng/hiweb-store` 持久化，同步维护 `document.documentElement` 的 `class="dark"` 与 `data-theme`。
- 提供 `createThemeInitScript(options)` 生成内联首屏初始化脚本（严格转义且可配置命名空间），防止服务端渲染与客户端水合之间出现主题闪烁。

## 3. 组件与文案规范

- **精细子路径导出**：每个组件或逻辑组作为独立入口（例如 `@jashyng/hiweb-suite/accordion`、`@jashyng/hiweb-suite/button`、`@jashyng/hiweb-suite/callout`、`@jashyng/hiweb-suite/checkbox`、`@jashyng/hiweb-suite/confirm-dialog`、`@jashyng/hiweb-suite/table`、`@jashyng/hiweb-suite/scrollable-table`、`@jashyng/hiweb-suite/table-row-actions`、`@jashyng/hiweb-suite/dialog`、`@jashyng/hiweb-suite/drawer`、`@jashyng/hiweb-suite/dropdown-menu`、`@jashyng/hiweb-suite/pagination`、`@jashyng/hiweb-suite/shell`、`@jashyng/hiweb-suite/use-debounced-search`、`@jashyng/hiweb-suite/zoom-pan-viewport`），严禁导出全量组件大 barrel。
- **动画与样式对等依赖**：`packages/suite/package.json` 在 `peerDependencies` 中显式声明 `tw-animate-css` 与 `tailwindcss` 等宿主对等依赖，避免传递依赖缺失。
- **精细客户端指令**：需要状态、事件、Portal 或 Base UI 交互原语的组件与 Hook 文件，第一行必须写 `"use client";`（如 `Accordion`、`Dialog`、`DropdownMenu`、`Checkbox`、`TableRowActions`、`ScrollableTable`、`useDebouncedSearch`）；纯 HTML 语义原语（如 `Table` 系列、`Callout`）保持服务端组件兼容。
- **Base UI 函数式 `className` 合并**：对外暴露 Base UI `*.Props` 的包装组件必须统一经 `@jashyng/hiweb-suite/cn` 的 `mergeSlotClassName` 合并函数式与字符串 `className`，防止直接传给 `cn()` 丢失状态回调（若明确不支持函数式 `className`，须在对外 Props 类型中显式 `Omit` 收窄为 `string`）。
- **自定义键盘焦点导航边界**：自定义键盘焦点导航必须透传 `alt`/`ctrl`/`meta`/`shift` 修饰键组合（不拦截系统或浏览器快捷键），并跳过自身或任一祖先含 `hidden` 或 `inert` 属性的触发器节点。
- **文案与无障碍**：库内组件默认内置英文中性文案（如 `"Close"`、`"Back"`、`"Previous"`、`"Next"`、`"Confirm"`、`"Cancel"`、`"Processing..."`、`TableRowActions` 的 `"More actions"` / `"More actions for <rowLabel>"`、`ZoomPanViewport` 的 `"Zoomable and pannable viewport"`），所有可见或 `aria-label` 文案均通过明确 Props 或 `labels` 对象允许消费方全量覆盖（例如传中文或 `next-intl` 翻译结果）；涉及链接跳转的组件（如 `TableRowActions`）默认渲染原生 `<a>` 并通过可选 `renderLink` 注入宿主路由链接组件，严禁耦合 `next/link`。
- **无业务耦合**：`SuiteAppShell`、`SuitePanelCard`、`SuitePageHeader`、`SuitePageTabBar`、`SuiteCursorPagination`、`SuiteOffsetPagination`、`Callout`、`Accordion`、`DropdownMenu`、`TableRowActions`、`ScrollableTable`、`useDebouncedSearch`、`useZoomPan` 与 `ZoomPanViewport` 仅接收纯 UI 导航项、操作描述符、几何/搜索参数和回调，绝不内嵌任何角色名（如 `admin`/`operator`）、环境路由或登录逻辑。
- **显式过渡、减弱动态与打印展开契约**：基础组件（`Button`、`Badge`、`Progress`、`SuiteAppShell`、`Accordion`、`DropdownMenu`）禁用无边界 `transition-all`，一律显式声明受影响属性（色态/透明度或 `transform`/`height`）并配合 `ease-(--ease-out)`；`Accordion` 遵循 `prefers-reduced-motion`（`motion-reduce:transition-none`），默认保持面板挂载并通过 `tokens.css` 的 `@layer base` `@media print` 规则自动展开折叠内容以支持全书打印（可按 `expandOnPrint={false}` 关闭）；`Progress` / `ProgressIndicator` 在确定态下以 `width: 100%` + `origin-left` + `transform: scaleX(ratio)` 驱动（支持对象/函数 `style` 合并，不确定态保留 Base UI `data-indeterminate`），`SuiteAppShell` 侧栏仅对移动端抽屉滑入滑出应用 `transition-transform` 而避免动画化桌面端 `width`。
- **视口交互原语契约**：`ZoomPanViewport` 与 `useZoomPan` 仅基于 `var(--border)` / `var(--background)` 等语义令牌绘制点阵画布与焦点环，内置 `role="region"`、`tabIndex={0}`、非被动 `wheel` 指针锚点缩放（跳过 `deltaY === 0` 横向滑移）、Pointer Events 左键拖拽（兼容缺少 `setPointerCapture` 的测试环境）与 rAF 异步居中，严禁写入硬编码十六进制色号。
