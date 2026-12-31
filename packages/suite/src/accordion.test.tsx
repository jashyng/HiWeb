import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, type AccordionProps } from "./accordion.js";

describe("hiweb-suite accordion", () => {
  it("支持单选展开收起、multiple 多选展开、受控模式与禁用项", async () => {
    const user = userEvent.setup();
    render(
      <Accordion defaultValue={["a"]}>
        <AccordionItem value="a">
          <AccordionTrigger>First section</AccordionTrigger>
          <AccordionContent>First content</AccordionContent>
        </AccordionItem>
        <AccordionItem value="b">
          <AccordionTrigger>Second section</AccordionTrigger>
          <AccordionContent>Second content</AccordionContent>
        </AccordionItem>
        <AccordionItem value="c" disabled>
          <AccordionTrigger>Disabled section</AccordionTrigger>
          <AccordionContent>Disabled content</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const firstTrigger = screen.getByRole("button", { name: "First section" });
    const secondTrigger = screen.getByRole("button", { name: "Second section" });
    const disabledTrigger = screen.getByRole("button", { name: "Disabled section" });

    expect(firstTrigger).toHaveAttribute("aria-expanded", "true");
    expect(secondTrigger).toHaveAttribute("aria-expanded", "false");
    expect(disabledTrigger).toBeDisabled();

    const firstPanelId = firstTrigger.getAttribute("aria-controls");
    expect(firstPanelId).toBeTruthy();
    const firstPanel = document.getElementById(firstPanelId!);
    expect(firstPanel).toHaveAttribute("role", "region");
    expect(firstPanel).toHaveAttribute("aria-labelledby", firstTrigger.id);
    expect(firstPanel).toBeVisible();

    // 单选模式：点击第二项后展开第二项并收起第一项
    await user.click(secondTrigger);
    expect(firstTrigger).toHaveAttribute("aria-expanded", "false");
    expect(secondTrigger).toHaveAttribute("aria-expanded", "true");

    // 点击禁用项无变化
    await user.click(disabledTrigger);
    expect(disabledTrigger).toHaveAttribute("aria-expanded", "false");

    // 再次点击第二项收起
    await user.click(secondTrigger);
    expect(secondTrigger).toHaveAttribute("aria-expanded", "false");
  });

  it("支持 multiple 多项同时展开与受控 onValueChange 回调", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Accordion multiple defaultValue={["one"]} onValueChange={onValueChange}>
        <AccordionItem value="one">
          <AccordionTrigger headerRender={<h2 />}>Topic one</AccordionTrigger>
          <AccordionContent>Detail one</AccordionContent>
        </AccordionItem>
        <AccordionItem value="two">
          <AccordionTrigger headerRender={<h2 />}>Topic two</AccordionTrigger>
          <AccordionContent>Detail two</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    const triggerOne = screen.getByRole("button", { name: "Topic one" });
    const triggerTwo = screen.getByRole("button", { name: "Topic two" });

    expect(triggerOne).toHaveAttribute("aria-expanded", "true");
    expect(triggerTwo).toHaveAttribute("aria-expanded", "false");

    await user.click(triggerTwo);
    expect(triggerOne).toHaveAttribute("aria-expanded", "true");
    expect(triggerTwo).toHaveAttribute("aria-expanded", "true");
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange.mock.calls[0]?.[0]).toEqual(["one", "two"]);
  });

  it("支持键盘操作：Enter/Space 切换、ArrowDown/ArrowUp/Home/End 在可用触发器间循环导航并跳过禁用项", async () => {
    const user = userEvent.setup();
    render(
      <Accordion>
        <AccordionItem value="k1">
          <AccordionTrigger>Item 1</AccordionTrigger>
          <AccordionContent>Body 1</AccordionContent>
        </AccordionItem>
        <AccordionItem value="k2" disabled>
          <AccordionTrigger>Item 2 disabled</AccordionTrigger>
          <AccordionContent>Body 2</AccordionContent>
        </AccordionItem>
        <AccordionItem value="k3">
          <AccordionTrigger>Item 3</AccordionTrigger>
          <AccordionContent>Body 3</AccordionContent>
        </AccordionItem>
        <AccordionItem value="k4">
          <AccordionTrigger>Item 4</AccordionTrigger>
          <AccordionContent>Body 4</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const t1 = screen.getByRole("button", { name: "Item 1" });
    const t3 = screen.getByRole("button", { name: "Item 3" });
    const t4 = screen.getByRole("button", { name: "Item 4" });

    t1.focus();
    expect(t1).toHaveFocus();

    // Enter 展开，Space 收起
    await user.keyboard("{Enter}");
    expect(t1).toHaveAttribute("aria-expanded", "true");
    await user.keyboard(" ");
    expect(t1).toHaveAttribute("aria-expanded", "false");

    // ArrowDown 跳过禁用的 Item 2 落到 Item 3
    await user.keyboard("{ArrowDown}");
    expect(t3).toHaveFocus();

    // ArrowDown 到 Item 4，再按 ArrowDown 循环回 Item 1
    await user.keyboard("{ArrowDown}");
    expect(t4).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(t1).toHaveFocus();

    // ArrowUp 循环到最后一项 Item 4
    await user.keyboard("{ArrowUp}");
    expect(t4).toHaveFocus();

    // Home 到首项，End 到末项
    await user.keyboard("{Home}");
    expect(t1).toHaveFocus();
    await user.keyboard("{End}");
    expect(t4).toHaveFocus();
  });

  it("支持受控 value 与嵌套 Accordion 键盘隔离，并尊重自定义 onKeyDown preventDefault", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    const { rerender } = render(
      <Accordion value={["outer-1"]} onValueChange={onValueChange}>
        <AccordionItem value="outer-1">
          <AccordionTrigger>Outer 1</AccordionTrigger>
          <AccordionContent>
            <Accordion defaultValue={["inner-1"]}>
              <AccordionItem value="inner-1">
                <AccordionTrigger>Inner 1</AccordionTrigger>
                <AccordionContent>Inner body 1</AccordionContent>
              </AccordionItem>
              <AccordionItem value="inner-2">
                <AccordionTrigger>Inner 2</AccordionTrigger>
                <AccordionContent>Inner body 2</AccordionContent>
              </AccordionItem>
            </Accordion>
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="outer-2">
          <AccordionTrigger
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
              }
            }}
          >
            Outer 2
          </AccordionTrigger>
          <AccordionContent expandOnPrint={false}>Outer body 2</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const outer1 = screen.getByRole("button", { name: "Outer 1" });
    const outer2 = screen.getByRole("button", { name: "Outer 2" });
    const inner1 = screen.getByRole("button", { name: "Inner 1" });
    const inner2 = screen.getByRole("button", { name: "Inner 2" });

    // 外层 ArrowDown 跳过内层触发器直接切到 Outer 2
    outer1.focus();
    await user.keyboard("{ArrowDown}");
    expect(outer2).toHaveFocus();

    // Outer 2 阻止了 ArrowDown 默认行为时焦点留在 Outer 2
    await user.keyboard("{ArrowDown}");
    expect(outer2).toHaveFocus();

    // 内层触发器只在内层循环
    inner1.focus();
    await user.keyboard("{ArrowDown}");
    expect(inner2).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(inner1).toHaveFocus();

    // 受控模式点击 Outer 2 仅通知 onValueChange，父组件未更新 value 前保持关闭
    await user.click(outer2);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange.mock.calls[0]?.[0]).toEqual(["outer-2"]);
    expect(outer2).toHaveAttribute("aria-expanded", "false");

    // 单个面板显式关闭 expandOnPrint 后未挂载
    expect(screen.queryByText("Outer body 2")).not.toBeInTheDocument();

    rerender(
      <Accordion value={["outer-2"]} onValueChange={onValueChange}>
        <AccordionItem value="outer-1">
          <AccordionTrigger>Outer 1</AccordionTrigger>
          <AccordionContent>Outer body 1</AccordionContent>
        </AccordionItem>
        <AccordionItem value="outer-2">
          <AccordionTrigger>Outer 2</AccordionTrigger>
          <AccordionContent expandOnPrint={false}>Outer body 2</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    expect(screen.getByRole("button", { name: "Outer 2" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Outer body 2")).toBeVisible();
  });

  it("遵循 prefers-reduced-motion、禁用 transition-all、默认在打印媒体下保留挂载并自动展开", () => {
    const { container, rerender } = render(
      <Accordion>
        <AccordionItem value="p1">
          <AccordionTrigger>Printable section</AccordionTrigger>
          <AccordionContent>Hidden on screen, visible in print</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const root = container.querySelector('[data-slot="accordion"]') as HTMLElement;
    expect(root).toHaveAttribute("data-print-expand", "true");

    const trigger = screen.getByRole("button", { name: "Printable section" });
    expect(trigger.className).not.toContain("transition-all");
    expect(trigger).toHaveClass("ease-(--ease-out)", "motion-reduce:transition-none");

    const chevron = trigger.querySelector("svg");
    expect(chevron).toHaveAttribute("aria-hidden", "true");
    expect(chevron).toHaveClass("ease-(--ease-out)", "motion-reduce:transition-none", "print:hidden");

    const header = container.querySelector('[data-slot="accordion-header"]');
    expect(header).toHaveClass("print:break-after-avoid");

    // 默认折叠态面板保留挂载（keepMounted = true），以 hidden 隐藏于屏幕、由 @media print 展开
    const panel = container.querySelector('[data-slot="accordion-content"]') as HTMLElement;
    expect(panel).toBeInTheDocument();
    expect(panel).toHaveAttribute("hidden");
    expect(panel).toHaveAttribute("data-print-expand", "true");
    expect(panel).toHaveTextContent("Hidden on screen, visible in print");
    expect(panel.className).not.toContain("transition-all");
    expect(panel).toHaveClass(
      "ease-(--ease-out)",
      "motion-reduce:transition-none",
      "motion-reduce:duration-0",
      "print:block",
      "print:h-auto",
      "print:overflow-visible",
      "print:opacity-100",
    );

    // 显式关闭 expandOnPrint 后不再强制保留关闭面板挂载或打印展开属性
    rerender(
      <Accordion expandOnPrint={false}>
        <AccordionItem value="p1">
          <AccordionTrigger>Screen-only section</AccordionTrigger>
          <AccordionContent>Unmounted when closed</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    expect(container.querySelector('[data-slot="accordion"]')).toHaveAttribute("data-print-expand", "false");
    expect(container.querySelector('[data-slot="accordion-content"]')).not.toBeInTheDocument();

    // 验证源码 "use client" 与 tokens.css 的 @layer base @media print 规则
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(dir, "accordion.tsx"), "utf8");
    expect(src.startsWith('"use client";')).toBe(true);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toContain("transition-all");

    const tokensCss = readFileSync(path.join(dir, "tokens.css"), "utf8");
    expect(tokensCss).toContain("@media print");
    expect(tokensCss).toContain('[data-slot="accordion-content"][data-print-expand="true"][hidden]');
    expect(tokensCss).toContain("display: block !important;");
    expect(tokensCss).toContain("height: auto !important;");
    expect(tokensCss).toContain("overflow: visible !important;");
  });

  it("正确继承根级 keepMounted 与 hiddenUntilFound 契约且不触发 Base UI 冲突告警", async () => {
    const user = userEvent.setup();
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    try {
      // 1. <Accordion keepMounted={false}>：即使默认 expandOnPrint=true，闭合面板也不应保持挂载
      const { container, rerender } = render(
        <Accordion keepMounted={false}>
          <AccordionItem value="km1">
            <AccordionTrigger>Unmounted section</AccordionTrigger>
            <AccordionContent>Lazy panel body</AccordionContent>
          </AccordionItem>
        </Accordion>,
      );

      expect(container.querySelector('[data-slot="accordion-content"]')).not.toBeInTheDocument();
      expect(screen.queryByText("Lazy panel body")).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Unmounted section" }));
      expect(screen.getByText("Lazy panel body")).toBeVisible();

      // 2. <Accordion expandOnPrint={false} keepMounted>：显式 keepMounted 不应被 expandOnPrint=false 覆写
      rerender(
        <Accordion expandOnPrint={false} keepMounted>
          <AccordionItem value="km2">
            <AccordionTrigger>Kept section</AccordionTrigger>
            <AccordionContent>Kept closed body</AccordionContent>
          </AccordionItem>
        </Accordion>,
      );

      const keptPanel = container.querySelector('[data-slot="accordion-content"]');
      expect(keptPanel).toBeInTheDocument();
      expect(keptPanel).toHaveAttribute("hidden");
      expect(keptPanel).toHaveAttribute("data-print-expand", "false");
      expect(keptPanel).toHaveTextContent("Kept closed body");

      // 3. <Accordion hiddenUntilFound expandOnPrint={false}>：闭合面板保留挂载且无 Base UI 告警
      rerender(
        <Accordion hiddenUntilFound expandOnPrint={false}>
          <AccordionItem value="km3">
            <AccordionTrigger>Searchable section</AccordionTrigger>
            <AccordionContent>Until-found body</AccordionContent>
          </AccordionItem>
        </Accordion>,
      );

      const searchablePanel = container.querySelector('[data-slot="accordion-content"]');
      expect(searchablePanel).toBeInTheDocument();
      expect(searchablePanel).toHaveAttribute("hidden", "until-found");
      expect(searchablePanel).toHaveAttribute("data-print-expand", "false");
      expect(searchablePanel).toHaveTextContent("Until-found body");

      // 4. 根级 hiddenUntilFound + 面板级 expandOnPrint={false} 同样不注入 keepMounted={false} 触发告警
      rerender(
        <Accordion hiddenUntilFound>
          <AccordionItem value="km4">
            <AccordionTrigger>Panel override searchable</AccordionTrigger>
            <AccordionContent expandOnPrint={false}>Panel override until-found</AccordionContent>
          </AccordionItem>
        </Accordion>,
      );

      const panelOverrideSearchable = container.querySelector('[data-slot="accordion-content"]');
      expect(panelOverrideSearchable).toBeInTheDocument();
      expect(panelOverrideSearchable).toHaveAttribute("hidden", "until-found");
      expect(panelOverrideSearchable).toHaveAttribute("data-print-expand", "false");
      expect(warnSpy).not.toHaveBeenCalled();

      // 5. 根级 expandOnPrint={false} + 面板级 expandOnPrint={true} 允许单个面板按需保活以支持打印展开
      rerender(
        <Accordion expandOnPrint={false}>
          <AccordionItem value="km5">
            <AccordionTrigger>Print-enabled item</AccordionTrigger>
            <AccordionContent expandOnPrint={true}>Printable single panel</AccordionContent>
          </AccordionItem>
        </Accordion>,
      );

      const printableOverride = container.querySelector('[data-slot="accordion-content"]');
      expect(printableOverride).toBeInTheDocument();
      expect(printableOverride).toHaveAttribute("hidden");
      expect(printableOverride).toHaveAttribute("data-print-expand", "true");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("支持在 Accordion/Item/Trigger/Header/Content 传入 Base UI 函数式 className 并随状态合并", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Accordion
        defaultValue={["fn-1"]}
        className={(state) => (state.value.includes("fn-1") ? "root-open" : "root-closed")}
      >
        <AccordionItem value="fn-1" className={(state) => (state.open ? "item-open" : "item-closed")}>
          <AccordionTrigger
            headerClassName={(state) => (state.open ? "header-open" : "header-closed")}
            className={(state) => (state.open ? "trigger-open py-6" : "trigger-closed")}
          >
            Dynamic class trigger
          </AccordionTrigger>
          <AccordionContent className={(state) => (state.open ? "panel-open" : "panel-closed")}>
            Dynamic class content
          </AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    const root = container.querySelector('[data-slot="accordion"]') as HTMLElement;
    const item = container.querySelector('[data-slot="accordion-item"]') as HTMLElement;
    const header = container.querySelector('[data-slot="accordion-header"]') as HTMLElement;
    const trigger = screen.getByRole("button", { name: "Dynamic class trigger" });
    const panel = container.querySelector('[data-slot="accordion-content"]') as HTMLElement;

    expect(root).toHaveClass("flex", "w-full", "flex-col", "root-open");
    expect(item).toHaveClass("border-b", "border-border", "item-open");
    expect(header).toHaveClass("flex", "print:break-after-avoid", "header-open");
    expect(trigger).toHaveClass("trigger-open", "py-6");
    expect(trigger).not.toHaveClass("py-3.5");
    expect(panel).toHaveClass("overflow-hidden", "panel-open");

    await user.click(trigger);

    expect(root).toHaveClass("flex", "root-closed");
    expect(root).not.toHaveClass("root-open");
    expect(item).toHaveClass("border-b", "item-closed");
    expect(header).toHaveClass("flex", "header-closed");
    expect(trigger).toHaveClass("trigger-closed", "py-3.5");
    expect(trigger).not.toHaveClass("trigger-open", "py-6");
    expect(panel).toHaveClass("overflow-hidden", "panel-closed");
  });

  it("键盘导航透传修饰键组合（Cmd+ArrowUp/Down、Ctrl+Home/End 等）并跳过 hidden 与 inert 触发器", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Accordion>
        <AccordionItem value="v1">
          <AccordionTrigger>Visible 1</AccordionTrigger>
          <AccordionContent>Visible body 1</AccordionContent>
        </AccordionItem>
        <AccordionItem value="h-item" hidden>
          <AccordionTrigger>Hidden item trigger</AccordionTrigger>
          <AccordionContent>Hidden item body</AccordionContent>
        </AccordionItem>
        <AccordionItem value="h-trigger">
          <AccordionTrigger hidden>Hidden trigger</AccordionTrigger>
          <AccordionContent>Hidden trigger body</AccordionContent>
        </AccordionItem>
        <div inert>
          <AccordionItem value="i-ancestor">
            <AccordionTrigger>Inert ancestor trigger</AccordionTrigger>
            <AccordionContent>Inert ancestor body</AccordionContent>
          </AccordionItem>
        </div>
        <AccordionItem value="i-trigger">
          <AccordionTrigger inert>Inert trigger</AccordionTrigger>
          <AccordionContent>Inert trigger body</AccordionContent>
        </AccordionItem>
        <AccordionItem value="v2">
          <AccordionTrigger>Visible 2</AccordionTrigger>
          <AccordionContent>Visible body 2</AccordionContent>
        </AccordionItem>
        <AccordionItem value="v3">
          <AccordionTrigger>Visible 3</AccordionTrigger>
          <AccordionContent>Visible body 3</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    expect(container.querySelectorAll('[data-slot="accordion-trigger"]')).toHaveLength(7);
    expect(container.querySelectorAll("[hidden]")).not.toHaveLength(0);
    expect(container.querySelectorAll("[inert]")).toHaveLength(2);

    const v1 = screen.getByRole("button", { name: "Visible 1" });
    const v2 = screen.getByRole("button", { name: "Visible 2" });
    const v3 = screen.getByRole("button", { name: "Visible 3" });

    // 跳过所有 hidden / inert（含祖先）触发器
    v1.focus();
    await user.keyboard("{ArrowDown}");
    expect(v2).toHaveFocus();

    await user.keyboard("{ArrowUp}");
    expect(v1).toHaveFocus();

    await user.keyboard("{End}");
    expect(v3).toHaveFocus();

    await user.keyboard("{Home}");
    expect(v1).toHaveFocus();

    // 修饰键组合不得劫持默认行为或移动焦点
    v2.focus();
    expect(v2).toHaveFocus();
    for (const init of [
      { key: "ArrowUp", metaKey: true },
      { key: "ArrowDown", metaKey: true },
      { key: "Home", ctrlKey: true },
      { key: "End", ctrlKey: true },
      { key: "ArrowDown", altKey: true },
      { key: "ArrowDown", shiftKey: true },
    ]) {
      const notPrevented = fireEvent.keyDown(v2, init);
      expect(notPrevented).toBe(true);
      expect(v2).toHaveFocus();
    }
  });

  it("保留 AccordionProps<Value = string> 严格泛型类型推导", async () => {
    const user = userEvent.setup();
    type SectionId = "overview" | "faq";
    const recorded: SectionId[][] = [];

    expectTypeOf<NonNullable<AccordionProps["value"]>>().toEqualTypeOf<string[]>();
    expectTypeOf<NonNullable<AccordionProps<SectionId>["value"]>>().toEqualTypeOf<SectionId[]>();

    render(
      <Accordion<SectionId>
        defaultValue={["overview"]}
        onValueChange={(nextValue) => {
          expectTypeOf(nextValue).toEqualTypeOf<SectionId[]>();
          recorded.push(nextValue);
        }}
      >
        <AccordionItem value="overview">
          <AccordionTrigger>Overview</AccordionTrigger>
          <AccordionContent>Overview body</AccordionContent>
        </AccordionItem>
        <AccordionItem value="faq">
          <AccordionTrigger>FAQ</AccordionTrigger>
          <AccordionContent>FAQ body</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );

    await user.click(screen.getByRole("button", { name: "FAQ" }));
    expect(recorded).toEqual([["faq"]]);
  });
});
