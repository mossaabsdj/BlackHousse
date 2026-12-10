"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { TrendingUp, TrendingDown, Wallet, Truck, Store, ArrowUpRight, ArrowDownRight, Receipt, Percent, ArrowRight, RefreshCw, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "./adminApi";
import { inputClass } from "./Ui";
import { EXPENSE_CATEGORIES } from "@/lib/admin/finance";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import { PageShell, PageHeader, StatGrid, StatCard, SegmentedFilter, Surface, SectionTitle, EmptyState, ErrorState, IconButton } from "./kit";

/** "+12% vs période préc." — `goodWhenUp=false` for expenses (a decrease is good). */
function Trend({ pct, goodWhenUp = true, label }) {
  if (typeof pct !== "number") return null;
  const up = pct >= 0;
  const good = goodWhenUp ? up : !up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn("inline-flex items-center font-semibold tabular-nums", good ? "text-emerald-600" : "text-red-600")}>
        <Icon className="size-3.5 rtl-flip" aria-hidden="true" />
        {up ? "+" : ""}
        {pct}%
      </span>
      <span className="text-gray-400">{label}</span>
    </span>
  );
}

export default function FinancePanel({ onNavigateToExpenses }) {
  const { t, formatPrice } = useI18n();

  const periodOptions = useMemo(
    () => [
      { value: "today", label: t("Admin.finance.periods.today", {}, "Aujourd'hui") },
      { value: "yesterday", label: t("Admin.finance.periods.yesterday", {}, "Hier") },
      { value: "this_week", label: t("Admin.finance.periods.this_week", {}, "Cette semaine") },
      { value: "this_month", label: t("Admin.finance.periods.this_month", {}, "Ce mois-ci") },
      { value: "last_month", label: t("Admin.finance.periods.last_month", {}, "Mois dernier") },
      { value: "custom", label: t("Admin.finance.periods.custom", {}, "Personnalisé") },
    ],
    [t]
  );

  const [period, setPeriod] = useState("today");
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setUTCDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));

  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");

  const loadStats = useCallback(
    async (silent = false) => {
      if (!silent) setStatsLoading(true);
      setStatsError("");
      try {
        let url = `/api/admin/finance/stats?period=${period}`;
        if (period === "custom") url += `&from=${customFrom}&to=${customTo}`;
        setStats(await api.get(url));
      } catch (err) {
        setStatsError(err.message || t("common.error", {}, "Erreur lors du chargement des statistiques financières"));
      } finally {
        setStatsLoading(false);
      }
    },
    [period, customFrom, customTo, t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch
    loadStats();
  }, [loadStats]);

  const timeline = stats?.timeline;
  const chartMax = useMemo(() => {
    if (!timeline || timeline.length === 0) return 1000;
    const maxVal = Math.max(...timeline.map((pt) => Math.max(pt?.revenue || 0, pt?.expenses || 0, Math.abs(pt?.profit || 0))));
    return Math.max(1000, maxVal * 1.15);
  }, [timeline]);

  const s = stats?.summary;
  const c = stats?.comparisons;
  const net = s?.netProfit ?? 0;
  const loadingCards = statsLoading && !stats;
  const vsPrev = t("Admin.finance.vsPrevious", {}, "vs période préc.");
  const breakdown = (stats?.expenseCategories || []).filter((x) => x.total > 0);

  return (
    <PageShell>
      <PageHeader
        icon={TrendingUp}
        title={t("Admin.finance.title", {}, "Finances & bilan")}
        description={t("Admin.finance.subtitle", {}, "Recettes encaissées, dépenses et bénéfice net sur la période choisie.")}
        actions={
          <>
            <SegmentedFilter value={period} onChange={setPeriod} options={periodOptions} label={t("Admin.history.periodsLabel", {}, "Période")} />
            {period === "custom" && (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <input
                  type="date"
                  aria-label={t("Admin.finance.from", {}, "Du")}
                  value={customFrom}
                  max={customTo}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className={`${inputClass} h-9 min-w-0 flex-1 py-1.5 shadow-xs sm:w-40 sm:flex-none`}
                />
                <span className="text-gray-400" aria-hidden="true">→</span>
                <input
                  type="date"
                  aria-label={t("Admin.finance.to", {}, "Au")}
                  value={customTo}
                  min={customFrom}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className={`${inputClass} h-9 min-w-0 flex-1 py-1.5 shadow-xs sm:w-40 sm:flex-none`}
                />
              </div>
            )}
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => loadStats()} disabled={statsLoading}>
              <RefreshCw className={statsLoading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      {statsError && <ErrorState message={statsError} onRetry={() => loadStats()} />}

      <StatGrid cols={4}>
        <StatCard
          label={t("Admin.finance.collectedRevenue", {}, "Recettes")}
          value={formatPrice(s?.collectedRevenue ?? 0)}
          icon={Wallet}
          loading={loadingCards}
          hint={<Trend pct={c?.revenueChangePct} label={vsPrev} />}
          footer={
            <>
              {t("Admin.finance.ordersLabel", {}, "Commandes :")} <strong className="text-gray-900">{s?.completedCount ?? 0}</strong>
            </>
          }
        />
        <StatCard
          label={t("Admin.finance.expenses", {}, "Total des dépenses")}
          value={formatPrice(s?.totalExpenses ?? 0)}
          icon={TrendingDown}
          tone="danger"
          loading={loadingCards}
          hint={<Trend pct={c?.expensesChangePct} goodWhenUp={false} label={vsPrev} />}
          footer={
            <>
              {t("Admin.finance.expensesLabel", {}, "Dépenses :")} <strong className="text-gray-900">{s?.expenseCount ?? 0}</strong>
            </>
          }
        />
        <StatCard
          label={t("Admin.finance.netProfit", {}, "Bénéfice net")}
          value={formatPrice(net)}
          valueClassName={net >= 0 ? "text-emerald-700" : "text-red-600"}
          icon={net >= 0 ? TrendingUp : TrendingDown}
          tone={net >= 0 ? "success" : "danger"}
          loading={loadingCards}
          hint={<Trend pct={c?.netProfitChangePct} label={vsPrev} />}
          footer={
            <>
              {t("Admin.finance.previousPeriod", {}, "Période préc. :")} <strong className="text-gray-900">{formatPrice(c?.previousNetProfit ?? 0)}</strong>
            </>
          }
        />
        <StatCard
          label={t("Admin.finance.netMargin", {}, "Marge nette")}
          value={`${s?.profitMarginPct ?? 0}%`}
          icon={Percent}
          tone="info"
          loading={loadingCards}
          hint={
            (s?.profitMarginPct ?? 0) >= 20
              ? t("Admin.finance.excellentMargin", {}, "Excellente marge")
              : (s?.profitMarginPct ?? 0) >= 0
              ? t("Admin.finance.goodMargin", {}, "Marge correcte")
              : t("Admin.finance.negativeMargin", {}, "Marge négative")
          }
          footer={
            <span className="flex justify-between gap-2">
              <span>
                {t("Admin.finance.completedOrdersCount", {}, "Servies :")} <strong className="text-emerald-700">{s?.completedCount ?? 0}</strong>
              </span>
              <span>
                {t("Admin.finance.cancelledOrdersCount", {}, "Annulées :")} <strong className="text-red-600">{s?.cancelledCount ?? 0}</strong>
              </span>
            </span>
          }
        />
      </StatGrid>

      <div className={cn("grid grid-cols-1 gap-4 lg:grid-cols-3", statsLoading && stats && "opacity-60 transition-opacity")}>
        {/* Timeline chart */}
        <Surface className="space-y-4 p-5 lg:col-span-2">
          <SectionTitle
            title={t("Admin.finance.dailyEvolution", {}, "Évolution quotidienne")}
            description={t("Admin.finance.dailyEvolutionSub", {}, "Comparaison Recettes, Dépenses et Bénéfice par jour")}
            actions={
              <div className="flex items-center gap-3 text-xs text-gray-600">
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-brand-500" aria-hidden="true" />
                  {t("Admin.finance.collectedRevenue", {}, "Recettes")}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-red-400" aria-hidden="true" />
                  {t("Admin.finance.expenses", {}, "Dépenses")}
                </span>
              </div>
            }
          />

          {stats?.timeline && stats.timeline.length > 0 ? (
            <div className="w-full overflow-x-auto pb-1">
              <div className="flex h-64 min-w-[420px] items-end gap-2 border-b border-gray-200 px-2 pb-2" role="img" aria-label={t("Admin.finance.dailyEvolution", {}, "Évolution quotidienne")}>
                {stats.timeline.map((point) => {
                  const revHeight = Math.min(100, Math.max(4, (point.revenue / chartMax) * 100));
                  const expHeight = Math.min(100, Math.max(4, (point.expenses / chartMax) * 100));
                  return (
                    <div key={point.date} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                      <div className="pointer-events-none absolute -top-16 z-20 whitespace-nowrap rounded-lg bg-gray-900 p-2 text-[11px] text-white opacity-0 shadow-lg transition group-hover:opacity-100">
                        <p className="font-semibold text-brand-300">{point.label}</p>
                        <p>{t("Admin.finance.collectedRevenue", {}, "Recettes")} : {formatPrice(point.revenue)}</p>
                        <p>{t("Admin.finance.expenses", {}, "Dépenses")} : {formatPrice(point.expenses)}</p>
                        <p className={point.profit >= 0 ? "text-emerald-400" : "text-red-400"}>
                          {t("Admin.finance.netProfit", {}, "Bénéfice")} : {formatPrice(point.profit)}
                        </p>
                      </div>
                      <div className="flex h-52 w-full items-end justify-center gap-1">
                        {point.revenue > 0 && (
                          <div style={{ height: `${revHeight}%` }} className="w-full max-w-[14px] rounded-t bg-brand-500 transition-all duration-300 group-hover:bg-brand-600" />
                        )}
                        {point.expenses > 0 && (
                          <div style={{ height: `${expHeight}%` }} className="w-full max-w-[14px] rounded-t bg-red-400 transition-all duration-300 group-hover:bg-red-500" />
                        )}
                        {point.revenue === 0 && point.expenses === 0 && <div className="h-1 w-2 rounded-full bg-gray-200" />}
                      </div>
                      <span className="mt-2 max-w-[36px] truncate text-center text-[10px] text-gray-500">{point.label.split(" ")[0]}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <EmptyState compact icon={BarChart3} title={t("Admin.finance.noDataForPeriod", {}, "Aucune donnée sur cette période.")} />
          )}
        </Surface>

        {/* Expense breakdown + channels */}
        <Surface className="space-y-4 p-5">
          <SectionTitle
            title={t("Admin.finance.expensesBreakdownTitle", {}, "Répartition des dépenses")}
            description={t("Admin.finance.byCategorySub", {}, "Par catégorie de charge")}
          />
          <div className="space-y-3">
            {breakdown.length > 0 ? (
              breakdown.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-gray-700">{cat.label}</span>
                    <span className="whitespace-nowrap font-medium tabular-nums text-gray-900">
                      {formatPrice(cat.total)} <span className="text-gray-400">({cat.percentage}%)</span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                    <div
                      style={{ width: `${cat.percentage}%`, backgroundColor: EXPENSE_CATEGORIES.find((x) => x.value === cat.category)?.color || "var(--brand-500)" }}
                      className="h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>
              ))
            ) : (
              <EmptyState compact icon={Receipt} title={t("Admin.expenses.noExpensesDesc", {}, "Aucune dépense enregistrée sur cette période.")} />
            )}
          </div>

          <div className="space-y-2 border-t border-gray-100 pt-4">
            <h4 className="text-xs font-medium uppercase tracking-wide text-gray-500">{t("Admin.finance.salesChannelsTitle", {}, "Canaux de vente")}</h4>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { key: "delivery", icon: Truck, label: t("Admin.orders.delivery", {}, "Livraison") },
                { key: "pickup", icon: Store, label: t("Admin.orders.pickup", {}, "À emporter") },
              ].map((ch) => (
                <div key={ch.key} className="space-y-1 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
                  <div className="flex items-center gap-1.5 font-medium text-gray-600">
                    <ch.icon className="size-3.5 text-brand-600" aria-hidden="true" /> {ch.label}
                  </div>
                  <p className="text-sm font-semibold tabular-nums text-gray-900">{formatPrice(stats?.fulfillment?.[ch.key]?.total || 0)}</p>
                  <span className="text-[11px] text-gray-500">
                    {stats?.fulfillment?.[ch.key]?.count || 0} {t("Admin.finance.ordersCountUnit", {}, "commandes")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Surface>
      </div>

      {stats?.topProducts && stats.topProducts.length > 0 && (
        <Surface className="space-y-4 p-5">
          <SectionTitle title={t("Admin.finance.topProductsTitle", {}, "Top 5 des produits les plus vendus")} />
          <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {stats.topProducts.map((p, idx) => (
              <li key={idx} className="flex flex-col justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50/60 p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex size-6 flex-none items-center justify-center rounded-md bg-brand-50 text-xs font-semibold text-brand-700 ring-1 ring-brand-100">
                    {idx + 1}
                  </span>
                  <p className="truncate text-sm font-medium text-gray-900">{p.name}</p>
                </div>
                <div className="flex items-end justify-between text-xs">
                  <span className="text-gray-500">
                    {p.quantity} {t("Admin.finance.soldUnits", {}, "vendus")}
                  </span>
                  <span className="font-semibold tabular-nums text-gray-900">{formatPrice(p.revenue)}</span>
                </div>
              </li>
            ))}
          </ol>
        </Surface>
      )}

      {onNavigateToExpenses && (
        <Surface className="flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex size-10 flex-none items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
              <Receipt className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-gray-900">{t("Admin.finance.expensesBannerTitle", {}, "Registre et suivi des dépenses")}</h3>
              <p className="max-w-xl text-sm text-gray-500">
                {t("Admin.finance.expensesBannerDesc", {}, "Toutes les dépenses (ingrédients, salaires, loyer, équipements, factures) sont gérées dans l'onglet dédié « Dépenses ».")}
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={onNavigateToExpenses}>
            {t("Admin.finance.goToExpensesBtn", {}, "Accéder aux dépenses")}
            <ArrowRight className="rtl-flip" />
          </Button>
        </Surface>
      )}
    </PageShell>
  );
}
