import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { act, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { type KeyboardEvent as ReactKeyboardEvent, useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type UseZoomPanOptions,
  type UseZoomPanResult,
  useZoomPan,
  type ZoomPanFocusTarget,
  ZoomPanViewport,
} from "./zoom-pan-viewport.js";

const BASE_TARGET: ZoomPanFocusTarget = {
  contentWidth: 800,
  contentHeight: 600,
  focusX: 400,
  focusY: 300,
  key: "root",
};

const SECOND_TARGET: ZoomPanFocusTarget = {
  contentWidth: 1000,
  contentHeight: 700,
  focusX: 600,
  focusY: 200,
  key: "child-1",
};

function mockViewportMetrics(width: number, height: number, left = 0, top = 0) {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect);
}

interface HarnessProps {
  readonly options?: UseZoomPanOptions;
  readonly ariaLabel?: string;
  readonly dotGrid?: boolean;
  readonly onController?: (controller: UseZoomPanResult) => void;
  readonly children?: React.ReactNode;
}

function ZoomPanHarness({ options, ariaLabel, dotGrid, onController, children }: HarnessProps) {
  const controller = useZoomPan(options);

  useEffect(() => {
    onController?.(controller);
  }, [controller, onController]);

  return (
    <div>
      <span data-testid="zoom-percent">{controller.zoomPercent}%</span>
      <span data-testid="transform-json">{JSON.stringify(controller.transform)}</span>
      <button type="button" onClick={controller.zoomIn}>
        Zoom in
      </button>
      <button type="button" onClick={controller.zoomOut}>
        Zoom out
      </button>
      <button type="button" onClick={controller.fit}>
        Fit
      </button>
      <button type="button" onClick={() => controller.center()}>
        Center
      </button>
      <ZoomPanViewport
        controller={controller}
        ariaLabel={ariaLabel}
        contentWidth={options?.focusTarget?.contentWidth}
        contentHeight={options?.focusTarget?.contentHeight}
        transformTestId="zoom-pan-transform"
        dotGrid={dotGrid}
      >
        {children ?? <div data-testid="stage-content">Stage</div>}
      </ZoomPanViewport>
    </div>
  );
}

function readTransform() {
  return JSON.parse(screen.getByTestId("transform-json").textContent ?? "{}") as {
    zoom: number;
    panX: number;
    panY: number;
  };
}

function expectTransformClose(
  actual: { zoom: number; panX: number; panY: number },
  expected: { zoom: number; panX: number; panY: number },
) {
  expect(actual.zoom).toBe(expected.zoom);
  expect(actual.panX).toBeCloseTo(expected.panX, 6);
  expect(actual.panY).toBeCloseTo(expected.panY, 6);
}

