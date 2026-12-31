import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 支持静态字符串或按状态动态求值的槽位 `className` 契约（兼容 Base UI 等无头原语）。 */
export type SlotClassName<State = unknown> = string | ((state: State) => string | undefined) | undefined;

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * 合并基础类名与静态字符串或 Base UI 函数式 `className`，保留状态回调动态求值与 Tailwind 类名冲突去重。
 */
export function mergeSlotClassName(baseClassName: ClassValue, className?: string): string;
export function mergeSlotClassName<State>(
  baseClassName: ClassValue,
  className: (state: State) => string | undefined,
): (state: State) => string;
export function mergeSlotClassName<State>(
  baseClassName: ClassValue,
  className: SlotClassName<State>,
): string | ((state: State) => string);
export function mergeSlotClassName<State>(
  baseClassName: ClassValue,
  className?: SlotClassName<State>,
): string | ((state: State) => string) {
  if (typeof className === "function") {
    return (state) => cn(baseClassName, className(state));
  }
  return cn(baseClassName, className);
}
