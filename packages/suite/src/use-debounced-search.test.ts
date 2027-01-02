import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDebouncedSearch } from "./use-debounced-search.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("hiweb-suite use-debounced-search", () => {
  it("支持默认 250ms 防抖、首尾去空白、最新 onCommit 回调与卸载自动清理定时器", () => {
    vi.useFakeTimers();
    const firstCommit = vi.fn();
    const secondCommit = vi.fn();

    const { result, rerender, unmount } = renderHook(
      ({ committedValue, onCommit }) => useDebouncedSearch({ committedValue, onCommit }),
      {
        initialProps: { committedValue: "", onCommit: firstCommit },
      },
    );

    expect(result.current.value).toBe("");

    act(() => {
      result.current.onChange("  alp");
    });
    expect(result.current.value).toBe("  alp");

    act(() => {
      vi.advanceTimersByTime(150);
      result.current.onChange("  alpha  ");
    });
    expect(result.current.value).toBe("  alpha  ");
    expect(firstCommit).not.toHaveBeenCalled();

    // 切换回调引用后，到点触发最新 onCommit
    rerender({ committedValue: "", onCommit: secondCommit });

    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(secondCommit).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(firstCommit).not.toHaveBeenCalled();
    expect(secondCommit).toHaveBeenCalledTimes(1);
    expect(secondCommit).toHaveBeenCalledWith("alpha");

    // 卸载时清理未触发的定时器
    act(() => {
      result.current.onChange("pending-after-unmount");
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(secondCommit).toHaveBeenCalledTimes(1);
  });

  it("支持自定义 delayMs 并在外部 committedValue 变更时自动取消挂起定时器与同步草稿", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result, rerender } = renderHook(
      ({ committedValue }) => useDebouncedSearch({ committedValue, onCommit, delayMs: 100 }),
      { initialProps: { committedValue: "initial" } },
    );

    expect(result.current.value).toBe("initial");

    act(() => {
      result.current.onChange("stale-draft");
    });
    expect(result.current.value).toBe("stale-draft");

    // 定时器尚未到期时外部重置 committedValue
    rerender({ committedValue: "" });
    expect(result.current.value).toBe("");

    // 旧定时器已被取消，不会晚触发回写 stale-draft
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onCommit).not.toHaveBeenCalled();

    // 自定义 100ms 延迟生效
    act(() => {
      result.current.onChange("fast");
    });
    act(() => {
      vi.advanceTimersByTime(99);
    });
    expect(onCommit).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onCommit).toHaveBeenCalledWith("fast");
  });

  it("防回弹：自身提交后异步回流的 committedValue 不覆盖用户后续输入且不取消新定时器，后续外部重置仍正常同步", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result, rerender } = renderHook(({ committedValue }) => useDebouncedSearch({ committedValue, onCommit }), {
      initialProps: { committedValue: "" },
    });

    // 第一段输入触发提交 "foo"
    act(() => {
      result.current.onChange("  foo  ");
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith("foo");

    // 在外部路由/状态尚未把 committedValue 更新为 "foo" 前，用户继续输入
    act(() => {
      result.current.onChange("foo bar");
    });
    expect(result.current.value).toBe("foo bar");

    // 外部异步回流 "foo"：不回弹覆盖 "foo bar"，且不取消 "foo bar" 的新定时器
    rerender({ committedValue: "foo" });
    expect(result.current.value).toBe("foo bar");

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenLastCalledWith("foo bar");

    // 回流 "foo bar" 后，再由外部重置为空字符串，应正常同步清空
    rerender({ committedValue: "foo bar" });
    expect(result.current.value).toBe("foo bar");

    rerender({ committedValue: "" });
    expect(result.current.value).toBe("");
  });

  it("flushNow 支持读取最新草稿（含同 tick 输入）、支持 overrideValue（含空字符串）且取消挂起定时", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result } = renderHook(({ committedValue }) => useDebouncedSearch({ committedValue, onCommit }), {
      initialProps: { committedValue: "" },
    });

    // 同一个 act 周期内先 onChange 再 flushNow，依赖 valueRef 读取最新输入
    act(() => {
      result.current.onChange("  instant  ");
      result.current.flushNow();
    });
    expect(result.current.value).toBe("  instant  ");
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith("instant");

    // 原先的防抖定时器已取消，不再重复提交
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onCommit).toHaveBeenCalledTimes(1);

    // 显式 overrideValue
    act(() => {
      result.current.flushNow("  override  ");
    });
    expect(result.current.value).toBe("  override  ");
    expect(onCommit).toHaveBeenCalledTimes(2);
    expect(onCommit).toHaveBeenLastCalledWith("override");

    // overrideValue 为空字符串时必须按空字符串覆盖，而非回退旧草稿
    act(() => {
      result.current.flushNow("");
    });
    expect(result.current.value).toBe("");
    expect(onCommit).toHaveBeenCalledTimes(3);
    expect(onCommit).toHaveBeenLastCalledWith("");
  });

  it("reset 取消挂起定时器、更新草稿与防回弹标记且不触发 onCommit", () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();

    const { result, rerender } = renderHook(({ committedValue }) => useDebouncedSearch({ committedValue, onCommit }), {
      initialProps: { committedValue: "old" },
    });

    act(() => {
      result.current.onChange("pending-query");
    });
    expect(result.current.value).toBe("pending-query");

    // 默认 reset() 重置为空字符串且不触发 onCommit
    act(() => {
      result.current.reset();
    });
    expect(result.current.value).toBe("");

    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onCommit).not.toHaveBeenCalled();

    // 若用户紧接着输入新内容，随后外部同步到达 ""，不应回弹清掉用户新输入
    act(() => {
      result.current.onChange("fresh");
    });
    rerender({ committedValue: "" });
    expect(result.current.value).toBe("fresh");

    // 支持带参数的 reset("preset")
    act(() => {
      result.current.reset("  preset  ");
    });
    expect(result.current.value).toBe("  preset  ");
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(onCommit).not.toHaveBeenCalled();

    // 与 lastEmittedRef 不一致的外部值变更仍会同步
    rerender({ committedValue: "external-other" });
    expect(result.current.value).toBe("external-other");
  });

  it("与父级受控状态直连时，同步提交不剥离末尾空格且外部清空可立即复位", () => {
    vi.useFakeTimers();

    const { result } = renderHook(() => {
      const [committed, setCommitted] = useState("");
      const search = useDebouncedSearch({ committedValue: committed, onCommit: setCommitted });
      return { committed, setCommitted, search };
    });

    act(() => {
      result.current.search.onChange("hello ");
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(result.current.committed).toBe("hello");
    expect(result.current.search.value).toBe("hello ");

    act(() => {
      result.current.setCommitted("");
    });
    expect(result.current.search.value).toBe("");
  });

  it("源码首行声明 use client", () => {
    const sourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "use-debounced-search.ts");
    const source = readFileSync(sourcePath, "utf8");
    expect(source.startsWith('"use client";')).toBe(true);
  });
});
