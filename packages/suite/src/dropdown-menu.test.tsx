import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu.js";

describe("hiweb-suite dropdown-menu", () => {
  it("支持展开/收起、分组标签、分隔线、default/destructive 变体、点击回调、禁用拦截与 Escape 关闭", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onArchive = vi.fn();
    const onDelete = vi.fn();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Open menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Actions</DropdownMenuLabel>
            <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
            <DropdownMenuItem disabled onClick={onArchive}>
              Archive
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole("button", { name: "Open menu" });
    expect(trigger).toHaveAttribute("data-slot", "dropdown-menu-trigger");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(trigger);
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveAttribute("data-slot", "dropdown-menu-content");
    expect(menu.className).toContain("motion-safe:data-open:animate-in");
    expect(menu.className).toContain("motion-safe:data-closed:animate-out");
    expect(menu.className).toContain("motion-reduce:animate-none!");
    expect(menu.className).toContain("motion-reduce:transition-none");
    expect(screen.getByText("Actions")).toHaveAttribute("data-slot", "dropdown-menu-label");
    expect(menu.querySelector('[data-slot="dropdown-menu-separator"]')).toHaveAttribute("role", "separator");

    const editItem = screen.getByRole("menuitem", { name: "Edit" });
    const archiveItem = screen.getByRole("menuitem", { name: "Archive" });
    const deleteItem = screen.getByRole("menuitem", { name: "Delete" });

    expect(editItem).toHaveAttribute("data-variant", "default");
    expect(archiveItem).toHaveAttribute("aria-disabled", "true");
    expect(deleteItem).toHaveAttribute("data-variant", "destructive");
    expect(deleteItem.className).toContain("text-destructive");

    // 禁用项点击不触发回调
    await user.click(archiveItem);
    expect(onArchive).not.toHaveBeenCalled();

    // Escape 关闭菜单
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    // 重新打开并触发正常项
    await user.click(trigger);
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });
  });

  it("通过 mergeSlotClassName 合并静态字符串与 Base UI 函数式 className 状态回调", async () => {
    const user = userEvent.setup();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger className={(state) => (state.open ? "trigger-open" : "trigger-closed")}>
          Options
        </DropdownMenuTrigger>
        <DropdownMenuContent className={(state) => (state.open ? "p-3 content-open" : "content-closed")}>
          <DropdownMenuGroup className={() => "group-fn"}>
            <DropdownMenuLabel className={() => "px-4 label-fn"}>Section</DropdownMenuLabel>
            <DropdownMenuItem className={(state) => (state.highlighted ? "px-4 item-highlighted" : "px-3 item-idle")}>
              Active action
            </DropdownMenuItem>
            <DropdownMenuItem disabled className={(state) => (state.disabled ? "item-disabled-fn" : "item-enabled-fn")}>
              Locked action
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator className={() => "my-2 separator-fn"} />
          <DropdownMenuGroup className="group-static">
            <DropdownMenuItem className="px-5 item-static">Static action</DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole("button", { name: "Options" });
    expect(trigger.className).toContain("trigger-closed");

    await user.click(trigger);
    const menu = await screen.findByRole("menu");
    await waitFor(() => {
      expect(trigger.className).toContain("trigger-open");
    });
    expect(menu.className).toContain("content-open");
    expect(menu.className).toContain("p-3");
    expect(menu.className).not.toMatch(/(?:^|\s)p-1(?:\s|$)/);

    const label = screen.getByText("Section");
    expect(label.className).toContain("label-fn");
    expect(label.className).toContain("px-4");
    expect(label.className).not.toMatch(/(?:^|\s)px-2(?:\s|$)/);

    const group = label.closest('[data-slot="dropdown-menu-group"]');
    expect(group?.className).toContain("group-fn");

    const separator = menu.querySelector('[data-slot="dropdown-menu-separator"]');
    expect(separator?.className).toContain("separator-fn");
    expect(separator?.className).toContain("my-2");
    expect(separator?.className).not.toMatch(/(?:^|\s)my-1(?:\s|$)/);

    const lockedItem = screen.getByRole("menuitem", { name: "Locked action" });
    expect(lockedItem.className).toContain("item-disabled-fn");
    expect(lockedItem.className).toContain("rounded-md");

    const staticItem = screen.getByRole("menuitem", { name: "Static action" });
    expect(staticItem.className).toContain("item-static");
    expect(staticItem.className).toContain("px-5");
    expect(staticItem.className).not.toMatch(/(?:^|\s)px-2(?:\s|$)/);

    const activeItem = screen.getByRole("menuitem", { name: "Active action" });
    await user.hover(activeItem);
    await waitFor(() => {
      expect(activeItem.className).toContain("item-highlighted");
      expect(activeItem.className).toContain("px-4");
    });
  });

  it("支持键盘 ArrowDown 与 Enter 激活菜单项", async () => {
    const user = userEvent.setup();
    const onFirst = vi.fn();
    const onSecond = vi.fn();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Keyboard menu</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={onFirst}>First</DropdownMenuItem>
          <DropdownMenuItem onClick={onSecond}>Second</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole("button", { name: "Keyboard menu" });
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");

    const firstItem = screen.getByRole("menuitem", { name: "First" });
    const secondItem = screen.getByRole("menuitem", { name: "Second" });
    await waitFor(() => {
      expect(firstItem).toHaveFocus();
    });

    await user.keyboard("{ArrowDown}");
    await waitFor(() => {
      expect(secondItem).toHaveFocus();
    });
    await user.keyboard("{Enter}");
    expect(onSecond).toHaveBeenCalledTimes(1);
    expect(onFirst).not.toHaveBeenCalled();
  });

  it("源码首行声明 use client 且使用显式过渡属性、ease-(--ease-out) 与高优先级减弱动态动画类", () => {
    const sourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "dropdown-menu.tsx");
    const source = readFileSync(sourcePath, "utf8");
    expect(source.startsWith('"use client";')).toBe(true);
    expect(source).not.toContain("transition-all");
    expect(source).toContain("ease-(--ease-out)");
    expect(source).toContain("motion-safe:data-open:animate-in");
    expect(source).toContain("motion-safe:data-closed:animate-out");
    expect(source).toContain("motion-reduce:animate-none!");
    expect(source).toContain("motion-reduce:transition-none");
    expect(source).toContain("data-[side=inline-start]:slide-in-from-right-2");
    expect(source).toContain("data-[side=inline-end]:slide-in-from-left-2");
    expect(source).not.toMatch(/(?<![:\w-])data-open:animate-in\b/);
    expect(source).not.toMatch(/(?<![:\w-])data-closed:animate-out\b/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
