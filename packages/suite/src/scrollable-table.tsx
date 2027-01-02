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
    if (resizeObserver && el) {
      resizeObserver.observe(el);
      if (el.firstElementChild) {
        resizeObserver.observe(el.firstElementChild);
      }
    }
    return () => {
      window.removeEventListener("resize", updateScrollCue);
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
          "overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_[data-slot=table-container]]:w-max [&_[data-slot=table-container]]:min-w-full [&_[data-slot=table-container]]:overflow-visible",
          bordered && "border border-border",
          viewportClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
