"use client";

import { Accordion as AccordionPrimitive } from "@base-ui/react/accordion";
import { ChevronDownIcon } from "lucide-react";
import { createContext, type KeyboardEvent, useContext, useMemo } from "react";

import { cn } from "./cn.js";

interface AccordionOptionsContextValue {
  readonly expandOnPrint: boolean;
  readonly hiddenUntilFound: boolean;
}

const AccordionOptionsContext = createContext<AccordionOptionsContextValue>({
  expandOnPrint: true,
  hiddenUntilFound: false,
});

const NAVIGATION_KEYS = new Set(["ArrowDown", "ArrowUp", "Home", "End"]);

type BaseUIClassName<State> = string | ((state: State) => string | undefined) | undefined;

function mergeClassName<State>(
  baseClassName: string,
  className: BaseUIClassName<State>,
): string | ((state: State) => string | undefined) {
  if (typeof className === "function") {
    return (state) => cn(baseClassName, className(state));
  }
  return cn(baseClassName, className);
}

function isHiddenOrInert(element: Element): boolean {
  let node: Element | null = element;
  while (node) {
    const htmlNode = node as Partial<HTMLElement>;
    if (
      node.hasAttribute("hidden") ||
      node.hasAttribute("inert") ||
      Boolean(htmlNode.hidden) ||
      Boolean(htmlNode.inert)
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function focusAdjacentTrigger(event: KeyboardEvent<HTMLButtonElement>): void {
  if (
    event.defaultPrevented ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    !NAVIGATION_KEYS.has(event.key)
  ) {
    return;
  }
  const current = event.currentTarget;
  const root = current.closest('[data-slot="accordion"]');
  if (!root) {
    return;
  }
  const triggers = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-slot="accordion-trigger"]')).filter(
    (button) =>
      button.closest('[data-slot="accordion"]') === root &&
      !button.disabled &&
      button.getAttribute("aria-disabled") !== "true" &&
      !isHiddenOrInert(button),
  );
  const currentIndex = triggers.indexOf(current);
  if (currentIndex < 0 || triggers.length <= 1) {
    return;
  }

  let nextIndex = currentIndex;
  if (event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % triggers.length;
  } else if (event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + triggers.length) % triggers.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = triggers.length - 1;
  }

  event.preventDefault();
  triggers[nextIndex]?.focus();
}

/** `Accordion` 根容器属性。 */
export interface AccordionProps<Value = string> extends AccordionPrimitive.Root.Props<Value> {
  /**
   * 是否在 `@media print` 打印媒体下自动展开全部折叠面板，便于文档或手册全书打印（默认 `true`）。
   * 打印自动展开样式依赖消费方引入 `@jashyng/hiweb-suite/tokens.css`。
   */
  readonly expandOnPrint?: boolean;
}

/** `AccordionItem` 折叠项属性。 */
export type AccordionItemProps = AccordionPrimitive.Item.Props;

/** `AccordionTrigger` 触发标题栏属性。 */
export interface AccordionTriggerProps extends AccordionPrimitive.Trigger.Props {
  readonly headerClassName?: AccordionPrimitive.Header.Props["className"];
  readonly headerRender?: AccordionPrimitive.Header.Props["render"];
}

/** `AccordionContent` 折叠内容面板属性。 */
export interface AccordionContentProps extends AccordionPrimitive.Panel.Props {
  /**
   * 覆盖根级 `expandOnPrint` 设置，控制当前面板在 `@media print` 下是否自动展开。
   * 打印自动展开样式依赖消费方引入 `@jashyng/hiweb-suite/tokens.css`。
   */
  readonly expandOnPrint?: boolean;
  readonly innerClassName?: string;
}

/**
 * 基于 `@base-ui/react/accordion` 的无障碍折叠面板根容器，默认支持打印媒体自动展开与键盘焦点导航。
 *
 * 打印自动展开样式依赖消费方引入 `@jashyng/hiweb-suite/tokens.css`（其中 `@layer base` `@media print` 规则会覆盖关闭面板的 `[hidden]` 隐藏态）。
 */
