"use client";

import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { createContext, type CSSProperties, useContext } from "react";

import { cn } from "./cn.js";

const ProgressRatioContext = createContext<number | null | undefined>(undefined);

function resolveProgressRatio(value: number | null | undefined, min = 0, max = 100): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) {
    return null;
  }
  if (max <= min) {
    return value > max ? 1 : 0;
  }
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

function mergeIndicatorStyle(
  ratio: number | null | undefined,
  userStyle: ProgressPrimitive.Indicator.Props["style"],
): ProgressPrimitive.Indicator.Props["style"] {
  if (typeof ratio !== "number" || !Number.isFinite(ratio)) {
    return userStyle;
  }
  const scaleStyle: CSSProperties = {
    width: "100%",
    transform: `scaleX(${ratio})`,
  };
  if (typeof userStyle === "function") {
    return (state) => ({ ...scaleStyle, ...userStyle(state) });
  }
  return userStyle ? { ...scaleStyle, ...userStyle } : scaleStyle;
}

function Progress({ className, children, value, min = 0, max = 100, ...props }: ProgressPrimitive.Root.Props) {
  const ratio = resolveProgressRatio(value, min, max);
  return (
    <ProgressRatioContext.Provider value={ratio}>
      <ProgressPrimitive.Root
        value={value}
        min={min}
        max={max}
        data-slot="progress"
        className={cn("flex flex-wrap gap-3", className)}
        {...props}
      >
        {children}
        <ProgressTrack>
          <ProgressIndicator />
        </ProgressTrack>
      </ProgressPrimitive.Root>
    </ProgressRatioContext.Provider>
  );
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  return (
    <ProgressPrimitive.Track
      className={cn("relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted", className)}
      data-slot="progress-track"
      {...props}
    />
  );
}

function ProgressIndicator({ className, style, ...props }: ProgressPrimitive.Indicator.Props) {
  const ratio = useContext(ProgressRatioContext);
  const isDeterminate = typeof ratio === "number" && Number.isFinite(ratio);
  return (
    <ProgressPrimitive.Indicator
      data-slot="progress-indicator"
      style={mergeIndicatorStyle(ratio, style)}
      className={cn(
        "h-full origin-left bg-primary transition-transform duration-200 ease-(--ease-out)",
        isDeterminate && "w-full",
        className,
      )}
      {...props}
    />
  );
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label className={cn("text-sm font-medium", className)} data-slot="progress-label" {...props} />
  );
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn("ml-auto text-sm text-muted-foreground tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export { Progress, ProgressIndicator, ProgressLabel, ProgressTrack, ProgressValue };
