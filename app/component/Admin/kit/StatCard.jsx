"use client";

import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

// icon badge · label colour · value colour
const TONES = {
  brand: ["bg-brand-50 text-brand-600", "text-brand-700", "text-gray-900"],
  success: ["bg-emerald-50 text-emerald-600", "text-emerald-700", "text-emerald-700"],
  danger: ["bg-red-50 text-red-600", "text-red-600", "text-red-600"],
  warning: ["bg-amber-50 text-amber-600", "text-amber-700", "text-amber-700"],
  info: ["bg-sky-50 text-sky-600", "text-sky-700", "text-gray-900"],
  neutral: ["bg-gray-100 text-gray-500", "text-gray-500", "text-gray-900"],
};

/**
 * Compact KPI card: tinted icon badge, small uppercase label, bold value, hint.
 * `onClick` + `active` turn it into a filter shortcut (rendered as a button).
 */
export function StatCard({ label, value, hint, icon: Icon, tone = "brand", loading = false, onClick, active = false, footer, valueClassName }) {
  const Comp = onClick ? "button" : "div";
  const [badge, labelColor, valueColor] = TONES[tone] || TONES.brand;
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? active : undefined}
      className={cn(
        "flex h-full w-full flex-col justify-center gap-2 rounded-2xl border bg-white px-4 py-3.5 text-start shadow-sm transition",
        active ? "border-brand-400 ring-2 ring-brand-500/20" : "border-gray-200/80",
        onClick && "cursor-pointer hover:-translate-y-px hover:border-brand-300 hover:shadow-md"
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className={cn("flex size-10 flex-none items-center justify-center rounded-xl", badge)}>
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-[11px] font-semibold uppercase tracking-wider", labelColor)}>{label}</p>
          {loading ? (
            <Skeleton className="mt-1 h-6 w-24 bg-gray-100" />
          ) : (
            <p className={cn("truncate text-xl font-extrabold tracking-tight tabular-nums", valueColor, valueClassName)}>{value}</p>
          )}
          {hint && <div className="truncate text-xs text-gray-500">{hint}</div>}
        </div>
      </div>
      {footer && <div className="border-t border-gray-100 pt-2 text-xs text-gray-500">{footer}</div>}
    </Comp>
  );
}

/** Responsive grid for StatCards (1 → 2 → N columns). */
export function StatGrid({ children, cols = 4, className }) {
  const lg = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5" }[cols] || "lg:grid-cols-4";
  return <div className={cn("grid grid-cols-1 gap-3 sm:grid-cols-2", lg, className)}>{children}</div>;
}
