import { cva } from "class-variance-authority";
import { InfoIcon, LightbulbIcon, OctagonAlertIcon, TriangleAlertIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "./cn.js";

/** `Callout` 语义提示框支持的四类语义基调。 */
export type CalloutTone = "info" | "tip" | "warning" | "danger";

interface CalloutToneMeta {
  readonly accentClass: string;
  readonly Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}

const calloutVariants = cva(
  "flex items-start gap-3 rounded-xl border border-l-4 px-4 py-3 text-sm leading-relaxed text-foreground print:break-inside-avoid",
  {
    variants: {
      tone: {
        info: "border-status-info-fg/25 border-l-status-info-fg bg-status-info-bg",
        tip: "border-status-success-fg/25 border-l-status-success-fg bg-status-success-bg",
        warning: "border-status-warning-fg/25 border-l-status-warning-fg bg-status-warning-bg",
        danger: "border-status-danger-fg/25 border-l-status-danger-fg bg-status-danger-bg",
      },
    },
    defaultVariants: {
      tone: "info",
    },
  },
);

const TONE_META: Readonly<Record<CalloutTone, CalloutToneMeta>> = {
  info: {
    accentClass: "text-status-info-fg",
    Icon: InfoIcon,
  },
  tip: {
    accentClass: "text-status-success-fg",
    Icon: LightbulbIcon,
  },
  warning: {
    accentClass: "text-status-warning-fg",
    Icon: TriangleAlertIcon,
  },
  danger: {
    accentClass: "text-status-danger-fg",
    Icon: OctagonAlertIcon,
  },
};

/** `Callout` 语义提示框组件属性。 */
export interface CalloutProps extends Omit<React.ComponentProps<"div">, "title"> {
  readonly tone?: CalloutTone;
  readonly title?: React.ReactNode;
  /** 自定义图标槽位；传入 `null` 或 `false` 隐藏图标，缺省按 `tone` 渲染默认语义图标。 */
  readonly icon?: React.ReactNode;
}

/**
 * 业务无关的多语义提示框原语，基于语义状态令牌自适应浅/深双主题，支持可选标题与自定义图标槽位。
 *
 * 四类静态提示基调默认统一使用 `role="note"`，动态告警场景由调用方显式传入 `role="alert"`。
 */
function Callout({ className, tone = "info", title, icon, role = "note", children, ...props }: CalloutProps) {
  const { accentClass, Icon: DefaultIcon } = TONE_META[tone];
  const showIcon = icon !== null && icon !== false;
  const hasTitle = title !== undefined && title !== null && title !== false && title !== "";
  const hasChildren = children !== undefined && children !== null && children !== false;

  return (
    <div
      data-slot="callout"
      data-tone={tone}
      role={role}
      className={cn(calloutVariants({ tone }), className)}
      {...props}
    >
      {showIcon ? (
        <span
          data-slot="callout-icon"
          aria-hidden={icon === undefined ? true : undefined}
          className={cn("mt-0.5 inline-flex shrink-0 items-center [&>svg]:size-4", accentClass)}
        >
          {icon === undefined ? <DefaultIcon aria-hidden="true" /> : icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1 space-y-1">
        {hasTitle ? (
          <div data-slot="callout-title" className={cn("leading-snug font-semibold", accentClass)}>
            {title}
          </div>
        ) : null}
        {hasChildren ? (
          <div
            data-slot="callout-content"
            className="text-foreground [&_a]:underline [&_a]:underline-offset-3 [&_p+p]:mt-1.5"
          >
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export { Callout, calloutVariants };
