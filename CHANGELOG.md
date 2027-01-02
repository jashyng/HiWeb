# 变更日志（Changelog）

本文件是 HiWeb 效率库所有公开可见版本变更的**唯一事实源**（兼作每次版本更新说明 / Release Notes 的基准）。版本号遵循无 `v` 前缀、无预发布后缀的裸 `x.y.z` 格式；日常未发版改动应随提交记入 `## [Unreleased]`，执行 `pnpm run version:bump` 升版时由脚本自动将 `## [Unreleased]` 正文归档至目标版本节并保留顶部 `## [Unreleased]`。

## [Unreleased]

### 新增

- **`@jashyng/hiweb-suite/dropdown-menu`、`table-row-actions`、`scrollable-table` 与 `use-debounced-search`**：新增 4 个业务无关、零框架耦合的精细子路径客户端原语（首行均声明 `"use client";`）：
  - `dropdown-menu`：基于 `@base-ui/react/menu` 导出 `DropdownMenu`、`DropdownMenuTrigger`、`DropdownMenuGroup`、`DropdownMenuLabel`、`DropdownMenuContent`、`DropdownMenuItem`（支持 `default` / `destructive` 变体）与 `DropdownMenuSeparator`，所有含基础样式的包装统一经 `mergeSlotClassName` 合并静态字符串与 Base UI 函数式 `className` 状态回调，采用显式过渡属性与 `ease-(--ease-out)`；
  - `table-row-actions`：导出 `TableRowActions` 及全部契约类型（`RowActionGroup`、`RowActionButtonVariant`、`RowActionItem`、`TableRowActionsLabels`、`TableRowActionLinkProps`、`TableRowActionLinkRenderer`、`TableRowActionsProps`），通过可选 `renderLink`（默认原生 `<a>`）同时支持行内链接按钮与溢出菜单项 `render` 槽位，内置中性英文默认 `aria-label`（支持 `labels` 全量覆写）、`primary -> status -> danger` 三组顺序与相邻非空组分隔线、溢出加载态旋转与 `aria-busy="true"`，以及平铺/溢出禁用项 Tooltip 与菜单内 `aria-describedby` 说明；
  - `scrollable-table`：导出 `ScrollableTable` 与 `ScrollableTableProps`，提供键盘可达横向滚动容器（`role="region"`、`tabIndex={0}`、`data-scrollable-table="true"`、可选 `allowHorizontalScroll` 与 `bordered`），内置 `ResizeObserver` + `window.resize` + `onScroll`（2px 阈值）驱动的纯语义令牌左右渐隐提示；
  - `use-debounced-search`：导出 `useDebouncedSearch`、`UseDebouncedSearchOptions` 与 `UseDebouncedSearchResult`，采用统一对象参数（`committedValue`、`onCommit`、`delayMs = 250`），返回 `{ value, onChange, flushNow, reset }`，支持外部 `committedValue` 变更自动取消挂起定时并同步、自身提交防回弹、`flushNow(overrideValue?)` 立即提交、`reset(nextValue?)` 无回调重置与卸载自动清理定时器。
