"use client";

import { Fragment } from "react";
import { MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";

/**
 * Row / card actions. Items whose key is in `inline` (edit, delete by default)
 * are small icon buttons with a tooltip; the others go in the "More actions" (⋯) menu.
 *
 * items: [{
 *   key, label, icon, onSelect, disabled?, hidden?,
 *   destructive?            → shown last, in red, after a separator
 *   options?, value?, onValueChange?   → renders a sub-menu with a radio list
 * }]
 */
const INLINE_DEFAULT = ["edit", "delete"];

export function RowActions({ items, label, title, className, align = "end", inline = INLINE_DEFAULT }) {
  const { t, isRTL } = useI18n();
  const all = items.filter((i) => i && !i.hidden);
  const quick = all.filter((i) => inline.includes(i.key) && !i.options && i.icon);
  const visible = all.filter((i) => !quick.includes(i));
  const regular = visible.filter((i) => !i.destructive);
  const destructive = visible.filter((i) => i.destructive);
  const triggerLabel = label || t("Admin.ui.moreActions", {}, "Plus d'actions");

  if (all.length === 0) return null;

  const renderItem = (item) => {
    const Icon = item.icon;
    if (item.options) {
      return (
        <DropdownMenuSub key={item.key}>
          <DropdownMenuSubTrigger disabled={item.disabled} className="gap-2">
            {Icon && <Icon className="size-4 text-gray-500" aria-hidden="true" />}
            {item.label}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-44">
            <DropdownMenuRadioGroup value={item.value} onValueChange={item.onValueChange}>
              {item.options.map((opt) => (
                <DropdownMenuRadioItem key={opt.value} value={opt.value} disabled={opt.disabled}>
                  {opt.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
    }
    return (
      <DropdownMenuItem
        key={item.key}
        disabled={item.disabled}
        variant={item.destructive ? "destructive" : "default"}
        onSelect={() => item.onSelect?.()}
        className="cursor-pointer"
      >
        {Icon && <Icon aria-hidden="true" />}
        {item.label}
      </DropdownMenuItem>
    );
  };

  const menu = visible.length > 0 && (
    // modal={false}: lets a Dialog opened from an item take focus cleanly.
    <DropdownMenu modal={false} dir={isRTL ? "rtl" : "ltr"}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn("size-8 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 data-[state=open]:bg-gray-100")}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-48" onClick={(e) => e.stopPropagation()}>
        {title && (
          <>
            <DropdownMenuLabel className="max-w-56 truncate text-xs font-medium text-gray-500">{title}</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        )}
        {regular.map(renderItem)}
        {destructive.length > 0 && (
          <Fragment>
            {regular.length > 0 && <DropdownMenuSeparator />}
            {destructive.map(renderItem)}
          </Fragment>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className={cn("inline-flex items-center justify-end gap-1", className)} onClick={(e) => e.stopPropagation()}>
      {quick.map((item) => {
        const Icon = item.icon;
        return (
          <Tooltip key={item.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                disabled={item.disabled}
                aria-label={item.label}
                onClick={() => item.onSelect?.()}
                className={cn(
                  "inline-flex size-8 items-center justify-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-40",
                  item.destructive
                    ? "bg-red-50 text-red-600 hover:bg-red-600 hover:text-white"
                    : "bg-brand-50 text-brand-700 hover:bg-primary hover:text-primary-foreground"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{item.label}</TooltipContent>
          </Tooltip>
        );
      })}
      {menu}
    </div>
  );
}
