"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { cn } from "./cn.js";

const SCROLL_CUE_THRESHOLD_PX = 2;

/** `ScrollableTable` 响应式横向滚动容器属性。 */
export interface ScrollableTableProps {
  readonly label: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly viewportClassName?: string;
  /** 是否为滚动视口输出 `data-allow-horizontal-scroll="true"`，供外部溢出巡检识别有意允许横向滚动的区域（默认 `false`）。 */
  readonly allowHorizontalScroll?: boolean;
  readonly bordered?: boolean;
}

/** 可水平滚动与键盘聚焦的响应式数据表格容器，两侧自动渲染纯语义令牌渐隐提示。 */
export function ScrollableTable({
  label,
  children,
  className,
  viewportClassName,
  allowHorizontalScroll = false,
  bordered = true,
}: ScrollableTableProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const measureElement = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const maxLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > SCROLL_CUE_THRESHOLD_PX);
    setCanScrollRight(maxLeft > SCROLL_CUE_THRESHOLD_PX && el.scrollLeft < maxLeft - SCROLL_CUE_THRESHOLD_PX);
  }, []);

  const updateScrollCue = useCallback(() => {
    measureElement(scrollerRef.current);
  }, [measureElement]);

  const handleScrollerRef = useCallback(
    (el: HTMLDivElement | null) => {
      scrollerRef.current = el;
      measureElement(el);
    },
    [measureElement],
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    window.addEventListener("resize", updateScrollCue);
    const el = scrollerRef.current;
    const resizeObserver =
      typeof ResizeObserver === "function" && el ? new ResizeObserver(() => updateScrollCue()) : null;
    const observedChildren = new Set<Element>();

    const syncObservedChildren = () => {
      if (!resizeObserver || !el) return;
      const nextChildren = new Set<Element>();
      for (const child of Array.from(el.children)) {
        nextChildren.add(child);
        // why: table-container 保持 w-full 以免撑破可折行表格，需同时观测其内层 <table> 以感知真实宽表溢出变化。
        if (child.getAttribute("data-slot") === "table-container") {
          for (const inner of Array.from(child.children)) {
            nextChildren.add(inner);
          }
        }
      }
      for (const child of observedChildren) {
        if (!nextChildren.has(child)) {
          resizeObserver.unobserve(child);
          observedChildren.delete(child);
        }
      }
      for (const child of nextChildren) {
        if (!observedChildren.has(child)) {
          resizeObserver.observe(child);
          observedChildren.add(child);
        }
      }
    };

    if (resizeObserver && el) {
      resizeObserver.observe(el);
      syncObservedChildren();
    }

    const mutationObserver =
      typeof MutationObserver === "function" && el
        ? new MutationObserver(() => {
            syncObservedChildren();
            updateScrollCue();
          })
        : null;
    if (mutationObserver && el) {
      mutationObserver.observe(el, { childList: true, subtree: true });
    }

    return () => {
      window.removeEventListener("resize", updateScrollCue);
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [updateScrollCue]);

  return (
    <div data-slot="scrollable-table" className={cn("relative", className)}>
      {canScrollLeft ? (
        <div
          aria-hidden="true"
          data-scroll-cue="left"
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-linear-to-r from-card/90 to-transparent"
        />
      ) : null}
      {canScrollRight ? (
        <div
          aria-hidden="true"
          data-scroll-cue="right"
          className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-linear-to-l from-card/90 to-transparent"
        />
      ) : null}
      <div
        ref={handleScrollerRef}
        data-slot="scrollable-table-viewport"
        role="region"
        aria-label={label}
        data-scrollable-table="true"
        data-allow-horizontal-scroll={allowHorizontalScroll ? "true" : undefined}
        tabIndex={0}
        onScroll={updateScrollCue}
        className={cn(
          "overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_[data-slot=table-container]]:overflow-visible",
          bordered && "border border-border",
          viewportClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
