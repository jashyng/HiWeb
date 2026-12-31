import { describe, expect, expectTypeOf, it } from "vitest";

import { cn, mergeSlotClassName, type SlotClassName } from "./cn.js";

describe("hiweb-suite cn & mergeSlotClassName", () => {
  it("cn 合并条件类名并对冲突 Tailwind 类名去重", () => {
    expect(cn("px-2 py-1 text-sm", undefined, false, "px-4 font-medium")).toBe("py-1 text-sm px-4 font-medium");
  });

  it("mergeSlotClassName 处理缺省、静态字符串与 ClassValue 基础类名", () => {
    const omitted = mergeSlotClassName("flex px-2 py-1");
    expectTypeOf(omitted).toEqualTypeOf<string>();
    expect(omitted).toBe("flex px-2 py-1");

    expect(mergeSlotClassName("flex px-2 py-1", undefined)).toBe("flex px-2 py-1");

    const merged = mergeSlotClassName(["flex", "px-2 py-3.5", { hidden: false }], "py-6 custom-slot");
    expectTypeOf(merged).toEqualTypeOf<string>();
    expect(merged).toBe("flex px-2 py-6 custom-slot");
  });

  it("mergeSlotClassName 保留函数式 className 状态回调并按状态执行 Tailwind 冲突合并", () => {
    interface DemoState {
      readonly open: boolean;
      readonly disabled: boolean;
    }

    const resolver = mergeSlotClassName("flex py-3.5 text-sm", (state: DemoState) =>
      state.open ? "py-6 text-primary" : state.disabled ? undefined : "text-muted-foreground",
    );
    expectTypeOf(resolver).toEqualTypeOf<(state: DemoState) => string>();
    expect(typeof resolver).toBe("function");

    expect(resolver({ open: true, disabled: false })).toBe("flex text-sm py-6 text-primary");
    expect(resolver({ open: false, disabled: false })).toBe("flex py-3.5 text-sm text-muted-foreground");
    expect(resolver({ open: false, disabled: true })).toBe("flex py-3.5 text-sm");
  });

  it("mergeSlotClassName 兼容 Base UI SlotClassName<State> 联合类型", () => {
    interface PanelState {
      readonly open: boolean;
    }

    const wrap = (className: SlotClassName<PanelState>) => mergeSlotClassName("overflow-hidden py-2", className);

    const fromString = wrap("py-4 extra");
    expect(fromString).toBe("overflow-hidden py-4 extra");

    const fromUndefined = wrap(undefined);
    expect(fromUndefined).toBe("overflow-hidden py-2");

    const fromFn = wrap((state) => (state.open ? "py-5 is-open" : undefined));
    expectTypeOf(fromFn).toEqualTypeOf<string | ((state: PanelState) => string)>();
    expect(typeof fromFn).toBe("function");
    if (typeof fromFn === "function") {
      expect(fromFn({ open: true })).toBe("overflow-hidden py-5 is-open");
      expect(fromFn({ open: false })).toBe("overflow-hidden py-2");
    }
  });
});
