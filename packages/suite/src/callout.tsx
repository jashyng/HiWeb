import { cva, type VariantProps } from "class-variance-authority";
import { InfoIcon, LightbulbIcon, OctagonAlertIcon, TriangleAlertIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "./cn.js";

/** `Callout` 语义提示框支持的四类语义基调。 */
export type CalloutTone = "info" | "tip" | "warning" | "danger";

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

const TONE_ACCENT_CLASS: Readonly<Record<CalloutTone, string>> = {
  info: "text-status-info-fg",
  tip: "text-status-success-fg",
  warning: "text-status-warning-fg",
  danger: "text-status-danger-fg",
};

const TONE_ICON_MAP: Readonly<Record<CalloutTone, React.ComponentType<React.SVGProps<SVGSVGElement>>>> = {
  info: InfoIcon,
  tip: LightbulbIcon,
  warning: TriangleAlertIcon,
  danger: OctagonAlertIcon,
};

/** `Callout` 语义提示框组件属性。 */
export interface CalloutProps extends Omit<React.ComponentProps<"div">, "title">, VariantProps<typeof calloutVariants> {
  readonly tone?: CalloutTone;
  readonly title?: React.ReactNode;
  /** 自定义图标槽位；传入 `null` 或 `false` 隐藏图标，缺省按 `tone` 渲染默认语义图标。 */
  readonly icon?: React.ReactNode;
}

/**
 * 业务无关的多语义提示框原语，基于语义状态令牌自适应浅/深双主题，支持可选标题与自定义图标槽位。
 */
function Callout({ className, tone = "info", title, icon, role, children, ...props }: CalloutProps) {
  const resolvedRole = role ?? (tone === "danger" ? "alert" : "note");
  const accentClass = TONE_ACCENT_CLASS[tone];
  const DefaultIcon = TONE_ICON_MAP[tone];
  const showIcon = icon !== null && icon !== false;
  const hasTitle = title !== undefined && title !== null && title !== false && title !== "";
  const hasChildren = children !== undefined && children !== null && children !== false;

  return (
    <div
      data-slot="callout"
      data-tone={tone}
      role={resolvedRole}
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