describe("hiweb-suite zoom-pan-viewport", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("首次 active: true 以 zoom = 1 居中；激活下切换 focusTarget 保留 zoom 并重居中；相同值内联对象不误重置平移", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600);
    const onController = vi.fn();

    const { rerender } = render(
      <ZoomPanHarness options={{ active: false, focusTarget: BASE_TARGET }} onController={onController} />,
    );

    expect(readTransform()).toEqual({ zoom: 1, panX: 0, panY: 0 });

    rerender(<ZoomPanHarness options={{ active: true, focusTarget: BASE_TARGET }} onController={onController} />);
    act(() => {
      vi.runAllTimers();
    });

    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expectTransformClose(readTransform(), { zoom: 1.15, panX: 40, panY: -45 });

    // 手动平移后，即使传入相同坐标的新内联 focusTarget 对象，也不应重置用户平移位置
    const viewport = screen.getByRole("region", { name: "Zoomable and pannable viewport" });
    fireEvent.keyDown(viewport, { key: "ArrowLeft" });
    expectTransformClose(readTransform(), { zoom: 1.15, panX: 88, panY: -45 });

    rerender(
      <ZoomPanHarness
        options={{
          active: true,
          focusTarget: {
            contentWidth: BASE_TARGET.contentWidth,
            contentHeight: BASE_TARGET.contentHeight,
            focusX: BASE_TARGET.focusX,
            focusY: BASE_TARGET.focusY,
            key: BASE_TARGET.key,
          },
        }}
        onController={onController}
      />,
    );
    act(() => {
      vi.runAllTimers();
    });
    expectTransformClose(readTransform(), { zoom: 1.15, panX: 88, panY: -45 });

    // 切换 focusTarget 保持当前 1.15 缩放并重居中至新焦点
    rerender(<ZoomPanHarness options={{ active: true, focusTarget: SECOND_TARGET }} onController={onController} />);
    act(() => {
      vi.runAllTimers();
    });
    expectTransformClose(readTransform(), {
      zoom: 1.15,
      panX: 500 - 600 * 1.15,
      panY: 300 - 200 * 1.15,
    });

    // 关闭后再次打开，重置缩放为 1 并居中
    rerender(<ZoomPanHarness options={{ active: false, focusTarget: SECOND_TARGET }} onController={onController} />);
    rerender(<ZoomPanHarness options={{ active: true, focusTarget: SECOND_TARGET }} onController={onController} />);
    act(() => {
      vi.runAllTimers();
    });
    expect(readTransform()).toEqual({
      zoom: 1,
      panX: 500 - 600,
      panY: 300 - 200,
    });
  });

  it("卸载或失活时清理待执行的 requestAnimationFrame 回调", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600);
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame");

    const { unmount } = render(<ZoomPanHarness options={{ active: true, focusTarget: BASE_TARGET }} />);
    unmount();

    expect(cancelSpy).toHaveBeenCalled();
  });

  it("注册非被动 wheel 监听执行指针锚点缩放、边界夹紧并忽略 deltaY === 0 横向微移", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600, 100, 50);
    const addListenerSpy = vi.spyOn(HTMLDivElement.prototype, "addEventListener");
    const removeListenerSpy = vi.spyOn(HTMLDivElement.prototype, "removeEventListener");

    const { unmount } = render(<ZoomPanHarness options={{ active: true, focusTarget: BASE_TARGET }} />);
    act(() => {
      vi.runAllTimers();
    });

    expect(addListenerSpy).toHaveBeenCalledWith("wheel", expect.any(Function), { passive: false });

    const viewport = screen.getByRole("region", { name: "Zoomable and pannable viewport" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    // 指针位于 (300, 200) -> 相对视口 (200, 150)
    const zoomInWheel = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      clientX: 300,
      clientY: 200,
      deltaY: -120,
    });
    act(() => {
      viewport.dispatchEvent(zoomInWheel);
    });
    expect(zoomInWheel.defaultPrevented).toBe(true);
    expectTransformClose(readTransform(), {
      zoom: 1.1,
      panX: 200 - (200 - 100) * 1.1,
      panY: 150 - (150 - 0) * 1.1,
    });

    // deltaY === 0（横向触控板滑动）阻止默认行为但不改变缩放与平移
    const beforeSwipe = readTransform();
    const horizontalSwipe = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      clientX: 300,
      clientY: 200,
      deltaX: 24,
      deltaY: 0,
    });
    act(() => {
      viewport.dispatchEvent(horizontalSwipe);
    });
    expect(horizontalSwipe.defaultPrevented).toBe(true);
    expect(readTransform()).toEqual(beforeSwipe);

    // 连续放大夹紧至 maxZoom = 1.5
    for (let i = 0; i < 8; i += 1) {
      act(() => {
        viewport.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 300, clientY: 200, deltaY: -100 }),
        );
      });
    }
    expect(readTransform().zoom).toBe(1.5);

    // 连续缩小夹紧至 minZoom = 0.5
    for (let i = 0; i < 15; i += 1) {
      act(() => {
        viewport.dispatchEvent(
          new WheelEvent("wheel", { bubbles: true, cancelable: true, clientX: 300, clientY: 200, deltaY: 100 }),
        );
      });
    }
    expect(readTransform().zoom).toBe(0.5);

    unmount();
    expect(removeListenerSpy).toHaveBeenCalledWith("wheel", expect.any(Function));
  });

  it("支持 Pointer Events 左键拖拽平移、焦点归位、兼容缺少 setPointerCapture 并跳过 ignoreDragSelector", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600);

    render(
      <ZoomPanHarness options={{ active: true, focusTarget: BASE_TARGET }}>
        <button type="button">Inner action</button>
      </ZoomPanHarness>,
    );
    act(() => {
      vi.runAllTimers();
    });

    const viewport = screen.getByRole("region", { name: "Zoomable and pannable viewport" });
    expect("setPointerCapture" in viewport ? typeof viewport.setPointerCapture : "undefined").toBe("undefined");

    // 点击 ignoreDragSelector 命中元素（button）不触发拖拽
    const innerBtn = screen.getByRole("button", { name: "Inner action" });
    fireEvent.pointerDown(innerBtn, { button: 0, pointerId: 1, clientX: 200, clientY: 200 });
    expect(viewport).toHaveAttribute("data-dragging", "false");
    fireEvent.pointerMove(viewport, { pointerId: 1, clientX: 260, clientY: 240 });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    // 右键不触发拖拽
    fireEvent.pointerDown(viewport, { button: 2, pointerId: 2, clientX: 200, clientY: 200 });
    expect(viewport).toHaveAttribute("data-dragging", "false");

    // 左键拖拽触发焦点归位与平移
    fireEvent.pointerDown(viewport, { button: 0, pointerId: 3, clientX: 200, clientY: 200 });
    expect(viewport).toHaveFocus();
    expect(viewport).toHaveAttribute("data-dragging", "true");

    // 不匹配的 pointerId 忽略
    fireEvent.pointerMove(viewport, { pointerId: 99, clientX: 350, clientY: 350 });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    fireEvent.pointerMove(viewport, { pointerId: 3, clientX: 280, clientY: 250 });
    expect(readTransform()).toEqual({ zoom: 1, panX: 180, panY: 50 });

    fireEvent.pointerUp(viewport, { pointerId: 3 });
    expect(viewport).toHaveAttribute("data-dragging", "false");

    // 若浏览器实现指针捕获方法，正常捕获并在 pointerCancel 释放
    const setCapture = vi.fn();
    const hasCapture = vi.fn(() => true);
    const releaseCapture = vi.fn();
    Object.assign(viewport, {
      setPointerCapture: setCapture,
      hasPointerCapture: hasCapture,
      releasePointerCapture: releaseCapture,
    });

    fireEvent.pointerDown(viewport, { button: 0, pointerId: 4, clientX: 100, clientY: 100 });
    expect(setCapture).toHaveBeenCalledWith(4);
    fireEvent.pointerCancel(viewport, { pointerId: 4 });
    expect(releaseCapture).toHaveBeenCalledWith(4);
    expect(viewport).toHaveAttribute("data-dragging", "false");
  });

  it("handleKeyDown 支持 +/-/0 缩放重置与 Arrow* 平移，并在 defaultPrevented 或 ignorePanKeySelector 时放行", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600);

    const preventArrowOnChild = (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
      }
    };

    render(
      <ZoomPanHarness
        options={{
          active: true,
          focusTarget: BASE_TARGET,
          keyboardPanStep: 64,
          ignorePanKeySelector: "[data-stage-node='true']",
        }}
      >
        <div data-testid="prevent-node" tabIndex={0} onKeyDown={preventArrowOnChild} />
        <div data-testid="stage-node" data-stage-node="true" tabIndex={0} />
      </ZoomPanHarness>,
    );
    act(() => {
      vi.runAllTimers();
    });

    const viewport = screen.getByRole("region", { name: "Zoomable and pannable viewport" });

    // + 与 = 步进放大并居中
    fireEvent.keyDown(viewport, { key: "+" });
    expectTransformClose(readTransform(), { zoom: 1.15, panX: 40, panY: -45 });
    fireEvent.keyDown(viewport, { key: "=" });
    expectTransformClose(readTransform(), { zoom: 1.3, panX: -20, panY: -90 });

    // - 与 _ 步进缩小并居中
    fireEvent.keyDown(viewport, { key: "-" });
    expectTransformClose(readTransform(), { zoom: 1.15, panX: 40, panY: -45 });
    fireEvent.keyDown(viewport, { key: "_" });
    expectTransformClose(readTransform(), { zoom: 1, panX: 100, panY: 0 });

    // Arrow* 按 keyboardPanStep 平移
    fireEvent.keyDown(viewport, { key: "ArrowLeft" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 164, panY: 0 });
    fireEvent.keyDown(viewport, { key: "ArrowRight" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });
    fireEvent.keyDown(viewport, { key: "ArrowUp" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 64 });
    fireEvent.keyDown(viewport, { key: "ArrowDown" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    // 0 重置为 100% 居中
    fireEvent.keyDown(viewport, { key: "+" });
    fireEvent.keyDown(viewport, { key: "ArrowLeft" });
    fireEvent.keyDown(viewport, { key: "0" });
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    // 子元素已调用 event.preventDefault() 时放行不重复平移
    const preventNode = screen.getByTestId("prevent-node");
    const preventedEvent = createEvent.keyDown(preventNode, { key: "ArrowRight" });
    fireEvent(preventNode, preventedEvent);
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    // 命中 ignorePanKeySelector 时 Arrow* 放行不阻止默认事件，但不拦截 + 缩放
    const stageNode = screen.getByTestId("stage-node");
    const ignoredArrow = createEvent.keyDown(stageNode, { key: "ArrowLeft" });
    fireEvent(stageNode, ignoredArrow);
    expect(ignoredArrow.defaultPrevented).toBe(false);
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: 0 });

    const zoomFromStageNode = createEvent.keyDown(stageNode, { key: "+" });
    fireEvent(stageNode, zoomFromStageNode);
    expect(zoomFromStageNode.defaultPrevented).toBe(true);
    expect(readTransform().zoom).toBe(1.15);
  });

  it("支持 fit、center 及 ZoomPanViewport 语义渲染与纯语义 CSS 变量点阵背景", () => {
    vi.useFakeTimers();
    mockViewportMetrics(1000, 600);

    const tallTarget: ZoomPanFocusTarget = {
      contentWidth: 800,
      contentHeight: 800,
      focusX: 400,
      focusY: 400,
    };

    const { rerender } = render(<ZoomPanHarness options={{ active: true, focusTarget: tallTarget }} />);
    act(() => {
      vi.runAllTimers();
    });

    // fit: scaleX = (1000 - 48) / 800 = 1.19, scaleY = (600 - 48) / 800 = 0.69 -> 0.69
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(readTransform()).toEqual({
      zoom: 0.69,
      panX: 500 - 400 * 0.69,
      panY: 300 - 400 * 0.69,
    });
    expect(screen.getByTestId("zoom-percent")).toHaveTextContent("69%");

    // center 恢复 100% 居中
    fireEvent.click(screen.getByRole("button", { name: "Center" }));
    expect(readTransform()).toEqual({ zoom: 1, panX: 100, panY: -100 });

    // 语义属性与样式验证
    const viewport = screen.getByRole("region", { name: "Zoomable and pannable viewport" });
    expect(viewport).toHaveAttribute("tabindex", "0");
    expect(viewport.getAttribute("style")).toContain("var(--border)");
    expect(viewport.getAttribute("style")).toContain("var(--background)");
    expect(viewport.getAttribute("style")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);

    const transformLayer = screen.getByTestId("zoom-pan-transform");
    expect(transformLayer).toHaveStyle({
      width: "800px",
      height: "800px",
      transform: "translate(100px, -100px) scale(1)",
      transformOrigin: "0 0",
    });

    // dotGrid={false} 与自定义 ariaLabel
    rerender(
      <ZoomPanHarness
        options={{ active: true, focusTarget: tallTarget }}
        ariaLabel="Custom viewport canvas"
        dotGrid={false}
      />,
    );
    const customViewport = screen.getByRole("region", { name: "Custom viewport canvas" });
    expect(customViewport.getAttribute("style") ?? "").toBe("");

    // 验证源码符合 "use client"; 首行、无 # 色号与 Hook 预算（useState <= 5, useEffect <= 2）
    const srcPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "zoom-pan-viewport.tsx");
    const src = readFileSync(srcPath, "utf8");
    expect(src.startsWith('"use client";')).toBe(true);
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src.match(/\buseState\s*\(/g)?.length ?? 0).toBeLessThanOrEqual(5);
    expect(src.match(/\buseEffect\s*\(/g)?.length ?? 0).toBeLessThanOrEqual(2);
  });

  it("支持 fallbackViewportWidth/Height、fit 极端尺寸夹紧与直接传入 viewportProps/transform/isDragging", () => {
    vi.useFakeTimers();
    mockViewportMetrics(0, 0);

    const smallContent: ZoomPanFocusTarget = {
      contentWidth: 200,
      contentHeight: 100,
      focusX: 100,
      focusY: 50,
    };

    const { rerender } = render(
      <ZoomPanHarness
        options={{
          active: true,
          focusTarget: smallContent,
          fallbackViewportWidth: 960,
          fallbackViewportHeight: 560,
        }}
      />,
    );
    act(() => {
      vi.runAllTimers();
    });
    expectTransformClose(readTransform(), { zoom: 1, panX: 380, panY: 230 });

    // 极小内容受 maxFitZoom = 1.25 限制
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expectTransformClose(readTransform(), {
      zoom: 1.25,
      panX: 480 - 100 * 1.25,
      panY: 280 - 50 * 1.25,
    });

    // 无回退尺寸且 clientWidth === 0 时 fit 安全夹紧至 minZoom
    rerender(<ZoomPanHarness options={{ active: true, focusTarget: smallContent }} />);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));
    expect(readTransform().zoom).toBe(0.5);

    // 直接传参模式（不经 controller）同样正确渲染
    render(
      <ZoomPanViewport
        ariaLabel="Direct props viewport"
        transform={{ zoom: 1.2, panX: 15, panY: -25 }}
        isDragging={true}
        contentWidth={300}
        contentHeight={200}
        transformTestId="direct-transform"
        className="custom-viewport-class"
      >
        <span>Direct child</span>
      </ZoomPanViewport>,
    );
    const directRegion = screen.getByRole("region", { name: "Direct props viewport" });
    expect(directRegion).toHaveClass("cursor-grabbing", "custom-viewport-class");
    expect(screen.getByTestId("direct-transform")).toHaveStyle({
      width: "300px",
      height: "200px",
      transform: "translate(15px, -25px) scale(1.2)",
    });
  });
});
