import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("平铺禁用按钮通过可聚焦 Tooltip 展示原因，禁用链接退化为禁用按钮且不输出原生 title", async () => {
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

    const trigger = deleteBtn.closest('[data-slot="tooltip-trigger"]');
    expect(trigger).not.toBeNull();
    expect(trigger).toHaveAttribute("tabindex", "0");

    fireEvent.pointerEnter(trigger!, { pointerType: "mouse" });
    fireEvent.mouseEnter(trigger!);
    fireEvent.mouseMove(trigger!);

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Linked records prevent deletion");
  });

  it("溢出禁用项关联菜单内 aria-describedby 说明文本并展示左侧 Tooltip，Escape 可关闭菜单", async () => {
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
    const editDescId = editItem.getAttribute("aria-describedby");
    expect(editDescId).toBeTruthy();
    const editDesc = document.getElementById(editDescId!);
    expect(editDesc).toHaveTextContent("Read-only record");
    expect(editDesc?.className).toContain("pl-7.5");

    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });
    expect(deleteItem).toHaveAttribute("aria-disabled", "true");
    const deleteDescId = deleteItem.getAttribute("aria-describedby");
    expect(deleteDescId).toBeTruthy();
    expect(document.getElementById(deleteDescId!)).toHaveTextContent("Referenced by active workflow");

    fireEvent.pointerEnter(deleteItem, { pointerType: "mouse" });
    fireEvent.mouseEnter(deleteItem);
    fireEvent.mouseMove(deleteItem);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Referenced by active workflow");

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
