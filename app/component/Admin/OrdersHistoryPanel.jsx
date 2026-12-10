"use client";

import { useEffect, useState, useMemo } from "react";
import { RefreshCw, Calendar, TrendingUp, PackageCheck, Ban, Truck, Store, Eye, ArrowRightLeft, Phone, History, ListFilter, MapPin, StickyNote } from "lucide-react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import { api, useList } from "./adminApi";
import { Badge, inputClass } from "./Ui";
import { useI18n } from "@/lib/i18n/I18nContext";
import {
  PageShell,
  PageHeader,
  StatGrid,
  StatCard,
  SearchInput,
  FilterSelect,
  FiltersMenu,
  ResetFiltersButton,
  AmountBadge,
  DataTable,
  AdminDialog,
  EmptyState,
  ErrorState,
  IconButton,
  notify,
} from "./kit";

const STATUS_TONE = {
  CANCELLED: "danger",
  CANCELED: "danger",
  DELIVERED: "success",
  COMPLETED: "success",
  PICKED_UP: "success",
  COLLECTED: "success",
  PENDING: "warning",
  CONFIRMED: "brand",
  PREPARING: "warning",
  READY: "info",
  OUT_FOR_DELIVERY: "info",
};

export default function OrdersHistoryPanel() {
  const { t, formatPrice, formatDate } = useI18n();
  const [period, setPeriod] = useState("all");

  const periodPresets = useMemo(
    () => [
      { id: "all", label: t("Admin.history.periods.all", {}, "Toute la période") },
      { id: "today", label: t("Admin.history.periods.today", {}, "Aujourd'hui") },
      { id: "yesterday", label: t("Admin.history.periods.yesterday", {}, "Hier") },
      { id: "this_week", label: t("Admin.history.periods.this_week", {}, "Cette semaine") },
      { id: "this_month", label: t("Admin.history.periods.this_month", {}, "Ce mois-ci") },
      { id: "custom", label: t("Admin.history.periods.custom", {}, "Personnalisé") },
    ],
    [t]
  );
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setUTCDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [savingRef, setSavingRef] = useState(null);
  const [details, setDetails] = useState(null);

  // Debounce text search
  useEffect(() => {
    const id = setTimeout(() => {
      setQDebounced(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [q]);

  // Compute date range based on period
  const dateParams = useMemo(() => {
    const now = new Date();
    if (period === "today") {
      const d = now.toISOString().slice(0, 10);
      return { from: d, to: d };
    }
    if (period === "yesterday") {
      const y = new Date();
      y.setUTCDate(y.getUTCDate() - 1);
      const d = y.toISOString().slice(0, 10);
      return { from: d, to: d };
    }
    if (period === "this_week") {
      const d = new Date();
      const day = d.getUTCDay() || 7;
      d.setUTCDate(d.getUTCDate() - day + 1);
      return { from: d.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
    }
    if (period === "this_month") {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { from: d.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
    }
    if (period === "custom") {
      return { from: customFrom, to: customTo };
    }
    return {};
  }, [period, customFrom, customTo]);

  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize), scope: "history" });
  if (status) params.set("status", status);
  if (qDebounced) params.set("q", qDebounced);
  if (dateParams.from) params.set("from", dateParams.from);
  if (dateParams.to) params.set("to", dateParams.to);

  const { items, extra, loading, error, reload } = useList(`/api/admin/orders?${params}`);

  const summary = extra.summary || null;
  const statuses = extra.statuses ?? [];
  const allStatuses = extra.allStatuses ?? [];
  const statusLabel = (value) => t(`OrderStatus.${value}`, {}, allStatuses.find((s) => s.value === value)?.label ?? value);

  const changeStatus = async (order, next) => {
    if (next === order.status || savingRef) return;
    const label = statusLabel(next);
    setSavingRef(order.reference);
    try {
      await api.patch(`/api/admin/orders/${order.reference}`, { status: next });
      await reload(true);
      notify.success(t("Admin.history.statusChanged", { ref: order.reference, status: label }, `${order.reference} → « ${label} »`));
      setDetails((d) => (d?.reference === order.reference ? { ...d, status: next } : d));
    } catch (err) {
      notify.error(`${order.reference} → « ${label} » : ${err.message}`);
    } finally {
      setSavingRef(null);
    }
  };

  const completionRate = useMemo(() => {
    if (!summary || summary.totalCount === 0) return 0;
    return Math.round((summary.completedCount / summary.totalCount) * 100);
  }, [summary]);

  const hasFilters = Boolean(qDebounced || status || period !== "all");
  const resetFilters = () => {
    setQ("");
    setStatus("");
    setPeriod("all");
    setPage(1);
  };

  const columns = [
    {
      key: "order",
      header: t("Admin.history.order", {}, "Commande"),
      cell: (o) => (
        <div className="flex items-center gap-3">
          <span
            className={`flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-bold tabular-nums ${
              o.status === "CANCELLED" ? "bg-red-50 text-red-700 ring-1 ring-red-100" : "bg-brand-50 text-brand-700 ring-1 ring-brand-100"
            }`}
          >
            {o.dailyNumber != null ? `#${o.dailyNumber}` : "—"}
          </span>
          <div className="min-w-0">
            <p className="whitespace-nowrap font-mono text-xs font-semibold text-gray-900">{o.reference}</p>
            <p className="whitespace-nowrap text-xs text-gray-500">{formatDate(o.createdAt)}</p>
          </div>
        </div>
      ),
    },
    {
      key: "customer",
      header: t("Admin.history.customer", {}, "Client"),
      cell: (o) => (
        <div className="min-w-[140px]">
          <p className="truncate font-medium text-gray-900">{o.customerName}</p>
          <p dir="ltr" className="text-xs text-gray-500 rtl:text-end">{o.customerPhone}</p>
        </div>
      ),
    },
    {
      key: "fulfillment",
      header: t("Admin.history.type", {}, "Type"),
      hideBelow: "md",
      cell: (o) =>
        o.fulfillment === "delivery" ? (
          <Badge tone="info" icon={Truck}>{t("Admin.orders.delivery", {}, "Livraison")}</Badge>
        ) : (
          <Badge icon={Store}>{t("Admin.orders.pickup", {}, "Retrait")}</Badge>
        ),
    },
    {
      key: "items",
      header: t("Admin.history.items", {}, "Articles"),
      hideBelow: "lg",
      cell: (o) => {
        const qty = o.items.reduce((n, it) => n + (it.quantity || 0), 0);
        return (
          <span className="line-clamp-1 max-w-[220px] text-xs text-gray-600" title={o.items.map((it) => `${it.quantity}× ${it.name}`).join(", ")}>
            <span className="font-semibold text-gray-900">{qty}</span> · {o.items.map((it) => it.name).join(", ")}
          </span>
        );
      },
    },
    {
      key: "total",
      header: t("common.total", {}, "Total"),
      align: "end",
      cell: (o) => (
        <AmountBadge tone={o.status === "CANCELLED" ? "neutral" : "brand"} className={o.status === "CANCELLED" ? "line-through opacity-70" : undefined}>
          {formatPrice(o.total)}
        </AmountBadge>
      ),
    },
    {
      key: "status",
      header: t("Admin.ui.status", {}, "Statut"),
      cell: (o) => (
        <Badge tone={STATUS_TONE[o.status] || "neutral"}>
          {savingRef === o.reference && <RefreshCw className="size-3 animate-spin" aria-hidden="true" />}
          {statusLabel(o.status)}
        </Badge>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        icon={History}
        title={t("Admin.history.title", {}, "Historique des commandes")}
        description={t("Admin.history.subtitle", {}, "Archives des commandes traitées (Livrées, Récupérées ou Annulées)")}
        actions={
          <>
            <SearchInput value={q} onChange={setQ} placeholder={t("Admin.history.searchPlaceholder", {}, "Nom du client, téléphone ou référence...")} />
            <FiltersMenu activeCount={status ? 1 : 0} onReset={() => { setStatus(""); setPage(1); }}>
              <FilterSelect
                stacked
                value={status}
                onChange={(v) => {
                  setStatus(v);
                  setPage(1);
                }}
                icon={ListFilter}
                label={t("Admin.ui.status", {}, "Statut")}
                allLabel={t("Admin.history.allStatuses", {}, "Tous les statuts archivés")}
                options={statuses.map((s) => ({ value: s.value, label: statusLabel(s.value) }))}
              />
            </FiltersMenu>
            <FilterSelect
              value={period}
              onChange={(v) => {
                setPeriod(v || "all");
                setPage(1);
              }}
              icon={Calendar}
              label={t("Admin.history.periodsLabel", {}, "Période")}
              options={periodPresets.map((p) => ({ value: p.id, label: p.label }))}
              className="sm:w-48"
            />
            {period === "custom" && (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <input
                  type="date"
                  aria-label={t("Admin.history.from", {}, "Date de début")}
                  value={customFrom}
                  max={customTo}
                  onChange={(e) => {
                    setCustomFrom(e.target.value);
                    setPage(1);
                  }}
                  className={`${inputClass} h-9 min-w-0 flex-1 py-1.5 shadow-xs sm:w-40 sm:flex-none`}
                />
                <span className="text-gray-400" aria-hidden="true">→</span>
                <input
                  type="date"
                  aria-label={t("Admin.history.to", {}, "Date de fin")}
                  value={customTo}
                  min={customFrom}
                  onChange={(e) => {
                    setCustomTo(e.target.value);
                    setPage(1);
                  }}
                  className={`${inputClass} h-9 min-w-0 flex-1 py-1.5 shadow-xs sm:w-40 sm:flex-none`}
                />
              </div>
            )}
            <ResetFiltersButton show={hasFilters || Boolean(q)} onClick={resetFilters} />
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => reload()} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={3}>
        <StatCard
          label={t("Admin.history.completedOrders", {}, "Commandes servies")}
          value={summary?.completedCount ?? 0}
          hint={summary ? formatPrice(summary.completedRevenue) : undefined}
          icon={PackageCheck}
          tone="success"
          loading={!summary && loading}
        />
        <StatCard
          label={t("Admin.history.cancelledOrders", {}, "Commandes annulées")}
          value={summary?.cancelledCount ?? 0}
          icon={Ban}
          tone="danger"
          loading={!summary && loading}
        />
        <StatCard
          label={t("Admin.history.completionRate", {}, "Taux de réalisation")}
          value={`${completionRate}%`}
          hint={summary ? t("Admin.history.ofTotal", { count: summary.totalCount }, `sur ${summary.totalCount} commandes`) : undefined}
          icon={TrendingUp}
          tone="info"
          loading={!summary && loading}
        />
      </StatGrid>

      {error && <ErrorState message={error} onRetry={() => reload()} />}

      <DataTable
        columns={columns}
        rows={items}
        loading={loading}
        skeletonRows={8}
        minWidth={620}
        onRowClick={(o) => setDetails(o)}
        pagination={{
          page,
          pageSize: extra.pageSize ?? pageSize,
          total: extra.total ?? 0,
          onPageChange: setPage,
          onPageSizeChange: (n) => {
            setPageSize(n);
            setPage(1);
          },
        }}
        empty={
          <EmptyState
            icon={History}
            title={t("Admin.history.noOrdersFound", {}, "Aucune commande trouvée")}
            description={t("Admin.history.noOrdersHint", {}, "Aucune commande archivée ne correspond aux filtres sélectionnés.")}
            action={
              hasFilters && (
                <Button type="button" variant="outline" onClick={resetFilters}>
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              )
            }
          />
        }
        rowActions={(o) => [
          { key: "view", label: t("Admin.ui.viewDetails", {}, "Voir les détails"), icon: Eye, onSelect: () => setDetails(o) },
          {
            key: "status",
            label: t("Admin.history.changeStatus", {}, "Changer le statut"),
            icon: ArrowRightLeft,
            disabled: Boolean(savingRef),
            value: o.status,
            options: allStatuses.map((s) => ({ value: s.value, label: statusLabel(s.value) })),
            onValueChange: (v) => changeStatus(o, v),
          },
          {
            key: "call",
            label: t("Admin.history.callCustomer", {}, "Appeler le client"),
            icon: Phone,
            hidden: !o.customerPhone,
            onSelect: () => {
              window.location.href = `tel:${o.customerPhone}`;
            },
          },
        ]}
      />

      {details && (
        <AdminDialog
          open
          onOpenChange={(open) => !open && setDetails(null)}
          icon={History}
          title={`${details.dailyNumber != null ? `#${details.dailyNumber} · ` : ""}${details.reference}`}
          description={formatDate(details.createdAt)}
          size="md"
          autoFocus={false}
          footer={
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="outline">
                {t("common.close", {}, "Fermer")}
              </Button>
            </DialogPrimitive.Close>
          }
        >
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={STATUS_TONE[details.status] || "neutral"}>{statusLabel(details.status)}</Badge>
              {details.fulfillment === "delivery" ? (
                <Badge tone="info" icon={Truck}>{t("Admin.orders.delivery", {}, "Livraison")}</Badge>
              ) : (
                <Badge icon={Store}>{t("Admin.orders.pickup", {}, "Retrait")}</Badge>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-gray-200 p-3 sm:grid-cols-2">
              <div>
                <p className="text-xs text-gray-500">{t("Admin.history.customer", {}, "Client")}</p>
                <p className="font-medium text-gray-900">{details.customerName}</p>
                <a href={`tel:${details.customerPhone}`} dir="ltr" className="text-sm font-medium text-brand-700 hover:underline">
                  {details.customerPhone}
                </a>
              </div>
              {details.fulfillment === "delivery" && (
                <div>
                  <p className="flex items-center gap-1 text-xs text-gray-500">
                    <MapPin className="size-3" aria-hidden="true" /> {t("Admin.history.address", {}, "Adresse")}
                  </p>
                  <p className="font-medium text-gray-900">{details.municipalityName}</p>
                  {details.address && <p className="text-xs text-gray-600">{details.address}</p>}
                </div>
              )}
            </div>

            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
              {details.items.map((it, i) => (
                <li key={i} className="flex justify-between gap-3 px-3 py-2">
                  <span className="text-gray-900">
                    <span className="font-semibold tabular-nums">{it.quantity}×</span> {it.name}
                    {it.options.length > 0 && <span className="block text-xs text-gray-500">{it.options.join(", ")}</span>}
                  </span>
                  <span className="whitespace-nowrap tabular-nums text-gray-700">{formatPrice(it.total)}</span>
                </li>
              ))}
            </ul>

            {details.notes && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <StickyNote className="mt-0.5 size-3.5 flex-none" aria-hidden="true" />
                {details.notes}
              </p>
            )}

            <dl className="space-y-1 border-t border-gray-100 pt-3">
              {details.deliveryFee > 0 && (
                <div className="flex justify-between text-gray-600">
                  <dt>{t("Admin.history.deliveryFeeLabel", {}, "Frais de livraison")}</dt>
                  <dd className="tabular-nums">{formatPrice(details.deliveryFee)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-gray-900">
                <dt>{t("common.total", {}, "Total")}</dt>
                <dd className={`tabular-nums ${details.status === "CANCELLED" ? "text-gray-400 line-through" : ""}`}>{formatPrice(details.total)}</dd>
              </div>
            </dl>
          </div>
        </AdminDialog>
      )}
    </PageShell>
  );
}