- **`@jashyng/hiweb-suite/cn`**：新增并导出 `mergeSlotClassName` 与 `SlotClassName` 类型（保留既有 `cn` 签名与导出兼容），统一合并静态字符串与 Base UI 函数式状态回调 `className` 并保留 Tailwind 类名冲突去重；`@jashyng/hiweb-suite/accordion` 同步切换复用该辅助。
- **`@jashyng/hiweb-suite/callout`**：新增服务端组件兼容的多语义提示框原语 `Callout` 与 `calloutVariants`（导出 `CalloutTone`、`CalloutProps`），支持 `info` / `tip` / `warning` / `danger` 四类语义基调、可选标题、自定义或隐藏图标槽位、浅/深双主题高对比度语义状态令牌及无障碍角色（默认统一 `role="note"`，动态告警场景可显式传入 `role="alert"` 覆盖）。
- **`@jashyng/hiweb-suite/accordion` 与 `tokens.css` 打印展开契约**：新增基于 `@base-ui/react/accordion` 的无障碍折叠面板原语 `Accordion`、`AccordionItem`、`AccordionTrigger` 与 `AccordionContent`（导出对应 `Props` 类型），支持单选/多选与受控/非受控模式、`Enter`/`Space`/`ArrowUp`/`ArrowDown`/`Home`/`End` 键盘交互、`prefers-reduced-motion` 减弱动态效果，以及通过默认保持挂载与 `tokens.css` `@layer base` `@media print` 规则在打印媒体下自动展开全部面板内容（支持 `expandOnPrint={false}` 按需关闭）。
- **`@jashyng/hiweb-tooling/eslint` 配置 C 静态内容站单测核验**：补充 `createLayeredImportRestrictions({ runtime: "spa" })` 面向无后端 API 静态内容站（含嵌套路由、静态内容模块、UI 子路径直引与 `routeTree.gen.ts` 豁免）的开箱兼容及逆向/深层/服务端阻断单元测试。
- **`@jashyng/hiweb-core/session-crypto`**：`SessionCipherOptions` 新增可选 `compression?: "auto" | "off"`（默认 `"auto"`）与 `maxDecompressedBytes?: number`（默认 `32768`），并导出 `SessionCompressionMode`；基于纯 Web 标准 `CompressionStream("deflate-raw")` / `DecompressionStream("deflate-raw")` 在压缩后更短时输出 `v1z.` 前缀并绑定 AES-GCM `additionalData`（防前缀降级篡改），同时无缝兼容既有 `v1.` Cookie、流式阻断超限解压载荷，并在 `seal()` 超出 `maxCookieLength` 时显式抛出 `SESSION_COOKIE_TOO_LARGE`。
- **`@jashyng/hiweb-suite/zoom-pan-viewport`**：新增 `useZoomPan` 与 `ZoomPanViewport` 通用缩放平移视口原语（导出 `ZoomPanTransform`、`ZoomPanFocusTarget`、`UseZoomPanOptions`、`UseZoomPanResult`、`ZoomPanViewportProps` 等契约类型），支持非被动 `wheel` 指针锚点缩放（含 `deltaY === 0` 横向滑移保护与边界夹紧）、Pointer Events 左键拖拽平移与焦点归位、`+`/`=`/`-`/`_`/`0`/`Arrow*` 键盘控制、rAF 异步居中与纯语义 CSS 变量点阵画布。
- **`@jashyng/hiweb-base/logger`**：`CreateLoggerOptions` 新增 `lockedContext`、`getLockedContext` 与 `lockedKeys`，支持从底层锁定权威上下文（如 `serviceEnv`、`release`）并在缺值时剥离外部伪造键。
- **`@jashyng/hiweb-tooling/css-vars` 与 `hiweb-check-css-vars` CLI**：新增零依赖 CSS 自定义属性存在性检查工具与 bin 命令，校验项目 CSS 中的无 fallback `var(--...)` 引用是否已在项目 CSS、`@jashyng/hiweb-suite/tokens.css` 或运行时源码声明。
- **`@jashyng/hiweb-suite/shell`**：`SuiteAppShellProps` 新增可选 `collapsedBrand` 属性，支持折叠态侧栏顶栏居中渲染纯图标品牌标识，并在 `<aside>` 新增 `data-collapsed` 属性与 `md:relative` 定位上下文。
- **`@jashyng/hiweb-suite/tokens.css`**：在 `:root` 与 `:root.dark, :root[data-theme="dark"]` 分别声明 `color-scheme: light` 与 `color-scheme: dark`，并在末尾内置基于 `var(--muted-foreground)` 语义令牌的跨浏览器纤细滚动条基础样式（同步覆盖 `scrollbar-width` / `scrollbar-color` 与 `::-webkit-scrollbar` 伪元素）。
- **本地推送门禁**：新增 `.githooks/pre-push`（通过 `git config core.hooksPath .githooks` 启用），推送前自动执行 `pnpm run check`。

