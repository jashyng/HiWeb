import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ScrollableTable } from "./scrollable-table.js";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table.js";

function setScrollMetrics(el: HTMLElement, metrics: { scrollWidth: number; clientWidth: number; scrollLeft: number }) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: metrics.scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: metrics.clientWidth });
  Object.defineProperty(el, "scrollLeft", { configurable: true, writable: true, value: metrics.scrollLeft });
}

describe("hiweb-suite scrollable-table", () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalMutationObserver = globalThis.MutationObserver;

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    globalThis.MutationObserver = originalMutationObserver;
  });
  it("渲染键盘可达的水平滚动 region，支持包裹 Table、allowHorizontalScroll、bordered 与自定义类名", () => {
    const { container, rerender } = render(
      <ScrollableTable label="Orders table" className="outer-custom" viewportClassName="viewport-custom">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>ORD-01</TableCell>
              <TableCell>Active</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </ScrollableTable>,
    );

    const wrapper = container.querySelector('[data-slot="scrollable-table"]');
    expect(wrapper?.className).toContain("outer-custom");

    const region = screen.getByRole("region", { name: "Orders table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toHaveAttribute("data-scrollable-table", "true");
    expect(region).not.toHaveAttribute("data-allow-horizontal-scroll");
    expect(region.className).toContain("border");
    expect(region.className).toContain("border-border");
    expect(region.className).toContain("viewport-custom");
    expect(region.className).toContain("[&_[data-slot=table-container]]:overflow-visible");
    expect(region.className).not.toContain("[&_[data-slot=table-container]]:w-max");

    const innerContainer = container.querySelector('[data-slot="table-container"]');
    expect(innerContainer).not.toBeNull();
    expect(region.contains(innerContainer)).toBe(true);

    rerender(
      <ScrollableTable label="Orders table" allowHorizontalScroll bordered={false}>
        <table>
          <tbody>
            <tr>
              <td>Plain cell</td>
            </tr>
          </tbody>
        </table>
      </ScrollableTable>,
    );

    const borderlessRegion = screen.getByRole("region", { name: "Orders table" });
    expect(borderlessRegion).toHaveAttribute("data-allow-horizontal-scroll", "true");
    expect(borderlessRegion.className).not.toContain("border-border");
    expect(screen.getByText("Plain cell")).toBeInTheDocument();
  });

  it("由 ResizeObserver 与 onScroll（2px 阈值）驱动左右渐隐提示并在卸载时断开监听", () => {
    let observerCallback: ResizeObserverCallback | null = null;
    const observed: Element[] = [];
    const disconnect = vi.fn();

    class MockResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback;
      }
      observe(target: Element) {
        observed.push(target);
      }
      unobserve() {}
      disconnect() {
        disconnect();
      }
    }

    globalThis.ResizeObserver = MockResizeObserver;

    const { container, unmount } = render(
      <ScrollableTable label="Metrics table">
        <Table data-testid="inner-table">
          <TableBody>
            <TableRow>
              <TableCell>Wide column</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </ScrollableTable>,
    );

    const region = screen.getByRole("region", { name: "Metrics table" });
    const innerContainer = container.querySelector('[data-slot="table-container"]');
    const innerTable = screen.getByTestId("inner-table");
    expect(innerContainer).not.toBeNull();
    expect(observed).toEqual([region, innerContainer, innerTable]);

    // 无溢出（差值 <= 2px）不显示任何渐隐提示
    setScrollMetrics(region, { scrollWidth: 402, clientWidth: 400, scrollLeft: 0 });
    act(() => {
      observerCallback?.([], {} as ResizeObserver);
    });
    expect(container.querySelector('[data-scroll-cue="left"]')).toBeNull();
    expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();

    // 存在溢出且位于起点（scrollLeft <= 2）：仅显示右侧渐隐
    setScrollMetrics(region, { scrollWidth: 800, clientWidth: 400, scrollLeft: 2 });
    act(() => {
      observerCallback?.([], {} as ResizeObserver);
    });
    expect(container.querySelector('[data-scroll-cue="left"]')).toBeNull();
    const rightCue = container.querySelector('[data-scroll-cue="right"]');
    expect(rightCue).not.toBeNull();
    expect(rightCue).toHaveAttribute("aria-hidden", "true");
    expect(rightCue?.className).toContain("from-card/90");

    // 滚动到中间区域：同时显示左右渐隐
    setScrollMetrics(region, { scrollWidth: 800, clientWidth: 400, scrollLeft: 120 });
    fireEvent.scroll(region);
    expect(container.querySelector('[data-scroll-cue="left"]')).not.toBeNull();
    expect(container.querySelector('[data-scroll-cue="right"]')).not.toBeNull();

    // 滚动到右端 2px 阈值内（maxLeft = 400, scrollLeft = 398）：仅显示左侧渐隐
    setScrollMetrics(region, { scrollWidth: 800, clientWidth: 400, scrollLeft: 398 });
    fireEvent.scroll(region);
    expect(container.querySelector('[data-scroll-cue="left"]')).not.toBeNull();
    expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();

    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("初始为空或窄子节点后动态挂载/替换/卸载宽表格时，MutationObserver 自动同步 ResizeObserver 并更新渐隐提示", async () => {
    let observerCallback: ResizeObserverCallback | null = null;
    const observed = new Set<Element>();
    const unobserved: Element[] = [];
    const disconnect = vi.fn();

    class MockResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        observerCallback = callback;
      }
      observe(target: Element) {
        observed.add(target);
      }
      unobserve(target: Element) {
        observed.delete(target);
        unobserved.push(target);
      }
      disconnect() {
        disconnect();
      }
    }

    globalThis.ResizeObserver = MockResizeObserver;

    const { container, rerender, unmount } = render(<ScrollableTable label="Dynamic table">{null}</ScrollableTable>);

    const region = screen.getByRole("region", { name: "Dynamic table" });
    setScrollMetrics(region, { scrollWidth: 400, clientWidth: 400, scrollLeft: 0 });
    expect(Array.from(observed)).toEqual([region]);
    expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();

    // 1. 从空节点动态挂载窄占位节点
    rerender(
      <ScrollableTable label="Dynamic table">
        <div data-testid="narrow-placeholder">Loading...</div>
      </ScrollableTable>,
    );
    const placeholder = screen.getByTestId("narrow-placeholder");
    await waitFor(() => {
      expect(observed.has(placeholder)).toBe(true);
    });
    expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();

    // 2. 替换为宽表格节点并产生横向溢出：自动取消观测旧子节点、观测新宽表格并出现右侧渐隐提示
    setScrollMetrics(region, { scrollWidth: 960, clientWidth: 400, scrollLeft: 0 });
    rerender(
      <ScrollableTable label="Dynamic table">
        <table data-testid="wide-table">
          <tbody>
            <tr>
              <td>Wide column</td>
            </tr>
          </tbody>
        </table>
      </ScrollableTable>,
    );
    const wideTable = screen.getByTestId("wide-table");
    await waitFor(() => {
      expect(observed.has(wideTable)).toBe(true);
      expect(observed.has(placeholder)).toBe(false);
      expect(container.querySelector('[data-scroll-cue="right"]')).not.toBeNull();
    });
    expect(unobserved).toContain(placeholder);

    // 新挂载的宽表格后续尺寸缩回时，ResizeObserver 回调仍正常刷新渐隐提示
    setScrollMetrics(region, { scrollWidth: 400, clientWidth: 400, scrollLeft: 0 });
    act(() => {
      observerCallback?.([], {} as ResizeObserver);
    });
    expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();

    // 3. 再次溢出后卸载宽表格回到空状态：渐隐提示自动消失且解除对宽表格的观测
    setScrollMetrics(region, { scrollWidth: 960, clientWidth: 400, scrollLeft: 0 });
    act(() => {
      observerCallback?.([], {} as ResizeObserver);
    });
    expect(container.querySelector('[data-scroll-cue="right"]')).not.toBeNull();

    setScrollMetrics(region, { scrollWidth: 400, clientWidth: 400, scrollLeft: 0 });
    rerender(<ScrollableTable label="Dynamic table">{null}</ScrollableTable>);
    await waitFor(() => {
      expect(observed.has(wideTable)).toBe(false);
      expect(container.querySelector('[data-scroll-cue="right"]')).toBeNull();
    });
    expect(unobserved).toContain(wideTable);

    unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("在缺少 ResizeObserver 与 MutationObserver 的环境下优雅降级并继续响应 window.resize 与 scroll", () => {
    // 模拟不支持 ResizeObserver / MutationObserver 的运行环境
    globalThis.ResizeObserver = undefined as unknown as typeof ResizeObserver;
    globalThis.MutationObserver = undefined as unknown as typeof MutationObserver;

    const { container } = render(
      <ScrollableTable label="Fallback table">
        <table>
          <tbody>
            <tr>
              <td>Cell</td>
            </tr>
          </tbody>
        </table>
      </ScrollableTable>,
    );

    const region = screen.getByRole("region", { name: "Fallback table" });
    setScrollMetrics(region, { scrollWidth: 700, clientWidth: 300, scrollLeft: 0 });
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(container.querySelector('[data-scroll-cue="left"]')).toBeNull();
    expect(container.querySelector('[data-scroll-cue="right"]')).not.toBeNull();

    setScrollMetrics(region, { scrollWidth: 700, clientWidth: 300, scrollLeft: 50 });
    fireEvent.scroll(region);
    expect(container.querySelector('[data-scroll-cue="left"]')).not.toBeNull();
    expect(container.querySelector('[data-scroll-cue="right"]')).not.toBeNull();
  });

  it("源码首行声明 use client 且仅使用语义令牌无硬编码色号", () => {
    const sourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "scrollable-table.tsx");
    const source = readFileSync(sourcePath, "utf8");
    expect(source.startsWith('"use client";')).toBe(true);
    expect(source).toContain("from-card/90");
    expect(source).not.toContain("transition-all");
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
