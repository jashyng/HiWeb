import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Badge } from "./badge.js";
import { Button } from "./button.js";
import { Checkbox } from "./checkbox.js";
import { ConfirmDialog } from "./confirm-dialog.js";
import { Field } from "./field.js";
import { SuiteCursorPagination, SuiteOffsetPagination } from "./pagination.js";
import { Progress, ProgressIndicator, ProgressTrack } from "./progress.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select.js";
import { SuiteAppShell, SuitePageHeader, SuitePageTabBar, SuitePanelCard, SuiteStatusBadge } from "./shell.js";
import { EmptyState, InlineError, LoadingState } from "./states.js";
import { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "./table.js";
import { createThemeInitScript } from "./theme-script.js";
import { SuiteThemeToggle, ThemeProvider } from "./theme.js";

describe("hiweb-suite components", () => {
  it("ThemeProvider 与 SuiteThemeToggle 切换并写入存储与 DOM 属性", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider namespace="suite-test" defaultMode="light">
        <SuiteThemeToggle showLabel binaryOnly labels={{ light: "浅色", dark: "深色", system: "系统" }} />
      </ThemeProvider>,
    );

    const btn = screen.getByRole("button");
    expect(document.documentElement.dataset.theme).toBe("light");
    await user.click(btn);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    const script = createThemeInitScript({ namespace: "suite-test" });
    expect(script).toContain("suite-test:theme");
  });

  it("ThemeProvider 与 SuiteThemeToggle 在持久化深色模式下执行 SSR 水合不触发不一致告警", async () => {
    window.localStorage.setItem("hydrate-test:theme", JSON.stringify("dark"));
    document.documentElement.classList.add("dark");
    document.documentElement.dataset.theme = "dark";

    const ui = (
      <ThemeProvider namespace="hydrate-test" defaultMode="light">
        <SuiteThemeToggle showLabel binaryOnly labels={{ light: "浅色", dark: "深色", system: "系统" }} />
      </ThemeProvider>
    );

    const ssrHtml = renderToString(ui);
    expect(ssrHtml).toContain("浅色");

    const container = document.createElement("div");
    container.innerHTML = ssrHtml;
    document.body.appendChild(container);

    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(container, ui, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container.textContent).toContain("深色");
      expect(document.documentElement.classList.contains("dark")).toBe(true);
    } finally {
      if (root) {
        await act(async () => {
          root?.unmount();
        });
      }
      container.remove();
      window.localStorage.removeItem("hydrate-test:theme");
      document.documentElement.classList.remove("dark");
      delete document.documentElement.dataset.theme;
    }
  });

  it("偏移分页与游标分页交互正确", async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<SuiteOffsetPagination page={2} pageSize={10} total={35} onPageChange={onPageChange} />);
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenCalledWith(3);

    const onNext = vi.fn();
    const onPrev = vi.fn();
    render(
      <SuiteCursorPagination hasNext={true} hasPrevious={true} pageNumber={2} onNext={onNext} onPrevious={onPrev} />,
    );
    const nextButtons = screen.getAllByRole("button", { name: "Next" });
    await user.click(nextButtons[1]!);
    expect(onNext).toHaveBeenCalledTimes(1);
    const prevButtons = screen.getAllByRole("button", { name: "Previous" });
    await user.click(prevButtons[1]!);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it("SuiteAppShell 与通用展示组件正常渲染且无业务硬编码", async () => {
    const user = userEvent.setup();
    const onTab = vi.fn();
    render(
      <SuiteAppShell
        currentPath="/items"
        brand={<span>DemoApp</span>}
        navItems={[
          { key: "home", href: "/", label: "Overview" },
          { key: "items", href: "/items", label: "Items" },
        ]}
      >
        <SuitePageHeader title="Items" description="Manage entries" actions={<Button>New</Button>} />
        <SuitePageTabBar
          tabs={[
            { key: "all", label: "All", badge: 3 },
            { key: "hidden", label: "Hidden" },
          ]}
          active="all"
          onChange={onTab}
        />
        <SuitePanelCard title="List">
          <Field id="q" label="Search" error="Required">
            <input id="q" />
          </Field>
          <SuiteStatusBadge tone="success">Active</SuiteStatusBadge>
          <EmptyState title="Empty" />
          <InlineError>Failed</InlineError>
          <LoadingState label="Fetching" />
        </SuitePanelCard>
      </SuiteAppShell>,
    );

    expect(screen.getByText("DemoApp")).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Hidden" }));
    expect(onTab).toHaveBeenCalledWith("hidden");
  });

  it("SuiteAppShell 未传 collapsedBrand 时默认展示 brand 与 sidebarFooter，折叠后隐藏两者仅居中保留展开按钮", async () => {
    const user = userEvent.setup();
    render(
      <SuiteAppShell
        currentPath="/"
        brand={<span>DemoApp</span>}
        sidebarFooter={<span>FooterMeta</span>}
        navItems={[{ key: "home", href: "/", label: "Overview" }]}
      >
        <div>Body</div>
      </SuiteAppShell>,
    );

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-collapsed", "false");
    expect(aside).toHaveClass("md:sticky", "md:top-0", "md:h-dvh", "md:shrink-0");
    expect(aside).not.toHaveClass("md:relative");
    expect(aside.firstElementChild).toHaveClass("shrink-0");
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toHaveClass(
      "min-h-0",
      "flex-1",
      "overflow-y-auto",
    );
    expect(screen.getByText("DemoApp")).toBeInTheDocument();
    const footerText = screen.getByText("FooterMeta");
    expect(footerText).toBeInTheDocument();
    expect(footerText.parentElement).toHaveClass("shrink-0");

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    expect(aside).toHaveAttribute("data-collapsed", "true");
    expect(screen.queryByText("DemoApp")).not.toBeInTheDocument();
    expect(screen.queryByText("FooterMeta")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));

    expect(aside).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByText("DemoApp")).toBeInTheDocument();
    expect(screen.getByText("FooterMeta")).toBeInTheDocument();
  });

  it("SuiteAppShell 传入 collapsedBrand 时折叠态居中渲染纯图标并让展开按钮骑跨右边框", async () => {
    const user = userEvent.setup();
    render(
      <SuiteAppShell
        currentPath="/"
        brand={<span>DemoApp Full</span>}
        collapsedBrand={<span data-testid="collapsed-brand-icon" aria-label="Demo icon" />}
        brandHref="/dashboard"
        sidebarFooter={<span>FooterMeta</span>}
        navItems={[{ key: "home", href: "/", label: "Overview" }]}
      >
        <div>Body</div>
      </SuiteAppShell>,
    );

    expect(screen.getByText("DemoApp Full")).toBeInTheDocument();
    expect(screen.queryByTestId("collapsed-brand-icon")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-collapsed", "true");
    expect(screen.queryByText("DemoApp Full")).not.toBeInTheDocument();
    expect(screen.queryByText("FooterMeta")).not.toBeInTheDocument();

    const collapsedIcon = screen.getByTestId("collapsed-brand-icon");
    expect(collapsedIcon).toBeInTheDocument();
    expect(collapsedIcon.closest("a")).toHaveAttribute("href", "/dashboard");

    const expandButton = screen.getByRole("button", { name: "Expand sidebar" });
    expect(expandButton).toHaveClass("md:absolute", "md:top-1/2", "md:-right-3", "md:z-10", "md:-translate-y-1/2");

    await user.click(expandButton);

    expect(aside).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByText("DemoApp Full")).toBeInTheDocument();
    expect(screen.queryByTestId("collapsed-brand-icon")).not.toBeInTheDocument();
    expect(screen.getByText("FooterMeta")).toBeInTheDocument();
  });

  it("SuiteAppShell 剥离 query 与 hash 进行导航激活匹配，并保持 SuitePageHeader 标题扩展与操作防挤压", () => {
    const navItems = [
      { key: "home", href: "/", label: "Overview" },
      { key: "items", href: "/items", label: "Items" },
      { key: "alerts", href: "/alerts", label: "Alerts", matchPrefix: false },
      { key: "reports", href: "/reports?preset=weekly", label: "Reports" },
    ];

    const { rerender } = render(
      <SuiteAppShell currentPath="/items?scope=alpha#details" brand={<span>DemoApp</span>} navItems={navItems}>
        <SuitePageHeader title="Items" description="Long description text" actions={<Button>Action</Button>} />
      </SuiteAppShell>,
    );

    const itemsLink = screen.getByRole("link", { name: "Items" });
    const homeLink = screen.getByRole("link", { name: "Overview" });
    expect(itemsLink).toHaveClass("bg-sidebar-accent");
    expect(homeLink).not.toHaveClass("bg-sidebar-accent");
    expect(screen.getAllByRole("banner")[0]).toHaveTextContent("Items");

    const titleHeading = screen.getByRole("heading", { name: "Items" });
    expect(titleHeading.parentElement).toHaveClass("min-w-0", "flex-1");
    const actionBtn = screen.getByRole("button", { name: "Action" });
    expect(actionBtn.parentElement).toHaveClass("shrink-0", "flex-wrap");

    rerender(
      <SuiteAppShell currentPath="/items/42?scope=alpha" brand={<span>DemoApp</span>} navItems={navItems}>
        <div>Subpage</div>
      </SuiteAppShell>,
    );
    expect(screen.getByRole("link", { name: "Items" })).toHaveClass("bg-sidebar-accent");

    rerender(
      <SuiteAppShell currentPath="/?scope=alpha#summary" brand={<span>DemoApp</span>} navItems={navItems}>
        <div>Home</div>
      </SuiteAppShell>,
    );
    expect(screen.getByRole("link", { name: "Overview" })).toHaveClass("bg-sidebar-accent");
    expect(screen.getByRole("link", { name: "Items" })).not.toHaveClass("bg-sidebar-accent");

    rerender(
      <SuiteAppShell currentPath="/items-archive?scope=alpha" brand={<span>DemoApp</span>} navItems={navItems}>
        <div>Archive</div>
      </SuiteAppShell>,
    );
    expect(screen.getByRole("link", { name: "Items" })).not.toHaveClass("bg-sidebar-accent");

    rerender(
      <SuiteAppShell currentPath="/alerts/detail?scope=alpha" brand={<span>DemoApp</span>} navItems={navItems}>
        <div>Alert detail</div>
      </SuiteAppShell>,
    );
    expect(screen.getByRole("link", { name: "Alerts" })).not.toHaveClass("bg-sidebar-accent");

    rerender(
      <SuiteAppShell currentPath="/reports" brand={<span>DemoApp</span>} navItems={navItems}>
        <div>Reports</div>
      </SuiteAppShell>,
    );
    expect(screen.getByRole("link", { name: "Reports" })).toHaveClass("bg-sidebar-accent");
  });

  it("SelectContent 启用自适应宽度类名并支持选择长文本选项", async () => {
    const onValueChange = vi.fn();

    const items = {
      short: "Short",
      long: "Long adaptive option without horizontal truncation",
    };

    render(
      <Select defaultValue="short" items={items} onValueChange={onValueChange}>
        <SelectTrigger aria-label="Scope selector">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="short">Short</SelectItem>
          <SelectItem value="long">Long adaptive option without horizontal truncation</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole("combobox", { name: "Scope selector" });
    fireEvent.click(trigger);

    const option = await screen.findByRole("option", { name: "Long adaptive option without horizontal truncation" });
    const content = document.querySelector('[data-slot="select-content"]');
    expect(content).toBeInTheDocument();
    expect(content).toHaveClass("min-w-(--anchor-width)", "w-max", "max-w-[min(24rem,calc(100vw-2rem))]");
    expect(content).not.toHaveClass("w-(--anchor-width)");
    expect(content).not.toHaveClass("min-w-36");

    fireEvent.pointerDown(option);
    fireEvent.click(option);
    expect(onValueChange.mock.calls[0]?.[0]).toBe("long");
    expect(trigger).toHaveTextContent("Long adaptive option without horizontal truncation");
  });

  it("Table 原语渲染完整语义结构与横向滚动容器", () => {
    const { container } = render(
      <Table>
        <TableCaption>Items summary</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow data-state="selected">
            <TableCell>Entry A</TableCell>
            <TableCell>Active</TableCell>
          </TableRow>
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>Total 1</TableCell>
          </TableRow>
        </TableFooter>
      </Table>,
    );

    expect(container.querySelector('[data-slot="table-container"]')).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader").map((el) => el.textContent)).toEqual(["Name", "Status"]);
    expect(screen.getAllByRole("cell").map((el) => el.textContent)).toEqual(["Entry A", "Active", "Total 1"]);
    expect(screen.getByText("Items summary")).toBeInTheDocument();
  });

  it("ConfirmDialog 支持中性默认文案、Props/labels 覆盖及 pending 中途保护", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const onOpenChange = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        open={true}
        onOpenChange={onOpenChange}
        title="Discard changes"
        description="Unsaved edits will be lost."
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);

    await user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    onOpenChange.mockClear();
    rerender(
      <ConfirmDialog
        open={true}
        onOpenChange={onOpenChange}
        title="删除条目"
        description="删除后无法恢复"
        tone="destructive"
        pending={true}
        labels={{ cancel: "取消", confirm: "删除", pending: "删除中...", close: "关闭" }}
        onConfirm={onConfirm}
      />,
    );

    const cancelBtn = screen.getByRole("button", { name: "取消" });
    const pendingBtn = screen.getByRole("button", { name: "删除中..." });
    expect(cancelBtn).toBeDisabled();
    expect(pendingBtn).toBeDisabled();

    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("Checkbox 基于 Base UI 支持受控切换、indeterminate 混合态与 disabled 禁用态", async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    const { rerender } = render(
      <label className="flex items-center gap-2">
        <Checkbox checked={false} onCheckedChange={onCheckedChange} />
        <span>Enabled option</span>
      </label>,
    );

    const checkbox = screen.getByRole("checkbox", { name: "Enabled option" });
    expect(checkbox).not.toBeChecked();

    await user.click(checkbox);
    expect(onCheckedChange).toHaveBeenCalledTimes(1);
    expect(onCheckedChange.mock.calls[0]?.[0]).toBe(true);

    rerender(
      <label className="flex items-center gap-2">
        <Checkbox checked={true} onCheckedChange={onCheckedChange} />
        <span>Enabled option</span>
      </label>,
    );
    expect(screen.getByRole("checkbox", { name: "Enabled option" })).toBeChecked();

    rerender(<Checkbox aria-label="Mixed option" checked={false} indeterminate={true} />);
    expect(screen.getByRole("checkbox", { name: "Mixed option" })).toHaveAttribute("aria-checked", "mixed");

    onCheckedChange.mockClear();
    rerender(
      <Checkbox aria-label="Disabled option" checked={false} disabled={true} onCheckedChange={onCheckedChange} />,
    );
    const disabledBox = screen.getByRole("checkbox", { name: "Disabled option" });
    expect(disabledBox).toHaveAttribute("aria-disabled", "true");
    await user.click(disabledBox);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("tokens.css 声明双主题 color-scheme 与基于 --muted-foreground 的语义细滚动条且无硬编码色号", () => {
    const tokensPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "tokens.css");
    const css = readFileSync(tokensPath, "utf8");

    const lightBlock = css.match(/:root\s*\{[\s\S]*?\}/)?.[0] ?? "";
    expect(lightBlock).toContain("color-scheme: light;");

    const darkBlock = css.match(/:root\.dark,\s*:root\[data-theme="dark"\]\s*\{[\s\S]*?\}/)?.[0] ?? "";
    expect(darkBlock).toContain("color-scheme: dark;");

    const scrollbarStart = css.indexOf("* {");
    expect(scrollbarStart).toBeGreaterThan(-1);
    const scrollbarCss = css.slice(scrollbarStart);

    expect(scrollbarCss).toContain("scrollbar-width: thin;");
    expect(scrollbarCss).toContain(
      "scrollbar-color: color-mix(in oklab, var(--muted-foreground) 34%, transparent) transparent;",
    );
    expect(scrollbarCss).toContain("*::-webkit-scrollbar");
    expect(scrollbarCss).toContain("*::-webkit-scrollbar-track");
    expect(scrollbarCss).toContain("*::-webkit-scrollbar-corner");
    expect(scrollbarCss).toContain("*::-webkit-scrollbar-thumb");
    expect(scrollbarCss).toContain("*::-webkit-scrollbar-thumb:hover");
    expect(scrollbarCss).toContain("var(--muted-foreground)");
    expect(scrollbarCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(lightBlock).toContain("--ease-out: cubic-bezier(0.23, 1, 0.32, 1);");
  });

  it("Button、Badge 与 SuiteAppShell 均移除 transition-all 并使用显式过渡与 --ease-out 令牌", () => {
    render(
      <SuiteAppShell
        currentPath="/"
        brand={<span>DemoApp</span>}
        navItems={[{ key: "home", href: "/", label: "Overview" }]}
      >
        <Button>Action</Button>
        <Badge>Status</Badge>
      </SuiteAppShell>,
    );

    const button = screen.getByRole("button", { name: "Action" });
    expect(button.className).not.toContain("transition-all");
    expect(button).toHaveClass(
      "transition-[color,background-color,border-color,opacity,transform,translate]",
      "duration-150",
      "ease-(--ease-out)",
    );

    const badge = screen.getByText("Status");
    expect(badge.className).not.toContain("transition-all");
    expect(badge).toHaveClass(
      "transition-[color,background-color,border-color,opacity]",
      "duration-150",
      "ease-(--ease-out)",
    );

    const aside = screen.getByRole("complementary");
    expect(aside.className).not.toContain("transition-all");
    expect(aside).toHaveClass("transition-transform", "duration-200", "ease-(--ease-out)");

    const navLink = screen.getByRole("link", { name: "Overview" });
    expect(navLink.className).not.toContain("transition-all");
    expect(navLink).toHaveClass(
      "transition-[color,background-color,border-color,opacity]",
      "duration-150",
      "ease-(--ease-out)",
    );
  });

  it("Progress 与 ProgressIndicator 使用 origin-left scaleX 合成过渡并支持自定义区间、夹紧、不确定态及样式合并", () => {
    const { container, rerender } = render(<Progress value={40} aria-label="默认进度" />);
    const indicator = () => container.querySelector('[data-slot="progress-indicator"]') as HTMLElement;

    expect(indicator().className).not.toContain("transition-all");
    expect(indicator()).toHaveClass(
      "w-full",
      "origin-left",
      "transition-transform",
      "duration-200",
      "ease-(--ease-out)",
    );
    expect(indicator().style.width).toBe("100%");
    expect(indicator().style.transform).toBe("scaleX(0.4)");

    rerender(<Progress value={25} min={0} max={50} aria-label="自定义区间" />);
    expect(indicator().style.width).toBe("100%");
    expect(indicator().style.transform).toBe("scaleX(0.5)");

    rerender(<Progress value={-10} aria-label="下界夹紧" />);
    expect(indicator().style.transform).toBe("scaleX(0)");

    rerender(<Progress value={150} aria-label="上界夹紧" />);
    expect(indicator().style.transform).toBe("scaleX(1)");

    rerender(
      <Progress value={60} aria-label="组合写法">
        <ProgressTrack>
          <ProgressIndicator className="bg-destructive" style={{ opacity: 0.85 }} />
        </ProgressTrack>
      </Progress>,
    );
    expect(indicator().style.width).toBe("100%");
    expect(indicator().style.transform).toBe("scaleX(0.6)");
    expect(indicator().style.opacity).toBe("0.85");

    rerender(
      <Progress value={80} aria-label="函数样式合并">
        <ProgressTrack>
          <ProgressIndicator style={() => ({ opacity: 0.75, transform: "scaleX(0.8) translateZ(0)" })} />
        </ProgressTrack>
      </Progress>,
    );
    expect(indicator().style.width).toBe("100%");
    expect(indicator().style.opacity).toBe("0.75");
    expect(indicator().style.transform).toBe("scaleX(0.8) translateZ(0px)");

    rerender(<Progress value={null} aria-label="不确定态" />);
    expect(indicator()).toHaveAttribute("data-indeterminate");
    expect(indicator()).not.toHaveClass("w-full");
    expect(indicator().style.transform).toBe("");

    rerender(<Progress value={20} min={Number.NaN} max={100} aria-label="非有限边界" />);
    expect(indicator()).not.toHaveClass("w-full");
    expect(indicator().style.transform).toBe("");

    rerender(<Progress value={10} min={5} max={5} aria-label="退化区间上限" />);
    expect(indicator().style.transform).toBe("scaleX(1)");
  });
});