function Accordion<Value = string>({
  className,
  expandOnPrint = true,
  hiddenUntilFound,
  keepMounted,
  ...props
}: AccordionProps<Value>) {
  const resolvedKeepMounted = hiddenUntilFound ? keepMounted : (keepMounted ?? expandOnPrint);
  const options = useMemo(
    () => ({
      expandOnPrint,
      hiddenUntilFound: Boolean(hiddenUntilFound),
    }),
    [expandOnPrint, hiddenUntilFound],
  );

  return (
    <AccordionOptionsContext.Provider value={options}>
      <AccordionPrimitive.Root<Value>
        data-slot="accordion"
        data-print-expand={expandOnPrint ? "true" : "false"}
        hiddenUntilFound={hiddenUntilFound}
        keepMounted={resolvedKeepMounted}
        className={mergeClassName("flex w-full flex-col", className)}
        {...props}
      />
    </AccordionOptionsContext.Provider>
  );
}

/** 单个可折叠条目容器。 */
function AccordionItem({ className, ...props }: AccordionItemProps) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={mergeClassName("border-b border-border last:border-b-0", className)}
      {...props}
    />
  );
}

/** 折叠项标题按钮，内置 `Enter`/`Space` 切换及 `ArrowUp`/`ArrowDown`/`Home`/`End` 键盘焦点导航。 */
function AccordionTrigger({
  className,
  headerClassName,
  headerRender,
  onKeyDown,
  children,
  ...props
}: AccordionTriggerProps) {
  const handleKeyDown: NonNullable<AccordionTriggerProps["onKeyDown"]> = (event) => {
    onKeyDown?.(event);
    focusAdjacentTrigger(event);
  };

  return (
    <AccordionPrimitive.Header
      data-slot="accordion-header"
      className={mergeClassName("flex print:break-after-avoid", headerClassName)}
      render={headerRender}
    >
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        onKeyDown={handleKeyDown}
        className={mergeClassName(
          "group/accordion-trigger flex flex-1 items-center justify-between gap-4 py-3.5 text-left text-sm font-medium text-foreground transition-[color,background-color] duration-150 ease-(--ease-out) outline-none hover:text-primary focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none",
          className,
        )}
        {...props}
      >
        <span className="min-w-0 flex-1">{children}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-(--ease-out) group-data-panel-open/accordion-trigger:rotate-180 motion-reduce:transition-none print:hidden"
        />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

/**
 * 折叠内容面板，遵循 `prefers-reduced-motion` 并在打印媒体下自动展开内容。
 *
 * 打印自动展开样式依赖消费方引入 `@jashyng/hiweb-suite/tokens.css`。
 */
function AccordionContent({
  className,
  innerClassName,
  expandOnPrint,
  hiddenUntilFound,
  keepMounted,
  children,
  ...props
}: AccordionContentProps) {
  const { expandOnPrint: contextExpandOnPrint, hiddenUntilFound: contextHiddenUntilFound } =
    useContext(AccordionOptionsContext);
  const resolvedExpandOnPrint = expandOnPrint ?? contextExpandOnPrint;
  const isHiddenUntilFound = hiddenUntilFound ?? contextHiddenUntilFound;
  const resolvedKeepMounted =
    keepMounted !== undefined
      ? keepMounted
      : expandOnPrint !== undefined && !isHiddenUntilFound
        ? expandOnPrint
        : undefined;

  return (
    <AccordionPrimitive.Panel
      data-slot="accordion-content"
      data-print-expand={resolvedExpandOnPrint ? "true" : "false"}
      hiddenUntilFound={hiddenUntilFound}
      keepMounted={resolvedKeepMounted}
      className={mergeClassName(
        cn(
          "h-(--accordion-panel-height) overflow-hidden text-sm leading-relaxed text-muted-foreground transition-[height,opacity] duration-200 ease-(--ease-out) data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none motion-reduce:duration-0",
          resolvedExpandOnPrint && "print:block print:h-auto print:overflow-visible print:opacity-100",
        ),
        className,
      )}
      {...props}
    >
      <div data-slot="accordion-content-inner" className={cn("pt-0 pb-4", innerClassName)}>
        {children}
      </div>
    </AccordionPrimitive.Panel>
  );
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
