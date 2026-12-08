"use client";

import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefCallback,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { cn } from "./cn.js";

const DEFAULT_MIN_ZOOM = 0.5;
const DEFAULT_MAX_ZOOM = 1.5;
const DEFAULT_MAX_FIT_ZOOM = 1.25;
const DEFAULT_FIT_PADDING = 48;
const DEFAULT_BUTTON_ZOOM_STEP = 0.15;
const DEFAULT_WHEEL_ZOOM_STEP = 0.1;
const DEFAULT_KEYBOARD_PAN_STEP = 48;
const DEFAULT_IGNORE_DRAG_SELECTOR = "button, a, input, select, textarea, [role='button']";
const DEFAULT_ARIA_LABEL = "Zoomable and pannable viewport";

const DOT_GRID_STYLE = {
  backgroundImage:
    "radial-gradient(circle at 1px 1px, color-mix(in oklab, var(--border) 60%, transparent) 1px, transparent 0)",
  backgroundSize: "24px 24px",
  backgroundColor: "var(--background)",
} as const;

const ZOOM_KEY_DIRECTION: Readonly<Record<string, 1 | -1>> = {
  "+": 1,
  "=": 1,
  "-": -1,
  _: -1,
};

const PAN_KEY_DIRECTION: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};

/** 视口缩放与平移状态。 */
export interface ZoomPanTransform {
  readonly zoom: number;
  readonly panX: number;
  readonly panY: number;
}

/** 自动居中与适配计算的焦点目标描述。 */
export interface ZoomPanFocusTarget {
  readonly contentWidth: number;
  readonly contentHeight: number;
  readonly focusX: number;
  readonly focusY: number;
  readonly key?: string | number;
}

/** `useZoomPan` 控制器配置项。 */
export interface UseZoomPanOptions {
  readonly active?: boolean;
  readonly focusTarget?: ZoomPanFocusTarget | null;
  readonly minZoom?: number;
  readonly maxZoom?: number;
  readonly maxFitZoom?: number;
  readonly fitPadding?: number;
  readonly buttonZoomStep?: number;
  readonly wheelZoomStep?: number;
  readonly keyboardPanStep?: number;
  readonly fallbackViewportWidth?: number;
  readonly fallbackViewportHeight?: number;
  readonly ignoreDragSelector?: string;
  readonly ignorePanKeySelector?: string;
}

