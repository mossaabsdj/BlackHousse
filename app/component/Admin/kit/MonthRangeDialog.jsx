"use client";

import { useMemo, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { CalendarRange, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import { AdminDialog } from "./FormDialog";

/* Months are "YYYY-MM" strings (sortable as text). */
const pad = (n) => String(n).padStart(2, "0");
const key = (y, m) => `${y}-${pad(m + 1)}`;
const parse = (k) => {
  const [y, m] = k.split("-").map(Number);
  return { y, m: m - 1 };
};

/** The current month, "YYYY-MM". */
export const currentMonthKey = () => {
  const d = new Date();
  return key(d.getFullYear(), d.getMonth());
};

function useMonthFormatter() {
  const { meta } = useI18n();
  const loc = meta?.localeString || "fr-FR";
  return useMemo(() => {
    const short = new Intl.DateTimeFormat(loc, { month: "short" });
    const long = new Intl.DateTimeFormat(loc, { month: "long", year: "numeric" });
    return {
      short: (m) => short.format(new Date(2000, m, 1)),
      long: (k) => {
        const { y, m } = parse(k);
        return long.format(new Date(y, m, 1));
      },
    };
  }, [loc]);
}

/** Human label for a list of months: "mars 2026", "janvier 2026, mars 2026" or "5 mois". */
export function useMonthsLabel(months) {
  const { t } = useI18n();
  const fmt = useMonthFormatter();
  if (!months?.length) return "";
  if (months.length <= 2) return months.map(fmt.long).join(", ");
  return t("Admin.monthRange.count", { count: months.length }, `${months.length} mois`);
}

/**
 * Modal to pick any set of months (not necessarily consecutive, across years).
 * onApply(["2026-01", "2026-03", ...]) — sorted.
 */
export function MonthRangeDialog({ open, onOpenChange, months, onApply }) {
  const { t } = useI18n();
  const fmt = useMonthFormatter();
  const now = new Date();
  const current = currentMonthKey();

  const [selected, setSelected] = useState(() => new Set(months?.length ? months : [current]));
  const [year, setYear] = useState(() => (months?.length ? parse([...months].sort().at(-1)).y : now.getFullYear()));

  const toggle = (k) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  const yearKeys = Array.from({ length: 12 }, (_, m) => key(year, m)).filter((k) => k <= current);
  const allYearSelected = yearKeys.length > 0 && yearKeys.every((k) => selected.has(k));
  const toggleYear = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      yearKeys.forEach((k) => (allYearSelected ? next.delete(k) : next.add(k)));
      return next;
    });

  const sorted = [...selected].sort();
  const label = useMonthsLabel(sorted);

  const apply = () => {
    if (!sorted.length) return;
    onApply?.(sorted);
    onOpenChange?.(false);
  };

  return (
    <AdminDialog
      open={open}
      onOpenChange={onOpenChange}
      icon={CalendarRange}
      title={t("Admin.monthRange.title", {}, "Période personnalisée")}
      description={t("Admin.monthRange.subtitle", {}, "Cochez les mois à afficher (vous pouvez en choisir plusieurs).")}
      size="md"
      autoFocus={false}
      footer={
        <>
          {sorted.length > 0 && (
            <Button type="button" variant="ghost" className="sm:me-auto" onClick={() => setSelected(new Set())}>
              {t("Admin.monthRange.clear", {}, "Tout désélectionner")}
            </Button>
          )}
          <DialogPrimitive.Close asChild>
            <Button type="button" variant="outline">
              {t("common.cancel", {}, "Annuler")}
            </Button>
          </DialogPrimitive.Close>
          <Button type="button" onClick={apply} disabled={!sorted.length}>
            {t("Admin.monthRange.apply", {}, "Appliquer")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Year navigation + select the whole year */}
        <div className="flex items-center gap-2">
          <div className="flex flex-1 items-center justify-between rounded-xl border border-gray-200 bg-gray-50/70 p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-lg"
              onClick={() => setYear((y) => y - 1)}
              aria-label={t("Admin.monthRange.prevYear", {}, "Année précédente")}
            >
              <ChevronLeft className="rtl:-scale-x-100" />
            </Button>
            <span className="text-sm font-bold tabular-nums text-gray-900" aria-live="polite">
              {year}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-lg"
              onClick={() => setYear((y) => y + 1)}
              disabled={year >= now.getFullYear()}
              aria-label={t("Admin.monthRange.nextYear", {}, "Année suivante")}
            >
              <ChevronRight className="rtl:-scale-x-100" />
            </Button>
          </div>
          <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={toggleYear} disabled={!yearKeys.length}>
            {allYearSelected ? t("Admin.monthRange.unselectYear", {}, "Retirer l'année") : t("Admin.monthRange.selectYear", {}, "Toute l'année")}
          </Button>
        </div>

        {/* Month grid: each month toggles on / off */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {Array.from({ length: 12 }, (_, m) => {
            const k = key(year, m);
            const future = k > current;
            const on = selected.has(k);
            return (
              <button
                key={k}
                type="button"
                disabled={future}
                onClick={() => toggle(k)}
                aria-pressed={on}
                className={cn(
                  "relative h-11 rounded-xl border text-sm font-semibold capitalize transition-colors disabled:cursor-not-allowed disabled:opacity-35",
                  on
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-gray-200 bg-white text-gray-700 hover:border-brand-300 hover:bg-brand-50/60",
                  k === current && !on && "ring-1 ring-brand-300"
                )}
              >
                {on && <Check className="absolute end-1.5 top-1.5 size-3" aria-hidden="true" />}
                {fmt.short(m)}
              </button>
            );
          })}
        </div>

        {/* Selection summary (all years) */}
        <div className="rounded-xl bg-gray-50 px-3 py-2 text-sm" role="status">
          {sorted.length === 0 ? (
            <p className="text-center text-gray-500">{t("Admin.monthRange.none", {}, "Aucun mois sélectionné")}</p>
          ) : (
            <>
              <p className="mb-1.5 font-semibold text-gray-700">{label}</p>
              <div className="flex flex-wrap gap-1">
                {sorted.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => toggle(k)}
                    title={t("Admin.monthRange.remove", {}, "Retirer")}
                    className="rounded-md bg-white px-2 py-0.5 text-xs font-medium capitalize text-gray-700 ring-1 ring-gray-200 hover:bg-red-50 hover:text-red-700 hover:ring-red-200"
                  >
                    {fmt.long(k)} ×
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </AdminDialog>
  );
}

/** Toolbar chip showing the applied months; clicking it reopens the dialog. */
export function MonthRangeChip({ months, onClick, className }) {
  const { t } = useI18n();
  const label = useMonthsLabel(months);
  return (
    <button
      type="button"
      onClick={onClick}
      title={t("Admin.monthRange.change", {}, "Modifier la période")}
      className={cn(
        "inline-flex h-9 max-w-full items-center gap-2 rounded-xl border border-brand-300 bg-brand-50 px-3 text-sm font-semibold capitalize text-brand-800 shadow-xs transition hover:bg-brand-100",
        className
      )}
    >
      <CalendarRange className="size-4 flex-none" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
