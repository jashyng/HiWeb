import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./button.js";
import {
  type RowActionItem,
  type TableRowActionLinkProps,
  type TableRowActionLinkRenderer,
  TableRowActions,
} from "./table-row-actions.js";

describe("hiweb-suite table-row-actions", () => {
  it("空操作且无 leading 时返回 null；操作数不超过阈值时平铺渲染，leading 位于左侧且不计入折叠阈值", () => {
    const { container, rerender } = render(<TableRowActions rowLabel="Row 1" actions={[]} />);
    expect(container).toBeEmptyDOMElement();

    const onView = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    rerender(
      <TableRowActions
        rowLabel="Row 1"
        leading={
          <Button type="button" variant="ghost" size="icon-xs" aria-label="Move up" onClick={vi.fn()}>
            Up
          </Button>
        }
        actions={[
          { key: "view", label: "Details", onClick: onView },
          { key: "edit", label: "Edit", onClick: onEdit },
          { key: "delete", label: "Delete", group: "danger", onClick: onDelete },
        ]}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label") || b.textContent?.trim())).toEqual([
      "Move up",
      "Details",
      "Edit",
      "Delete",
    ]);
    expect(screen.queryByRole("button", { name: /^More actions/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("默认用原生 <a> 渲染行内与溢出链接，并支持自定义 renderLink（含展开写法与解构写法）", async () => {
    const actions: readonly RowActionItem[] = [
      { key: "open", label: "Open", href: "/items/1", group: "primary" },
      { key: "audit", label: "Audit log", href: "/items/1/audit", group: "primary" },
      { key: "archive", label: "Archive", group: "status", onClick: vi.fn() },
      { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
    ];

    const { rerender } = render(<TableRowActions rowLabel="Item 1" actions={actions} />);

    // 默认原生 <a>
    const inlineAnchor = screen.getByRole("link", { name: "Open" });
    expect(inlineAnchor.tagName).toBe("A");
    expect(inlineAnchor).toHaveAttribute("href", "/items/1");

    fireEvent.click(screen.getByRole("button", { name: "More actions for Item 1" }));
    const overflowAnchor = await screen.findByRole("menuitem", { name: "Audit log" });
    expect(overflowAnchor.tagName).toBe("A");
    expect(overflowAnchor).toHaveAttribute("href", "/items/1/audit");

    // 自定义 renderLink（透传 props 写法）
    const spreadRenderer: TableRowActionLinkRenderer = (props) => <a data-router="spread" {...props} />;
    rerender(<TableRowActions rowLabel="Item 1" actions={actions} renderLink={spreadRenderer} />);
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("data-router", "spread");

    const spreadOverflow = await screen.findByRole("menuitem", { name: "Audit log" });
    expect(spreadOverflow).toHaveAttribute("data-router", "spread");
    expect(spreadOverflow).toHaveAttribute("href", "/items/1/audit");
    expect(spreadOverflow).toHaveTextContent("Audit log");

    // 自定义 renderLink（解构 { href, className, children } 写法，溢出槽位不丢失菜单项文本）
    const destructuredRenderer = ({ href, className, children }: TableRowActionLinkProps) => (
      <a data-router="destructured" href={href} className={className}>
        {children}
      </a>
    );
    rerender(<TableRowActions rowLabel="Item 1" actions={actions} renderLink={destructuredRenderer} />);
    expect(screen.getByRole("link", { name: "Open" })).toHaveAttribute("data-router", "destructured");

    const destructuredOverflow = await screen.findByRole("menuitem", { name: "Audit log" });
    expect(destructuredOverflow).toHaveAttribute("data-router", "destructured");
    expect(destructuredOverflow).toHaveAttribute("href", "/items/1/audit");
    expect(destructuredOverflow).toHaveTextContent("Audit log");

    // 自定义 renderLink（包裹并追加图标修饰 children，行内与溢出菜单项文本及装饰图标均完好）
    const decoratedRenderer = ({ href, className, children }: TableRowActionLinkProps) => (
      <a data-router="decorated" href={href} className={className}>
        <span data-testid="link-children-wrapper">{children}</span>
        <span aria-hidden="true" data-testid="link-external-icon">
          ↗
        </span>
      </a>
    );
    rerender(<TableRowActions rowLabel="Item 1" actions={actions} renderLink={decoratedRenderer} />);
    const decoratedInline = screen.getByRole("link", { name: "Open" });
    expect(decoratedInline).toHaveAttribute("data-router", "decorated");
    expect(decoratedInline.querySelector('[data-testid="link-children-wrapper"]')).toHaveTextContent("Open");
    expect(decoratedInline.querySelector('[data-testid="link-external-icon"]')).toHaveTextContent("↗");

    const decoratedOverflow = await screen.findByRole("menuitem", { name: "Audit log" });
    expect(decoratedOverflow).toHaveAttribute("data-router", "decorated");
    expect(decoratedOverflow).toHaveAttribute("data-slot", "dropdown-menu-item");
    expect(decoratedOverflow).toHaveAttribute("href", "/items/1/audit");
    expect(decoratedOverflow.querySelector('[data-testid="link-children-wrapper"]')).toHaveTextContent("Audit log");
    expect(decoratedOverflow.querySelector('[data-testid="link-external-icon"]')).toHaveTextContent("↗");

    // 自定义 renderLink（忽略 children 写法，溢出槽位仍由 Base UI 保留菜单项内容）
    const noChildrenRenderer = ({ href, className }: TableRowActionLinkProps) => (
      <a data-router="no-children" href={href} className={className} />
    );
    rerender(<TableRowActions rowLabel="Item 1" actions={actions} renderLink={noChildrenRenderer} />);
    const noChildrenOverflow = await screen.findByRole("menuitem", { name: "Audit log" });
    expect(noChildrenOverflow).toHaveAttribute("data-router", "no-children");
    expect(noChildrenOverflow).toHaveAttribute("href", "/items/1/audit");
    expect(noChildrenOverflow).toHaveTextContent("Audit log");
  });

  it("支持自定义 collapseThreshold 与外层 className", async () => {
    const actions: readonly RowActionItem[] = [
      { key: "view", label: "View", onClick: vi.fn() },
      { key: "edit", label: "Edit", onClick: vi.fn() },
      { key: "archive", label: "Archive", group: "status", onClick: vi.fn() },
    ];

    const { container, rerender } = render(
      <TableRowActions rowLabel="Item 2" actions={actions} collapseThreshold={2} className="custom-row-actions" />,
    );

    const root = container.firstElementChild;
    expect(root?.className).toContain("custom-row-actions");
    expect(root?.className).toContain("flex-nowrap");
    expect(screen.getByRole("button", { name: "View" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();

    const trigger = screen.getByRole("button", { name: "More actions for Item 2" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("menuitem", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Archive" })).toBeInTheDocument();

    // 阈值覆盖全部操作时平铺渲染
    rerender(<TableRowActions rowLabel="Item 2" actions={actions} collapseThreshold={4} />);
    expect(screen.queryByRole("button", { name: "More actions for Item 2" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Archive" })).toBeInTheDocument();

    // 阈值小于 1 时钳制为 1：单操作平铺，2 项即折叠
    rerender(<TableRowActions rowLabel="Item 2" actions={[actions[0]!]} collapseThreshold={0} />);
    expect(screen.queryByRole("button", { name: "More actions for Item 2" })).not.toBeInTheDocument();

    rerender(<TableRowActions rowLabel="Item 2" actions={[actions[0]!, actions[1]!]} collapseThreshold={0} />);
    expect(screen.getByRole("button", { name: "More actions for Item 2" })).toBeInTheDocument();
  });

  it("支持键盘打开溢出菜单并用方向键导航与 Enter 激活菜单项", async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();
    const onArchive = vi.fn();
    const onDelete = vi.fn();

    render(
      <TableRowActions
        rowLabel="Row K"
        actions={[
          { key: "view", label: "View", onClick: vi.fn() },
          { key: "export", label: "Export", group: "primary", onClick: onExport },
          { key: "archive", label: "Archive", group: "status", onClick: onArchive },
          { key: "delete", label: "Delete", group: "danger", onClick: onDelete },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "More actions for Row K" });
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");

    const exportItem = screen.getByRole("menuitem", { name: "Export" });
    const archiveItem = screen.getByRole("menuitem", { name: "Archive" });
    await waitFor(() => {
      expect(exportItem).toHaveFocus();
    });

    await user.keyboard("{ArrowDown}");
    await waitFor(() => {
      expect(archiveItem).toHaveFocus();
    });

    await user.keyboard("{Enter}");
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(onExport).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("默认提供中性英文 aria-label（空 rowLabel 回退为 More actions），并支持 labels 全量覆写", () => {
    const actions: readonly RowActionItem[] = [
      { key: "view", label: "View", onClick: vi.fn() },
      { key: "edit", label: "Edit", onClick: vi.fn() },
      { key: "archive", label: "Archive", group: "status", onClick: vi.fn() },
      { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
    ];

    const { rerender } = render(<TableRowActions actions={actions} />);
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    rerender(<TableRowActions rowLabel="  " actions={actions} />);
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();

    rerender(<TableRowActions rowLabel="Invoice #42" actions={actions} />);
    expect(screen.getByRole("button", { name: "More actions for Invoice #42" })).toBeInTheDocument();

    rerender(
      <TableRowActions
        rowLabel="Invoice #42"
        actions={actions}
        labels={{ moreActions: (label) => `更多操作：${label}` }}
      />,
    );
    expect(screen.getByRole("button", { name: "更多操作：Invoice #42" })).toBeInTheDocument();

    rerender(<TableRowActions rowLabel="Invoice #42" actions={actions} labels={{ moreActions: "Row options" }} />);
    expect(screen.getByRole("button", { name: "Row options" })).toBeInTheDocument();
  });

  it("按 primary -> status -> danger 重排分组并在相邻非空组之间插入分隔线", async () => {
    const onExport = vi.fn();
    const { rerender } = render(
      <TableRowActions
        rowLabel="Order A"
        size="sm"
        actions={[
          { key: "view", label: "View", onClick: vi.fn() },
          { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
          { key: "archive", label: "Archive", group: "status", onClick: vi.fn() },
          { key: "export", label: "Export", group: "primary", onClick: onExport },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "More actions for Order A" });
    expect(trigger.className).toContain("size-7");
    fireEvent.click(trigger);

    const menu = await screen.findByRole("menu");
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).toEqual(["Export", "Archive", "Delete"]);
    expect(menu.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(items[2]).toHaveAttribute("data-variant", "destructive");
    expect(items[2]?.className).toContain("text-destructive");

    fireEvent.click(items[0]!);
    expect(onExport).toHaveBeenCalledTimes(1);

    // 缺少 status 组时，primary 与 danger 之间仅 1 条分隔线
    rerender(
      <TableRowActions
        rowLabel="Order A"
        actions={[
          { key: "view", label: "View", onClick: vi.fn() },
          { key: "edit", label: "Edit", group: "primary", onClick: vi.fn() },
          { key: "copy", label: "Copy", group: "primary", onClick: vi.fn() },
          { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More actions for Order A" }));
    const updatedMenu = await screen.findByRole("menu");
    expect(updatedMenu.querySelectorAll('[role="separator"]')).toHaveLength(1);
  });

  it("溢出菜单内存在 loading 项时触发按钮展示加载旋转与 aria-busy=true，菜单项显示 loadingLabel 且阻止点击", async () => {
    const onVerify = vi.fn();

    render(
      <TableRowActions
        rowLabel="Webhook #3"
        actions={[
          { key: "logs", label: "Logs", onClick: vi.fn() },
          {
            key: "verify",
            label: "Verify",
            group: "primary",
            loading: true,
            loadingLabel: "Verifying...",
            onClick: onVerify,
          },
          { key: "edit", label: "Edit", group: "primary", onClick: vi.fn() },
          { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
        ]}
      />,
    );

    const trigger = screen.getByRole("button", { name: "More actions for Webhook #3" });
    expect(trigger).toHaveAttribute("aria-busy", "true");
    expect(trigger.querySelector(".motion-safe\\:animate-spin")).toBeTruthy();

    fireEvent.click(trigger);
    const loadingItem = await screen.findByRole("menuitem", { name: "Verifying..." });
    expect(loadingItem).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(loadingItem);
    expect(onVerify).not.toHaveBeenCalled();
  });

  it("loading 为 true 时即使同时传入 disabledReason 也不展示禁用提示或辅助说明", async () => {
    render(
      <TableRowActions
        rowLabel="Sync job"
        actions={[
          {
            key: "run",
            label: "Run",
            disabled: true,
            loading: true,
            loadingLabel: "Running...",
            disabledReason: "Inline reason should stay hidden while loading",
            onClick: vi.fn(),
          },
          {
            key: "retry",
            label: "Retry",
            group: "primary",
            disabled: true,
            loading: true,
            loadingLabel: "Retrying...",
            disabledReason: "Overflow reason should stay hidden while loading",
            onClick: vi.fn(),
          },
          {
            key: "sync",
            label: "Sync",
            group: "status",
            loading: true,
            loadingLabel: "Syncing...",
            disabledReason: "Loading-only reason should stay hidden",
            onClick: vi.fn(),
          },
          { key: "delete", label: "Delete", group: "danger", onClick: vi.fn() },
        ]}
      />,
    );

    const runBtn = screen.getByRole("button", { name: "Running..." });
    expect(runBtn).toBeDisabled();
    expect(runBtn.closest('[data-slot="tooltip-trigger"]')).toBeNull();
    expect(screen.queryByText("Inline reason should stay hidden while loading")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "More actions for Sync job" }));
    const retryItem = await screen.findByRole("menuitem", { name: "Retrying..." });
    const syncItem = screen.getByRole("menuitem", { name: "Syncing..." });

    expect(retryItem).toHaveAttribute("aria-disabled", "true");
    expect(retryItem).not.toHaveAttribute("aria-describedby");
    expect(retryItem).toHaveAttribute("data-slot", "dropdown-menu-item");
    expect(syncItem).toHaveAttribute("aria-disabled", "true");
    expect(syncItem).not.toHaveAttribute("aria-describedby");
    expect(screen.queryByText("Overflow reason should stay hidden while loading")).not.toBeInTheDocument();
    expect(screen.queryByText("Loading-only reason should stay hidden")).not.toBeInTheDocument();

    fireEvent.pointerEnter(retryItem, { pointerType: "mouse" });
    fireEvent.mouseEnter(retryItem);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("平铺禁用按钮通过可聚焦 Tooltip 与 aria-describedby 展示原因（含键盘 Tab 聚焦），禁用链接退化为禁用按钮且不输出原生 title", async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();

    render(
      <TableRowActions
        rowLabel="Protected record"
        actions={[
          {
            key: "open",
            label: "Open",
            href: "/locked",
            disabled: true,
            disabledReason: "Archived records cannot be opened",
          },
          {
            key: "delete",
            label: "Delete",
            group: "danger",
            disabled: true,
            disabledReason: "Linked records prevent deletion",
            onClick: onDelete,
          },
        ]}
      />,
    );

    expect(screen.queryByRole("link", { name: "Open" })).not.toBeInTheDocument();
    const openBtn = screen.getByRole("button", { name: "Open" });
    expect(openBtn).toBeDisabled();

    const deleteBtn = screen.getByRole("button", { name: "Delete" });
    expect(deleteBtn).toBeDisabled();
    expect(deleteBtn).not.toHaveAttribute("title");
    expect(deleteBtn.parentElement).not.toHaveAttribute("title");

    fireEvent.click(deleteBtn);
    expect(onDelete).not.toHaveBeenCalled();

    const openTrigger = openBtn.closest('[data-slot="tooltip-trigger"]');
    const deleteTrigger = deleteBtn.closest('[data-slot="tooltip-trigger"]');
    expect(openTrigger).not.toBeNull();
    expect(deleteTrigger).not.toBeNull();
    expect(openTrigger).toHaveAttribute("tabindex", "0");
    expect(deleteTrigger).toHaveAttribute("tabindex", "0");

    // 显式 aria-describedby 关联 sr-only 禁用说明，确保读屏器聚焦直接朗读
    const deleteDescId = deleteTrigger?.getAttribute("aria-describedby");
    expect(deleteDescId).toBeTruthy();
    const deleteDesc = document.getElementById(deleteDescId!);
    expect(deleteDesc).toHaveTextContent("Linked records prevent deletion");
    expect(deleteDesc?.className).toContain("sr-only");

    // 键盘 Tab 聚焦触发平铺禁用操作 Tooltip
    await user.tab();
    expect(openTrigger).toHaveFocus();
    const openTooltip = await screen.findByRole("tooltip");
    expect(openTooltip).toHaveTextContent("Archived records cannot be opened");
    expect(openTooltip.className).toContain("motion-reduce:animate-none!");

    await user.tab();
    expect(deleteTrigger).toHaveFocus();
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent("Linked records prevent deletion");
    });
  });

  it("溢出禁用项保留 dropdown-menu-item 槽位、关联 aria-hidden 说明文本并展示左侧 Tooltip，Escape 可关闭菜单", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <TableRowActions
        rowLabel="Locked item"
        actions={[
          { key: "view", label: "View", onClick: vi.fn() },
          {
            key: "edit",
            label: "Edit",
            href: "/edit",
            icon: (
              <span aria-hidden="true" data-testid="edit-icon">
                I
              </span>
            ),
            group: "primary",
            disabled: true,
            disabledReason: "Read-only record",
            onClick: onEdit,
          },
          { key: "clone", label: "Clone", group: "primary", onClick: vi.fn() },
          {
            key: "delete",
            label: "Delete",
            group: "danger",
            disabled: true,
            disabledReason: "Referenced by active workflow",
            onClick: onDelete,
          },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More actions for Locked item" }));
    const menu = await screen.findByRole("menu");

    const editItem = screen.getByRole("menuitem", { name: "Edit" });
    expect(editItem.tagName).not.toBe("A");
    expect(editItem).toHaveAttribute("aria-disabled", "true");
    expect(editItem).toHaveAttribute("data-slot", "dropdown-menu-item");
    const editDescId = editItem.getAttribute("aria-describedby");
    expect(editDescId).toBeTruthy();
    const editDesc = document.getElementById(editDescId!);
    expect(editDesc).toHaveTextContent("Read-only record");
    expect(editDesc).toHaveAttribute("aria-hidden", "true");
    expect(editDesc?.className).toContain("pl-7.5");

    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });
    expect(deleteItem).toHaveAttribute("aria-disabled", "true");
    expect(deleteItem).toHaveAttribute("data-slot", "dropdown-menu-item");
    const deleteDescId = deleteItem.getAttribute("aria-describedby");
    expect(deleteDescId).toBeTruthy();
    const deleteDesc = document.getElementById(deleteDescId!);
    expect(deleteDesc).toHaveTextContent("Referenced by active workflow");
    expect(deleteDesc).toHaveAttribute("aria-hidden", "true");

    fireEvent.pointerEnter(deleteItem, { pointerType: "mouse" });
    fireEvent.mouseEnter(deleteItem);
    fireEvent.mouseMove(deleteItem);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Referenced by active workflow");
    expect(tooltip.className).toContain("motion-reduce:animate-none!");

    fireEvent.click(editItem);
    fireEvent.click(deleteItem);
    expect(onEdit).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  it("源码首行声明 use client 且零 next/link 耦合与硬编码色号", () => {
    const sourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "table-row-actions.tsx");
    const source = readFileSync(sourcePath, "utf8");
    expect(source.startsWith('"use client";')).toBe(true);
    expect(source).not.toContain("next/link");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