/** 绑定至 `ZoomPanViewport` 根容器的交互属性集合。 */
export interface ZoomPanViewportBindingProps {
  readonly ref: RefCallback<HTMLDivElement>;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/** `useZoomPan` 返回的受控状态、事件绑定与工具栏动作集合。 */
export interface UseZoomPanResult {
  readonly transform: ZoomPanTransform;
  readonly zoomPercent: number;
  readonly isDragging: boolean;
  readonly viewportRef: RefObject<HTMLDivElement | null>;
  readonly viewportProps: ZoomPanViewportBindingProps;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly stepZoom: (delta: number) => void;
  readonly center: (targetZoom?: number) => void;
  readonly fit: () => void;
  readonly panBy: (dx: number, dy: number) => void;
  readonly handleKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/** `ZoomPanViewport` 组件属性。 */
export interface ZoomPanViewportProps {
  readonly controller?: Pick<UseZoomPanResult, "viewportProps" | "transform" | "isDragging">;
  readonly viewportProps?: ZoomPanViewportBindingProps;
  readonly transform?: ZoomPanTransform;
  readonly isDragging?: boolean;
  readonly ariaLabel?: string;
  readonly contentWidth?: number;
  readonly contentHeight?: number;
  readonly transformTestId?: string;
  readonly dotGrid?: boolean;
  readonly className?: string;
  readonly children?: ReactNode;
}

interface DragOrigin {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly originPanX: number;
  readonly originPanY: number;
}

interface ZoomPanBounds {
  readonly minZoom: number;
  readonly maxZoom: number;
}

interface ViewportSize {
  readonly width: number;
  readonly height: number;
}

const DEFAULT_TRANSFORM: ZoomPanTransform = { zoom: 1, panX: 0, panY: 0 };

function clampZoom(value: number, bounds: ZoomPanBounds): number {
  const low = Math.min(bounds.minZoom, bounds.maxZoom);
  const high = Math.max(bounds.minZoom, bounds.maxZoom);
  const rounded = Math.round(value * 100) / 100;
  return Math.min(high, Math.max(low, rounded));
}

function resolveViewportSize(viewport: HTMLDivElement | null, fallback: ViewportSize): ViewportSize {
  return {
    width: viewport && viewport.clientWidth > 0 ? viewport.clientWidth : fallback.width,
    height: viewport && viewport.clientHeight > 0 ? viewport.clientHeight : fallback.height,
  };
}

function computeCenteredTransform(
  viewport: HTMLDivElement | null,
  focusTarget: ZoomPanFocusTarget,
  targetZoom: number,
  bounds: ZoomPanBounds,
  fallback: ViewportSize,
): ZoomPanTransform {
  const zoom = clampZoom(targetZoom, bounds);
  const { width, height } = resolveViewportSize(viewport, fallback);
  return {
    zoom,
    panX: width / 2 - focusTarget.focusX * zoom,
    panY: height / 2 - focusTarget.focusY * zoom,
  };
}

function computeFitZoom(
  viewport: HTMLDivElement | null,
  focusTarget: ZoomPanFocusTarget,
  bounds: ZoomPanBounds,
  fallback: ViewportSize,
  maxFitZoom: number,
  fitPadding: number,
): number {
  const { width, height } = resolveViewportSize(viewport, fallback);
  if (width <= fitPadding || height <= fitPadding) {
    return clampZoom(bounds.minZoom, bounds);
  }
  if (focusTarget.contentWidth <= 0 || focusTarget.contentHeight <= 0) {
    return clampZoom(1, bounds);
  }
  const scaleX = (width - fitPadding) / focusTarget.contentWidth;
  const scaleY = (height - fitPadding) / focusTarget.contentHeight;
  return clampZoom(Math.min(maxFitZoom, Math.min(scaleX, scaleY)), bounds);
}

function applyWheelZoomTransform(
  prev: ZoomPanTransform,
  viewportEl: HTMLDivElement,
  clientX: number,
  clientY: number,
  deltaY: number,
  wheelZoomStep: number,
  bounds: ZoomPanBounds,
): ZoomPanTransform {
  const rect = viewportEl.getBoundingClientRect();
  const pointerX = clientX - rect.left;
  const pointerY = clientY - rect.top;
  const nextZoom = clampZoom(prev.zoom + (deltaY < 0 ? wheelZoomStep : -wheelZoomStep), bounds);
  if (nextZoom === prev.zoom) return prev;
  const ratio = nextZoom / prev.zoom;
  return {
    zoom: nextZoom,
    panX: pointerX - (pointerX - prev.panX) * ratio,
    panY: pointerY - (pointerY - prev.panY) * ratio,
  };
}

function matchesSelector(target: EventTarget | null, selector: string): boolean {
  if (!selector) return false;
  const element = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  return Boolean(element?.closest(selector));
}

function capturePointerSafe(element: HTMLElement, pointerId: number): void {
  if (typeof element.setPointerCapture !== "function") return;
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // 忽略 jsdom 或非活动指针下 setPointerCapture 抛出的异常
  }
}

function releasePointerSafe(element: HTMLElement, pointerId: number): void {
  if (
    typeof element.hasPointerCapture === "function" &&
    element.hasPointerCapture(pointerId) &&
    typeof element.releasePointerCapture === "function"
  ) {
    try {
      element.releasePointerCapture(pointerId);
    } catch {
      // 忽略释放非活动指针捕获时的异常
    }
  }
}

function resolveKeyboardUpdater(
  event: KeyboardEvent<HTMLElement>,
  viewport: HTMLDivElement | null,
  focusTarget: ZoomPanFocusTarget,
  bounds: ZoomPanBounds,
  fallback: ViewportSize,
  buttonZoomStep: number,
  keyboardPanStep: number,
  ignorePanKeySelector: string | undefined,
): ((prev: ZoomPanTransform) => ZoomPanTransform) | null {
  if (event.defaultPrevented) return null;

  const zoomDirection = ZOOM_KEY_DIRECTION[event.key];
  if (zoomDirection !== undefined) {
    const delta = zoomDirection * buttonZoomStep;
    return (prev) => computeCenteredTransform(viewport, focusTarget, prev.zoom + delta, bounds, fallback);
  }
  if (event.key === "0") {
    return () => computeCenteredTransform(viewport, focusTarget, 1, bounds, fallback);
  }
  if (ignorePanKeySelector && matchesSelector(event.target, ignorePanKeySelector)) {
    return null;
  }
  const panDirection = PAN_KEY_DIRECTION[event.key];
  if (!panDirection) return null;
  const dx = panDirection[0] * keyboardPanStep;
  const dy = panDirection[1] * keyboardPanStep;
  return (prev) => ({ ...prev, panX: prev.panX + dx, panY: prev.panY + dy });
}

/**
 * 通用缩放与平移控制器 Hook，支持滚轮指针锚点缩放、Pointer Events 拖拽平移、键盘控制与 rAF 异步居中。
 */
export function useZoomPan(options: UseZoomPanOptions = {}): UseZoomPanResult {
  const active = options.active ?? true;
  const contentWidth = options.focusTarget?.contentWidth ?? 0;
  const contentHeight = options.focusTarget?.contentHeight ?? 0;
  const focusX = options.focusTarget?.focusX ?? 0;
  const focusY = options.focusTarget?.focusY ?? 0;
  const focusKey = options.focusTarget?.key;
  const minZoom = options.minZoom ?? DEFAULT_MIN_ZOOM;
  const maxZoom = options.maxZoom ?? DEFAULT_MAX_ZOOM;
  const maxFitZoom = options.maxFitZoom ?? DEFAULT_MAX_FIT_ZOOM;
  const fitPadding = options.fitPadding ?? DEFAULT_FIT_PADDING;
  const buttonZoomStep = options.buttonZoomStep ?? DEFAULT_BUTTON_ZOOM_STEP;
  const wheelZoomStep = options.wheelZoomStep ?? DEFAULT_WHEEL_ZOOM_STEP;
  const keyboardPanStep = options.keyboardPanStep ?? DEFAULT_KEYBOARD_PAN_STEP;
  const fallbackViewportWidth = options.fallbackViewportWidth ?? 0;
  const fallbackViewportHeight = options.fallbackViewportHeight ?? 0;
  const ignoreDragSelector = options.ignoreDragSelector ?? DEFAULT_IGNORE_DRAG_SELECTOR;
  const ignorePanKeySelector = options.ignorePanKeySelector;

  const [transform, setTransform] = useState<ZoomPanTransform>(DEFAULT_TRANSFORM);
  const [isDragging, setIsDragging] = useState(false);
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragOrigin | null>(null);
  const hasInitializedActiveRef = useRef(false);

  const handleViewportRef = useCallback((el: HTMLDivElement | null) => {
    viewportRef.current = el;
    setViewportEl(el);
  }, []);

  useEffect(() => {
    if (!active || !viewportEl) return undefined;
    const bounds: ZoomPanBounds = { minZoom, maxZoom };
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0) return;
      setTransform((prev) =>
        applyWheelZoomTransform(prev, viewportEl, event.clientX, event.clientY, event.deltaY, wheelZoomStep, bounds),
      );
    };
    viewportEl.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewportEl.removeEventListener("wheel", handleWheel);
  }, [active, viewportEl, wheelZoomStep, minZoom, maxZoom]);

  useEffect(() => {
    if (!active || !viewportEl) {
      hasInitializedActiveRef.current = false;
      return undefined;
    }
    const target: ZoomPanFocusTarget = { contentWidth, contentHeight, focusX, focusY, key: focusKey };
    const bounds: ZoomPanBounds = { minZoom, maxZoom };
    const fallback: ViewportSize = { width: fallbackViewportWidth, height: fallbackViewportHeight };
    // 严格在 rAF 异步回调中居中，防止 effect 同步触发状态更新并在 StrictMode 预置 ref 标志
    const frameId = window.requestAnimationFrame(() => {
      const isFreshActivation = !hasInitializedActiveRef.current;
      hasInitializedActiveRef.current = true;
      setTransform((prev) =>
        computeCenteredTransform(viewportEl, target, isFreshActivation ? 1 : prev.zoom, bounds, fallback),
      );
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [
    active,
    viewportEl,
    contentWidth,
    contentHeight,
    focusX,
    focusY,
    focusKey,
    minZoom,
    maxZoom,
    fallbackViewportWidth,
    fallbackViewportHeight,
  ]);

  const target: ZoomPanFocusTarget = { contentWidth, contentHeight, focusX, focusY, key: focusKey };
  const bounds: ZoomPanBounds = { minZoom, maxZoom };
  const fallback: ViewportSize = { width: fallbackViewportWidth, height: fallbackViewportHeight };

  const stepZoom = (delta: number) => {
    setTransform((prev) => computeCenteredTransform(viewportRef.current, target, prev.zoom + delta, bounds, fallback));
  };
  const zoomIn = () => stepZoom(buttonZoomStep);
  const zoomOut = () => stepZoom(-buttonZoomStep);
  const center = (targetZoom?: number) => {
    const resolvedZoom = typeof targetZoom === "number" && Number.isFinite(targetZoom) ? targetZoom : 1;
    setTransform(computeCenteredTransform(viewportRef.current, target, resolvedZoom, bounds, fallback));
  };
  const fit = () => {
    const fitZoom = computeFitZoom(viewportRef.current, target, bounds, fallback, maxFitZoom, fitPadding);
    setTransform(computeCenteredTransform(viewportRef.current, target, fitZoom, bounds, fallback));
  };
  const panBy = (dx: number, dy: number) => {
    setTransform((prev) => ({ ...prev, panX: prev.panX + dx, panY: prev.panY + dy }));
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || matchesSelector(event.target, ignoreDragSelector)) return;
    const pointerId = event.pointerId ?? 0;
    dragRef.current = {
      pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originPanX: transform.panX,
      originPanY: transform.panY,
    };
    setIsDragging(true);
    event.currentTarget.focus();
    capturePointerSafe(event.currentTarget, pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const pointerId = event.pointerId ?? 0;
    if (!drag || pointerId !== drag.pointerId) return;
    setTransform((prev) => ({
      ...prev,
      panX: drag.originPanX + (event.clientX - drag.startX),
      panY: drag.originPanY + (event.clientY - drag.startY),
    }));
  };

  const handlePointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const pointerId = event.pointerId ?? 0;
    if (!drag || pointerId !== drag.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    releasePointerSafe(event.currentTarget, pointerId);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const updater = resolveKeyboardUpdater(
      event,
      viewportRef.current,
      target,
      bounds,
      fallback,
      buttonZoomStep,
      keyboardPanStep,
      ignorePanKeySelector,
    );
    if (!updater) return;
    event.preventDefault();
    setTransform(updater);
  };

  return {
    transform,
    zoomPercent: Math.round(transform.zoom * 100),
    isDragging,
    viewportRef,
    viewportProps: {
      ref: handleViewportRef,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerEnd,
      onPointerCancel: handlePointerEnd,
      onKeyDown: handleKeyDown,
    },
    zoomIn,
    zoomOut,
    stepZoom,
    center,
    fit,
    panBy,
    handleKeyDown,
  };
}

/**
 * 可拖拽缩放画布容器，仅使用语义 CSS 变量并内置键盘无障碍焦点环。
 */
export function ZoomPanViewport({
  controller,
  viewportProps,
  transform,
  isDragging,
  ariaLabel = DEFAULT_ARIA_LABEL,
  contentWidth,
  contentHeight,
  transformTestId,
  dotGrid = true,
  className,
  children,
}: ZoomPanViewportProps) {
  const resolvedViewportProps = viewportProps ?? controller?.viewportProps;
  const resolvedTransform = transform ?? controller?.transform ?? DEFAULT_TRANSFORM;
  const resolvedIsDragging = isDragging ?? controller?.isDragging ?? false;

  return (
    <div
      data-slot="zoom-pan-viewport"
      data-dragging={resolvedIsDragging ? "true" : "false"}
      tabIndex={0}
      role="region"
      aria-label={ariaLabel}
      style={dotGrid ? DOT_GRID_STYLE : undefined}
      {...resolvedViewportProps}
      className={cn(
        "relative flex-1 touch-none overflow-hidden bg-background select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
        resolvedIsDragging ? "cursor-grabbing" : "cursor-grab",
        className,
      )}
    >
      <div
        data-slot="zoom-pan-transform"
        data-testid={transformTestId}
        style={{
          ...(contentWidth !== undefined ? { width: contentWidth } : {}),
          ...(contentHeight !== undefined ? { height: contentHeight } : {}),
          transform: `translate(${resolvedTransform.panX}px, ${resolvedTransform.panY}px) scale(${resolvedTransform.zoom})`,
          transformOrigin: "0 0",
        }}
        className="absolute top-0 left-0 origin-top-left will-change-transform"
      >
        {children}
      </div>
    </div>
  );
}
