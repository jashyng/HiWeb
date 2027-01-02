"use client";

import { Menu as MenuPrimitive } from "@base-ui/react/menu";

import { mergeSlotClassName } from "./cn.js";

/** `DropdownMenu` 根容器属性。 */
export type DropdownMenuProps = MenuPrimitive.Root.Props;

/** `DropdownMenuTrigger` 触发器属性。 */
export type DropdownMenuTriggerProps = MenuPrimitive.Trigger.Props;

/** `DropdownMenuGroup` 菜单分组属性。 */
export type DropdownMenuGroupProps = MenuPrimitive.Group.Props;

/** `DropdownMenuLabel` 分组标题属性。 */
export type DropdownMenuLabelProps = MenuPrimitive.GroupLabel.Props;

/** `DropdownMenuContent` 弹出菜单面板属性。 */
export type DropdownMenuContentProps = MenuPrimitive.Popup.Props &
  Pick<MenuPrimitive.Positioner.Props, "align" | "alignOffset" | "side" | "sideOffset">;

/** `DropdownMenuItem` 视觉语义变体。 */
export type DropdownMenuItemVariant = "default" | "destructive";

/** `DropdownMenuItem` 菜单项属性。 */
export interface DropdownMenuItemProps extends MenuPrimitive.Item.Props {
  readonly variant?: DropdownMenuItemVariant;
}

/** `DropdownMenuSeparator` 分隔线属性。 */
export type DropdownMenuSeparatorProps = MenuPrimitive.Separator.Props;

const DropdownMenu = MenuPrimitive.Root;

function DropdownMenuTrigger({ ...props }: DropdownMenuTriggerProps) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuGroup({ ...props }: DropdownMenuGroupProps) {
  return <MenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuLabel({ className, ...props }: DropdownMenuLabelProps) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="dropdown-menu-label"
      className={mergeSlotClassName("px-2 py-1 text-xs font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}

function DropdownMenuContent({
  className,
  align = "end",
  alignOffset = 0,
  side = "bottom",
  sideOffset = 4,
  ...props
}: DropdownMenuContentProps) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-50"
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          className={mergeSlotClassName(
            "relative isolate z-50 max-h-(--available-height) max-w-64 min-w-40 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10 transition-[opacity,transform] duration-100 ease-(--ease-out) outline-none data-closed:fade-out-0 data-closed:zoom-out-95 data-open:fade-in-0 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 motion-safe:data-closed:animate-out motion-safe:data-open:animate-in motion-reduce:animate-none! motion-reduce:transition-none",
            className,
          )}
          {...props}
        />
      </MenuPrimitive.Positioner>
    </MenuPrimitive.Portal>
  );
}

const ITEM_VARIANT_CLASSES: Readonly<Record<DropdownMenuItemVariant, string>> = {
  default: "data-highlighted:bg-accent data-highlighted:text-accent-foreground",
  destructive:
    "text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive dark:data-highlighted:bg-destructive/20",
};

function DropdownMenuItem({ className, variant = "default", ...props }: DropdownMenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={mergeSlotClassName(
        [
          "group/dropdown-menu-item relative flex w-full cursor-default items-start gap-2 rounded-md px-2 py-1.5 text-xs font-medium transition-[color,background-color,opacity] duration-150 ease-(--ease-out) outline-hidden select-none data-disabled:cursor-not-allowed data-disabled:opacity-50 motion-reduce:transition-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
          ITEM_VARIANT_CLASSES[variant],
        ],
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({ className, ...props }: DropdownMenuSeparatorProps) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={mergeSlotClassName("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
