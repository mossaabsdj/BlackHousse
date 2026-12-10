"use client";

import { cn } from "@/lib/utils";

const TONES = {
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  danger: "bg-red-50 text-red-600 ring-red-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  neutral: "bg-gray-100 text-gray-700 ring-gray-200",
};
const DOTS = { brand: "bg-brand-500", danger: "bg-red-400", success: "bg-emerald-500", neutral: "bg-gray-400" };

/** Rounded pill for money values in tables (price, total, expense…). */
export function AmountBadge({ children, tone = "brand", dot = true, icon: Icon, className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold tabular-nums ring-1 ring-inset",
        TONES[tone] || TONES.brand,
        className
      )}
    >
      {Icon ? (
        <Icon className="size-3.5" aria-hidden="true" />
      ) : (
        dot && <span className={cn("size-1.5 rounded-full", DOTS[tone] || DOTS.brand)} aria-hidden="true" />
      )}
      {children}
    </span>
  );
}
