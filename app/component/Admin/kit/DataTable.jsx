"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import { RowActions } from "./RowActions";
import { TablePagination, useClientPagination } from "./TablePagination";
import { EmptyState } from "./States";

const ALIGN = { start: "text-start", end: "text-end", center: "text-center" };
const HIDE_BELOW = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell", xl: "hidden xl:table-cell" };

/**
 * Shared admin table.
 *
 * columns: [{
 *   key, header, cell?(row) (default row[key]),
 *   align?: "start" | "end" | "center"   (numbers, prices, dates → "end")
 *   hideBelow?: "sm" | "md" | "lg" | "xl"  (low-priority columns on small screens)
 *   sortable?, sortValue?(row)             (client-side sort)
 *   className?, headerClassName?, width?
 * }]
 * rowActions?(row) → items for <RowActions> (rendered as the last "⋯" column)
 * pagination?      → server pagination: props for <TablePagination>
 * paginate?        → client pagination of `rows` (initial page size), applied after sorting
 *
 * Look: sticky header in solid brand-600 with white uppercase labels, zebra
 * rows tinted brand-50 on hover, edit/delete as small icon buttons.
 * On md+ the card fills the viewport height and the rows scroll inside it under
 * the sticky header (`fill={false}` to let the page scroll instead).
 * Menus and tooltips are portalled, never clipped.
 */
export function DataTable({
  columns,
  rows,
  getRowId = (r) => r.id,
  loading = false,
  skeletonRows = 6,
  empty,
  rowActions,
  rowActionsLabel,
  onRowClick,
  rowClassName,
  pagination,
  paginate,
  toolbar,
  className,
  minWidth = 640,
  fill = true,
}) {
  const { t } = useI18n();
  const [sort, setSort] = useState(null); // { key, dir: 1 | -1 }

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const val = col.sortValue || ((r) => r[col.key]);
    return [...rows].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * sort.dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: "base" }) * sort.dir;
    });
  }, [rows, sort, columns]);

  const client = useClientPagination(sorted, paginate || 20);
  const visibleRows = paginate ? client.pageRows : sorted;
  const pager = paginate ? client.pagination : pagination;

  const toggleSort = (key) =>
    setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null));

  const colCount = columns.length + (rowActions ? 1 : 0);
  const showSkeleton = loading && rows.length === 0;

  return (
    <div className={cn("flex flex-col overflow-hidden rounded-2xl border border-gray-200/80 bg-white shadow-sm", className)}>
      {toolbar && <div className="border-b border-gray-100 p-3">{toolbar}</div>}
      <div className={cn("overflow-auto", fill && "md:max-h-[max(22rem,calc(100dvh-19rem))]")}>
        <table className="w-full border-collapse text-sm" style={{ minWidth }} aria-busy={loading}>
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    style={c.width ? { width: c.width } : undefined}
                    aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                    className={cn(
                      "sticky top-0 z-10 h-12 whitespace-nowrap bg-brand-600 px-4 text-xs font-bold uppercase tracking-wider text-white",
                      ALIGN[c.align || "start"],
                      c.hideBelow && HIDE_BELOW[c.hideBelow],
                      c.headerClassName
                    )}
                  >
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className={cn("inline-flex items-center gap-1 rounded uppercase text-white/85 hover:text-white", active && "text-white")}
                      >
                        {c.header}
                        {active ? (
                          sort.dir === 1 ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />
                        ) : (
                          <ChevronsUpDown className="size-3.5 opacity-60" />
                        )}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
              {rowActions && (
                <th scope="col" className="sticky top-0 z-10 h-12 whitespace-nowrap bg-brand-600 px-4 text-end text-xs font-bold uppercase tracking-wider text-white">
                  {rowActionsLabel || t("common.actions", {}, "Actions")}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {showSkeleton &&
              Array.from({ length: skeletonRows }).map((_, i) => (
                <tr key={`sk-${i}`} className="border-b border-gray-100 even:bg-gray-50/70">
                  {columns.map((c) => (
                    <td key={c.key} className={cn("h-14 px-4", c.hideBelow && HIDE_BELOW[c.hideBelow])}>
                      <Skeleton className={cn("h-4 bg-gray-100", c.align === "end" ? "ms-auto w-16" : "w-3/4")} />
                    </td>
                  ))}
                  {rowActions && (
                    <td className="px-4">
                      <Skeleton className="ms-auto h-8 w-[4.5rem] rounded-lg bg-gray-100" />
                    </td>
                  )}
                </tr>
              ))}

            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={colCount} className="p-0">
                  {empty || <EmptyState compact title={t("Admin.ui.noResults", {}, "Aucun résultat")} />}
                </td>
              </tr>
            )}

            {visibleRows.map((row) => {
              const actions = rowActions ? rowActions(row) : null;
              return (
                <tr
                  key={getRowId(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    "border-b border-gray-100 transition-colors last:border-0 even:bg-gray-50/70 hover:bg-brand-50/80 even:hover:bg-brand-50/80",
                    onRowClick && "cursor-pointer",
                    loading && "opacity-60",
                    rowClassName?.(row)
                  )}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        "h-14 px-4 py-2.5 align-middle text-gray-800",
                        ALIGN[c.align || "start"],
                        c.align === "end" && "tabular-nums",
                        c.hideBelow && HIDE_BELOW[c.hideBelow],
                        c.className
                      )}
                    >
                      {c.cell ? c.cell(row) : row[c.key]}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="w-px whitespace-nowrap px-4 text-end" onClick={(e) => e.stopPropagation()}>
                      {actions && actions.length > 0 && <RowActions items={actions} />}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pager && <TablePagination {...pager} />}
    </div>
  );
}
