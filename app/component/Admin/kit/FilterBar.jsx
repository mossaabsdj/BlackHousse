"use client";

import { ChevronDown, Filter, RotateCcw, Search, X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";

/**
 * Toolbar controls. Every control is h-9 / rounded-xl so they line up in the
 * page header (search · "Filtres" · date · reset · new · refresh).
 */
const CONTROL = "h-9 rounded-xl border border-gray-200 bg-white text-sm shadow-xs";

/** Free-standing row of controls (used below a header when a page needs a second row). */
export function FilterBar({ children, className }) {
  return <div className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

export function SearchInput({ value, onChange, placeholder, label, className }) {
  const { t } = useI18n();
  return (
    <div className={cn("relative w-full min-w-0 sm:w-64", className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label || placeholder}
        className={cn(
          CONTROL,
          "w-full ps-9 pe-8 text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/20 [&::-webkit-search-cancel-button]:hidden"
        )}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={t("common.clear", {}, "Effacer")}
          className="absolute end-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

const ALL = "__all__";

/**
 * Filter dropdown (shadcn Select). `value=""` means "all" (Radix forbids empty values).
 * options: [{ value, label }] — `stacked` shows the label above (inside <FiltersMenu>).
 */
export function FilterSelect({ value, onChange, options, allLabel, label, icon: Icon, className, stacked = false }) {
  const control = (
    <Select value={value === "" || value == null ? ALL : String(value)} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          CONTROL,
          "gap-2 focus:border-brand-500 focus:ring-3 focus:ring-brand-500/20",
          stacked ? "w-full" : "w-full sm:w-auto sm:min-w-44",
          className
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="size-4 flex-none text-brand-600" aria-hidden="true" />}
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent>
        {allLabel && <SelectItem value={ALL}>{allLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={String(o.value)}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  if (!stacked) return control;
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-gray-600">{label}</p>
      {control}
    </div>
  );
}

/**
 * "Filtres" button with a count badge; its panel holds the secondary filters.
 * activeCount: number of filters differing from their default.
 */
export function FiltersMenu({ activeCount = 0, onReset, children, label, className }) {
  const { t, isRTL } = useI18n();
  const text = label || t("Admin.ui.filters", {}, "Filtres");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            CONTROL,
            "inline-flex items-center gap-2 px-3 font-medium text-gray-700 transition hover:border-brand-300 hover:bg-brand-50/60 data-[state=open]:border-brand-400 data-[state=open]:bg-brand-50",
            activeCount > 0 && "border-brand-300 text-brand-700",
            className
          )}
        >
          <Filter className="size-4" aria-hidden="true" />
          {text}
          {activeCount > 0 && (
            <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[11px] font-bold leading-5 text-primary-foreground tabular-nums">
              {activeCount}
            </span>
          )}
          <ChevronDown className="size-4 text-gray-400" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={isRTL ? "start" : "end"} className="w-72 rounded-2xl p-0" dir={isRTL ? "rtl" : "ltr"}>
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <p className="text-sm font-bold text-gray-900">{text}</p>
          {onReset && activeCount > 0 && (
            <button type="button" onClick={onReset} className="text-xs font-semibold text-brand-700 hover:underline">
              {t("Admin.ui.reset", {}, "Réinitialiser")}
            </button>
          )}
        </div>
        <div className="space-y-3 p-4">{children}</div>
      </PopoverContent>
    </Popover>
  );
}

/** "Réinitialiser" toolbar button, rendered only when some filter is active. */
export function ResetFiltersButton({ show = true, onClick }) {
  const { t } = useI18n();
  if (!show) return null;
  return (
    <Button type="button" variant="ghost" onClick={onClick} className="h-9 rounded-xl px-3 text-gray-600 hover:bg-gray-100 hover:text-gray-900">
      <RotateCcw className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">{t("Admin.ui.reset", {}, "Réinitialiser")}</span>
    </Button>
  );
}

/** Pill tabs (status / period shortcuts). options: [{ value, label, count? }] */
export function SegmentedFilter({ value, onChange, options, label, className }) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex max-w-full flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-xs", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
              active ? "bg-primary text-primary-foreground shadow-sm" : "text-gray-600 hover:bg-brand-50 hover:text-brand-700"
            )}
          >
            {o.label}
            {o.count != null && (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-[10px] font-bold tabular-nums",
                  active ? "bg-white/25 text-primary-foreground" : "bg-gray-100 text-gray-600"
                )}
              >
                {o.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
