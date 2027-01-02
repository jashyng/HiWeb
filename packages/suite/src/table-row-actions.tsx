"use client";

import type { VariantProps } from "class-variance-authority";
import { Loader2Icon, MoreHorizontalIcon } from "lucide-react";
import { Fragment, type ReactElement, type ReactNode, useId } from "react";

import { Button, buttonVariants } from "./button.js";
import { cn } from "./cn.js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./dropdown-menu.js";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "./tooltip.js";

/** 行操作所属逻辑分组（溢出菜单中按 `primary -> status -> danger` 顺序渲染并自动插入分隔线）。 */
export type RowActionGroup = "primary" | "status" | "danger";

/** 行内按钮支持的视觉语义变体。 */
export type RowActionButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;

/** 单个表格行操作描述项。 */
export interface RowActionItem {
  readonly key: string;
  readonly label: string;
  readonly group?: RowActionGroup;
  readonly variant?: RowActionButtonVariant;
  readonly icon?: ReactNode;
  readonly href?: string;
  readonly onClick?: () => void;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly loading?: boolean;
  readonly loadingLabel?: string;
}

/** 表格行操作组件文案覆写集合。 */
export interface TableRowActionsLabels {
  readonly moreActions?: string | ((rowLabel: string) => string);
}

/** 注入链接渲染器的属性契约，同时服务行内链接按钮与溢出菜单 `DropdownMenuItem` `render` 槽位。 */
export interface TableRowActionLinkProps {
  readonly href: string;
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * 自定义链接渲染器（默认渲染原生 `<a>`）。
 *
 * 在溢出菜单槽位中，Base UI 会向返回的 `ReactElement` 注入菜单项属性（如 `role`、`tabIndex`、事件回调、`className`）与 `ref`；
 * 若返回自定义组件而非原生 `<a>`，该组件必须透传剩余锚点 props 与 `ref`。
 */
export type TableRowActionLinkRenderer = (props: TableRowActionLinkProps) => ReactElement;

/** `TableRowActions` 组件属性。 */
export interface TableRowActionsProps {
  readonly rowLabel?: string;
  readonly actions: readonly RowActionItem[];
  readonly leading?: ReactNode;
  readonly size?: "xs" | "sm";
  readonly collapseThreshold?: number;
  readonly className?: string;
  readonly labels?: TableRowActionsLabels;
  readonly renderLink?: TableRowActionLinkRenderer;
}

const GROUP_ORDER: readonly RowActionGroup[] = ["primary", "status", "danger"];
const DISABLED_TOOLTIP_DELAY_MS = 150;

function defaultRenderLink({ href, className, children }: TableRowActionLinkProps): ReactElement {
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

function resolveMoreActionsLabel(rowLabel: string, labels?: TableRowActionsLabels): string {
  if (typeof labels?.moreActions === "function") {
    return labels.moreActions(rowLabel);
  }
  if (typeof labels?.moreActions === "string") {
    return labels.moreActions;
  }
  const trimmed = rowLabel.trim();
  return trimmed ? `More actions for ${trimmed}` : "More actions";
}

function resolveActionLabel(action: RowActionItem): string {
  return action.loading && action.loadingLabel ? action.loadingLabel : action.label;
}

function resolveDisabledReason(action: RowActionItem): string | undefined {
  return action.disabled && !action.loading && action.disabledReason ? action.disabledReason : undefined;
}

function resolveInlineVariant(action: RowActionItem): RowActionButtonVariant {
  if (action.variant) return action.variant;
  return action.group === "danger" ? "destructive" : "outline";
}

function groupOverflowActions(actions: readonly RowActionItem[]): readonly {
  readonly group: RowActionGroup;
  readonly items: readonly RowActionItem[];
}[] {
  const grouped: Record<RowActionGroup, RowActionItem[]> = {
    primary: [],
    status: [],
    danger: [],
  };
  for (const action of actions) {
    grouped[action.group ?? "primary"].push(action);
  }
  return GROUP_ORDER.map((group) => ({ group, items: grouped[group] })).filter((bucket) => bucket.items.length > 0);
}

interface ReasonTooltipProps {
  readonly reason: string;
  readonly side: "top" | "left";
  readonly trigger: ReactElement;
  readonly triggerSlot?: string;
}

function ReasonTooltip({ reason, side, trigger, triggerSlot }: ReasonTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={DISABLED_TOOLTIP_DELAY_MS}
        closeOnClick={false}
        data-slot={triggerSlot ?? "tooltip-trigger"}
        render={trigger}
      />
      <TooltipContent role="tooltip" side={side} className="max-w-72 motion-reduce:animate-none!">
        {reason}
      </TooltipContent>
    </Tooltip>
  );
}

interface DisabledActionTooltipProps {
  readonly reason?: string;
  readonly children: ReactNode;
}

function DisabledActionTooltip({ reason, children }: DisabledActionTooltipProps) {
  const reasonId = useId();
  if (!reason) {
    return <>{children}</>;
  }

  return (
    <>
      <ReasonTooltip
        reason={reason}
        side="top"
        trigger={
          <span
            className="inline-flex cursor-not-allowed rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            tabIndex={0}
            aria-describedby={reasonId}
          >
            {children}
          </span>
        }
      />
      <span id={reasonId} className="sr-only">
        {reason}
      </span>
    </>
  );
}

function InlineActionControl({
  action,
  size,
  renderLink,
}: {
  readonly action: RowActionItem;
  readonly size: "xs" | "sm";
  readonly renderLink: TableRowActionLinkRenderer;
}) {
  const displayLabel = resolveActionLabel(action);
  const isDisabled = Boolean(action.disabled || action.loading);
  const disabledReason = resolveDisabledReason(action);
  const variant = resolveInlineVariant(action);

  if (action.href && !isDisabled) {
    return renderLink({
      href: action.href,
      className: cn(buttonVariants({ variant, size })),
      children: (
        <>
          {action.icon}
          <span>{displayLabel}</span>
        </>
      ),
    });
  }

  return (
    <DisabledActionTooltip reason={disabledReason}>
      <Button type="button" variant={variant} size={size} disabled={isDisabled} onClick={action.onClick}>
        {action.icon}
        <span>{displayLabel}</span>
      </Button>
    </DisabledActionTooltip>
  );
}

function OverflowMenuItem({
  action,
  renderLink,
}: {
  readonly action: RowActionItem;
  readonly renderLink: TableRowActionLinkRenderer;
}) {
  const reasonId = useId();
  const displayLabel = resolveActionLabel(action);
  const isDisabled = Boolean(action.disabled || action.loading);
  const disabledReason = resolveDisabledReason(action);
  const itemVariant = action.variant === "destructive" || action.group === "danger" ? "destructive" : "default";
  const itemContent = (
    <>
      {action.icon ? <span className="shrink-0">{action.icon}</span> : null}
      <span className="whitespace-nowrap">{displayLabel}</span>
    </>
  );

  const menuItem = (
    <DropdownMenuItem
      variant={itemVariant}
      disabled={isDisabled}
      aria-describedby={disabledReason ? reasonId : undefined}
      render={action.href && !isDisabled ? renderLink({ href: action.href, children: itemContent }) : undefined}
      onClick={isDisabled ? undefined : action.onClick}
    >
      {itemContent}
    </DropdownMenuItem>
  );

  if (!disabledReason) {
    return menuItem;
  }

  return (
    <>
      <ReasonTooltip reason={disabledReason} side="left" trigger={menuItem} triggerSlot="dropdown-menu-item" />
      <p
        id={reasonId}
        aria-hidden="true"
        className={cn(
          "-mt-0.5 pr-2 pb-1 text-xs leading-snug font-normal whitespace-normal text-muted-foreground",
          action.icon ? "pl-7.5" : "pl-2",
        )}
      >
        {disabledReason}
      </p>
    </>
  );
}

function OverflowActionsMenu({
  moreActionsLabel,
  actions,
  size,
  renderLink,
}: {
  readonly moreActionsLabel: string;
  readonly actions: readonly RowActionItem[];
  readonly size: "xs" | "sm";
  readonly renderLink: TableRowActionLinkRenderer;
}) {
  const buckets = groupOverflowActions(actions);
  const hasLoading = actions.some((action) => Boolean(action.loading));
  const triggerSize = size === "sm" ? "icon-sm" : "icon-xs";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={moreActionsLabel}
        aria-busy={hasLoading ? "true" : undefined}
        className={cn(buttonVariants({ variant: "outline", size: triggerSize }))}
      >
        {hasLoading ? (
          <Loader2Icon aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <MoreHorizontalIcon aria-hidden="true" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="bottom">
        {buckets.map((bucket, idx) => (
          <Fragment key={bucket.group}>
            {idx > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuGroup>
              {bucket.items.map((action) => (
                <OverflowMenuItem key={action.key} action={action} renderLink={renderLink} />
              ))}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 表格行右侧统一操作列：操作数不超过阈值时平铺渲染，超出时外露第 1 项主操作并将其余操作按组收拢至溢出菜单。 */
export function TableRowActions({
  rowLabel = "",
  actions,
  leading,
  size = "xs",
  collapseThreshold = 3,
  className,
  labels,
  renderLink = defaultRenderLink,
}: TableRowActionsProps) {
  if (!leading && actions.length === 0) return null;

  const shouldCollapse = actions.length > Math.max(1, collapseThreshold);
  const primaryAction = shouldCollapse ? actions[0] : undefined;
  const overflowActions = shouldCollapse ? actions.slice(1) : [];
  const moreActionsLabel = resolveMoreActionsLabel(rowLabel, labels);

  return (
    <TooltipProvider delay={DISABLED_TOOLTIP_DELAY_MS}>
      <div className={cn("flex flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap", className)}>
        {leading}
        {shouldCollapse && primaryAction ? (
          <>
            <InlineActionControl action={primaryAction} size={size} renderLink={renderLink} />
            <OverflowActionsMenu
              moreActionsLabel={moreActionsLabel}
              actions={overflowActions}
              size={size}
              renderLink={renderLink}
            />
          </>
        ) : (
          actions.map((action) => (
            <InlineActionControl key={action.key} action={action} size={size} renderLink={renderLink} />
          ))
        )}
      </div>
    </TooltipProvider>
  );
}
