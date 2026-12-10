"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

/**
 * Unified pagination bar: "x–y of z", page size, previous / next.
 * Works for server pagination (pass total) and client pagination (useClientPagination).
 */
export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  className,
  bordered = true,
}) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil((total || 0) / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  if (!total) return null;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 px-4 py-3 text-sm text-gray-600 sm:flex-row sm:items-center sm:justify-between",
        bordered && "border-t border-gray-100",
        className
      )}
    >
      <p className="tabular-nums" aria-live="polite">
        {t("Admin.ui.showingRange", { from, to, total }, `${from}–${to} sur ${total}`)}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {onPageSizeChange && (
          <label className="flex items-center gap-2 text-xs text-gray-500">
            <span className="whitespace-nowrap">{t("Admin.ui.rowsPerPage", {}, "Lignes par page")}</span>
            <Select value={String(pageSize)} onValueChange={(v) => onPageSizeChange(Number(v))}>
              <SelectTrigger className="h-8 w-[72px] rounded-lg bg-white text-sm" aria-label={t("Admin.ui.rowsPerPage", {}, "Lignes par page")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        )}
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-xs tabular-nums text-gray-500">
            {t("Admin.ui.pageOf", { page, pages }, `Page ${page} / ${pages}`)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 rounded-lg"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            aria-label={t("common.prev", {}, "Précédent")}
            title={t("common.prev", {}, "Précédent")}
          >
            <ChevronLeft className="rtl-flip" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 rounded-lg"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
            aria-label={t("common.next", {}, "Suivant")}
            title={t("common.next", {}, "Suivant")}
          >
            <ChevronRight className="rtl-flip" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * In-memory pagination for lists already fully loaded.
 * Goes back to page 1 when the filtered list changes size.
 */
export function useClientPagination(rows, initialPageSize = 20) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clamp page when the list shrinks
    if (page > pages) setPage(pages);
  }, [page, pages]);

  const pageRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [rows, page, pageSize]);

  return {
    pageRows,
    pagination: {
      page: Math.min(page, pages),
      pageSize,
      total,
      onPageChange: setPage,
      onPageSizeChange: (n) => {
        setPageSize(n);
        setPage(1);
      },
    },
    resetPage: () => setPage(1),
  };
}