### 修复

- **`@jashyng/hiweb-net` 浏览器端 `AbortSignal` 兼容降级与资源清理**：在 `browser-client` 新增并导出 `ScopedAbortSignal` 与 `createScopedAbortSignal(external?, timeoutMs?)`（保留 `composeAbortSignal` 并委托其 `.signal`）；当运行时缺失原生 `AbortSignal.any` 或 `AbortSignal.timeout`（如旧版内核内置浏览器）时自动降级为标准 `AbortController` + `setTimeout` 组合实现并保持 `TimeoutError`（及上游 `504 UPSTREAM_TIMEOUT`）语义，`createBrowserApiClient`、`createUpstreamClient` 与 `fetchSse` 均在 `try ... finally { cleanup(); }` 中释放定时器与监听器以防长周期轮询泄漏。
- **`@jashyng/hiweb-suite` 动效过渡与进度条合成属性优化**：在 `tokens.css` 新增 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` 令牌；移除 `button`、`badge`、`progress`、`shell` 中的全部 `transition-all` 并统一为显式属性列表 + `ease-(--ease-out)`（`shell` 侧栏改为 `transition-transform` 消除桌面端 `width` 布局重排动画，`nav` 链接与 `badge` 限定色态/透明度，`button` 额外含 `transform`）；`Progress` / `ProgressIndicator` 在确定态下改用 `width: 100%` + `origin-left` + `transform: scaleX(ratio)` 驱动（支持自定义 `min`/`max` 夹紧与对象/函数 `style` 合并，不确定态保留 Base UI 默认行为）。
- **`@jashyng/hiweb-base/logger` 信封防覆写**：调整日志序列化展开顺序为先展开 `entry.context` 再落入 `ts`/`level`/`service`/`event`，阻止外部上下文覆盖核心信封字段。
- **`SuiteAppShell` 折叠态布局防遮挡**：展开态顶栏补充 `gap-2` 自然间距；折叠态在传入 `collapsedBrand` 时居中渲染纯图标并将展开按钮置于侧栏右边框中点骑跨位置（避免挤压裁切图标且不遮挡主顶栏），未传入 `collapsedBrand` 时隐藏完整 `brand` 仅居中保留展开按钮，并统一在折叠态隐藏 `sidebarFooter`。

### 变更

- **仓库与包作用域迁移**：将全部 8 个公开子包作用域与内部依赖统一切换为 `@jashyng/hiweb-*`，仓库地址与 Issue 跟踪器切换为 `jashyng/HiWeb`，根目录 `LICENSE` 署名更新为 `Jashon Yang`；同步升级权威守护脚本 `scripts/hiweb-guard.mjs` 及其测试、离线打包产物（`jashyng-hiweb-*-0.0.1.tgz`）与全部文档/配置引用。
- **`scripts/hiweb-guard.mjs`**：升级 `resolveDefaultHiwebDir(rootDir)` 目录解析优先级，新增基于 `git rev-parse --show-toplevel` 的 Git 仓库根父目录定位与 `--git-common-dir`（含 `.git` 文件指针兜底）主 worktree 回落机制，兼顾独立单仓、多端单仓（Monorepo）各级端目录、linked worktree 及无同级目录的离线单仓 CI 回退。
- **`scripts/hiweb-guard.mjs` 残留校验与清理**：在 `verifyHiweb` 中新增 `node_modules`（含 `.pnpm/node_modules` 与 `.pnpm` 顶层）非 `@jashyng` 作用域 `hiweb-*` 残留及 `.pnpm/node_modules` 空 `@*` scope 残余目录的确定性拦截，并在 `syncHiweb` 清理旧缓存时同步清理上述残余目录。
- **`scripts/hiweb-guard.mjs` 离线单测接缝**：为 `verifyHiweb(options)` JS API 与 `verifyRemoteWithoutSibling` 新增可选 `lsRemote?: (rootDir: string, repository: string) => string` 测试注入参数（CLI `--verify --require-remote` 默认真实联网行为不变），并改造 `scripts/hiweb-guard.test.mjs` 离线确定性覆盖无同级目录远端校验的不可达、头不匹配与命中三分支。
- **`scripts/hiweb-guard.mjs` 远端报错分流与跨端去重参数**：`verifySiblingHiweb` 将 `git fetch origin --quiet` 连接/凭据异常（抛出 `无法拉取 HiWeb 远端引用（请检查网络/代理或 SSH 凭据后重试）`）与 `merge-base --is-ancestor` 祖先校验失败（抛出 `尚未到达 HiWeb 的 origin/dev`）独立捕获分流，避免瞬态网络故障误报为未推送；同步为 CLI 与 `verifyHiweb` 新增 `--skip-remote-fetch`（`skipRemoteFetch?: boolean`，仅限与 `--verify --require-remote` / `requireRemote: true` 联用）及 `fetchRemote` 注入接缝，并补充确定性单元测试。
- **服务环境守卫术语对齐**：保持 `@jashyng/hiweb-core`（`createDeploymentGuard` 及相关类型与错误码）公开导出与向后兼容语义不变，同步更新代码注释、`core.test.ts` 示例环境取值（`development` / `test` / `production`）及现行文档中的“服务环境守卫”表述。

## [0.0.1]

### 新增

- **`@jashyng/hiweb-base`**：零外部运行时依赖的纯 TypeScript 基础层，提供 `AppError` / `AppResult` 基础契约、默认脱敏且无全局单例的 `createLogger`、`AnalyticsTracker` / `ErrorReporter` 纯契约与隐私同意门控，以及显式注入 `locale` 与 `timeZone` 的日期/数字格式化器。
- **`@jashyng/hiweb-core`**：同构 Web 安全原语层，提供基于 Web Crypto AES-256-GCM 的会话密封器、安全 URL 与重定向校验、同源/CSRF 校验与恒定时间字符串比对、可信客户端 IP 提取与滑动窗口限流，以及带 TTL 缓存的部署守卫。
- **`@jashyng/hiweb-net`**：同构 `fetch` 网络层，提供 `HttpError` / `ClientApiError` / `UpstreamApiError` 分层异常、可插拔响应包络解码器、浏览器端与上游客户端工厂及 SSE 流式读取解析器。
- **`@jashyng/hiweb-store`**：SSR 安全、带命名空间与可选校验器的非敏感浏览器存储封装，在浏览器存储不可用或 SSR 阶段安全降级，并显式拦截疑似密钥/令牌/会话键名写入。
- **`@jashyng/hiweb-suite`**：基于 React 19、Tailwind CSS 4 与 Base UI 的品牌中立组件套组，提供 oklch 设计令牌（`tokens.css`）、三态无闪烁主题切换原语、常用交互/表格/对话框/分页组件与通用侧栏外壳原语，并采用精细子路径导出（不设全量 barrel）。
- **`@jashyng/hiweb-next`**：面向 Next.js 16 的薄适配层，提供安全响应头、`proxy` 会话续期辅助、`server-only` BFF 请求解析/错误映射原语与 RSC 页面查询异常映射。
- **`@jashyng/hiweb-contract`**：面向开发期的 OpenAPI YAML 与 Zod v4 Schema 离线契约漂移核对引擎（基于 `yaml` 与 `zod` peer 依赖）。
- **`@jashyng/hiweb-tooling`**：面向开发期的 ESLint 五层双入口分层边界规则、Prettier 与 Vitest 通用配置预设。
- **工程与分发基线**：确立 pnpm Workspace 精确锁版本基线、`check-dep-graph.mjs` 版本/依赖环/业务词与治理文档校验、`bump-version.mjs` 统一改版与自动归档、`pack-artifacts.mjs` 确定性 `.tgz` 打包、`hiweb-guard.mjs` 40 位 SHA 版本锁守护以及 `verify-pack.mjs` 独立消费冒烟验证。
