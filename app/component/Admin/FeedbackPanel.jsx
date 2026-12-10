"use client";

import { useEffect, useState, useCallback } from "react";
import { MessageSquare, MessageSquareQuote, CheckCircle2, XCircle, Clock, Trash2, RefreshCw, Star, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "./adminApi";
import { Badge } from "./Ui";
import { useRealtimeFeedback } from "@/lib/Firebase";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import {
  PageShell,
  PageHeader,
  StatGrid,
  StatCard,
  SearchInput,
  FilterSelect,
  FiltersMenu,
  ResetFiltersButton,
  SegmentedFilter,
  RowActions,
  TablePagination,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  CardsSkeleton,
  IconButton,
  Surface,
  notify,
} from "./kit";

function Burgers({ value, className = "" }) {
  return (
    <span className={`inline-flex gap-0.5 text-base ${className}`} role="img" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((v) => (
        <span key={v} aria-hidden="true" className={v <= Math.round(value) ? "" : "opacity-25 grayscale"}>
          🍔
        </span>
      ))}
    </span>
  );
}

const STATUS_META = {
  PENDING: { tone: "warning", icon: Clock },
  APPROVED: { tone: "success", icon: CheckCircle2 },
  REJECTED: { tone: "danger", icon: XCircle },
};

export default function FeedbackPanel() {
  const { t, formatDate, locale } = useI18n();
  const [statusFilter, setStatusFilter] = useState("ALL"); // ALL | PENDING | APPROVED | REJECTED
  const [ratingFilter, setRatingFilter] = useState("");
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [overallStats, setOverallStats] = useState({ avg: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [actionLoading, setActionLoading] = useState({});
  const [error, setError] = useState("");
  const [toDelete, setToDelete] = useState(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setSearchDebounced(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const sp = new URLSearchParams();
      if (statusFilter !== "ALL") sp.set("status", statusFilter);
      if (ratingFilter) sp.set("rating", ratingFilter);
      if (searchDebounced) sp.set("q", searchDebounced);
      sp.set("page", String(page));
      sp.set("pageSize", String(pageSize));

      const res = await api.get(`/api/admin/feedback?${sp.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setCounts(res.counts || { pending: 0, approved: 0, rejected: 0, total: 0 });
      setOverallStats(res.overallStats || { avg: 0, total: 0 });
      setLoaded(true);
    } catch (err) {
      console.error("[FeedbackPanel] fetch error:", err);
      setError(err?.message || t("common.error", {}, "Impossible de charger les avis."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, ratingFilter, searchDebounced, page, pageSize, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch
    loadData();
  }, [loadData]);

  // Real-time listener for new feedback or moderation updates
  useRealtimeFeedback({
    onNewFeedback: () => loadData(),
    onFeedbackStatusChange: () => loadData(),
  });

  const handleUpdateStatus = async (r, newStatus) => {
    if (actionLoading[r.id]) return;
    setActionLoading((prev) => ({ ...prev, [r.id]: true }));
    try {
      await api.patch(`/api/admin/feedback/${r.id}`, { status: newStatus });
      setItems((prev) => prev.map((item) => (item.id === r.id ? { ...item, status: newStatus } : item)));
      notify.success(
        newStatus === "APPROVED"
          ? t("Admin.feedback.approvedToast", { name: r.name }, `Avis de ${r.name} approuvé : il est visible sur le site.`)
          : t("Admin.feedback.rejectedToast", { name: r.name }, `Avis de ${r.name} rejeté : il est masqué.`)
      );
      loadData();
    } catch (err) {
      notify.fromError(err, t("common.error", {}, "Erreur lors de la mise à jour du statut."));
    } finally {
      setActionLoading((prev) => ({ ...prev, [r.id]: false }));
    }
  };

  const confirmDelete = async () => {
    await api.del(`/api/admin/feedback/${toDelete.id}`);
    notify.success(t("Admin.feedback.deletedToast", {}, "Avis supprimé."));
    setToDelete(null);
    loadData();
  };

  const filterStatus = (s) => {
    setStatusFilter(s);
    setPage(1);
  };
  const statusLabel = (s) =>
    ({
      PENDING: t("Admin.feedback.pending", {}, "En attente"),
      APPROVED: t("Admin.feedback.approved", {}, "Approuvé"),
      REJECTED: t("Admin.feedback.rejected", {}, "Rejeté"),
    }[s] || s);

  const avgText = (overallStats.avg || 0).toLocaleString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-US" : "fr-FR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const statsLoading = !loaded && loading;

  return (
    <PageShell>
      <PageHeader
        icon={MessageSquareQuote}
        title={t("Admin.feedback.title", {}, "Avis & commentaires")}
        description={t("Admin.feedback.subtitle", {}, "Modérez les avis clients avant leur publication sur le site.")}
        actions={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={t("Admin.feedback.searchPlaceholder", {}, "Rechercher client ou mot-clé...")} />
            <SegmentedFilter
              value={statusFilter}
              onChange={filterStatus}
              label={t("Admin.ui.status", {}, "Statut")}
              options={[
                { value: "ALL", label: t("Admin.feedback.all", {}, "Tous"), count: counts.total },
                { value: "PENDING", label: t("Admin.feedback.pending", {}, "En attente"), count: counts.pending },
                { value: "APPROVED", label: t("Admin.feedback.approved", {}, "Approuvés"), count: counts.approved },
                { value: "REJECTED", label: t("Admin.feedback.rejected", {}, "Rejetés"), count: counts.rejected },
              ]}
            />
            <FiltersMenu activeCount={ratingFilter ? 1 : 0} onReset={() => { setRatingFilter(""); setPage(1); }}>
              <FilterSelect
                stacked
                value={ratingFilter}
                onChange={(v) => {
                  setRatingFilter(v);
                  setPage(1);
                }}
                icon={Star}
                label={t("Admin.feedback.rating", {}, "Note")}
                allLabel={t("Admin.feedback.allRatings", {}, "Toutes les notes")}
                options={[5, 4, 3, 2, 1].map((n) => ({
                  value: String(n),
                  label: n === 1 ? t("Admin.feedback.singleBurger", {}, "1 burger") : t("Admin.feedback.nBurgers", { n }, `${n} burgers`),
                }))}
              />
            </FiltersMenu>
            <ResetFiltersButton
              show={Boolean(statusFilter !== "ALL" || ratingFilter || search)}
              onClick={() => {
                setStatusFilter("ALL");
                setRatingFilter("");
                setSearch("");
                setPage(1);
              }}
            />
            <IconButton label={t("Admin.feedback.refresh", {}, "Rafraîchir")} onClick={loadData} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={4}>
        <StatCard
          label={t("Admin.feedback.pendingTitle", {}, "En attente de modération")}
          value={counts.pending}
          hint={counts.pending > 0 ? t("Admin.feedback.actionRequired", {}, "Action requise") : t("Admin.feedback.pendingSub", {}, "avis à traiter")}
          icon={Clock}
          tone="warning"
          loading={statsLoading}
          onClick={() => filterStatus("PENDING")}
          active={statusFilter === "PENDING"}
        />
        <StatCard
          label={t("Admin.feedback.approvedTitle", {}, "Commentaires approuvés")}
          value={counts.approved}
          hint={t("Admin.feedback.displayedOnSite", {}, "Affichés sur le site")}
          icon={CheckCircle2}
          tone="success"
          loading={statsLoading}
          onClick={() => filterStatus("APPROVED")}
          active={statusFilter === "APPROVED"}
        />
        <StatCard
          label={t("Admin.feedback.rejectedTitle", {}, "Commentaires rejetés")}
          value={counts.rejected}
          hint={t("Admin.feedback.hiddenFromPublic", {}, "Non visibles au public")}
          icon={XCircle}
          tone="danger"
          loading={statsLoading}
          onClick={() => filterStatus("REJECTED")}
          active={statusFilter === "REJECTED"}
        />
        <StatCard
          label={t("Admin.feedback.avgRatingTitle", {}, "Note moyenne globale")}
          value={`${avgText} / 5`}
          hint={t("Admin.feedback.ratingsCountShort", { count: overallStats.total }, `${overallStats.total} notes`)}
          icon={Star}
          loading={statsLoading}
          onClick={() => filterStatus("ALL")}
          active={statusFilter === "ALL"}
        />
      </StatGrid>

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : loading && items.length === 0 ? (
        <CardsSkeleton count={6} className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" itemClassName="h-56" />
      ) : items.length === 0 ? (
        <Surface>
          <EmptyState
            icon={MessageSquare}
            title={t("Admin.feedback.noReviewsFound", {}, "Aucun avis trouvé")}
            description={
              statusFilter === "PENDING"
                ? t("Admin.feedback.noReviewsPending", {}, "Aucun commentaire en attente de modération pour le moment.")
                : t("Admin.feedback.noReviewsMatch", {}, "Aucun résultat ne correspond aux filtres appliqués.")
            }
            action={
              (statusFilter !== "ALL" || ratingFilter || searchDebounced) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setStatusFilter("ALL");
                    setRatingFilter("");
                    setSearch("");
                    setPage(1);
                  }}
                >
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              )
            }
          />
        </Surface>
      ) : (
        <div className="space-y-4">
          <div className={cn("grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3", loading && "opacity-60")}>
            {items.map((r) => {
              const isProcessing = Boolean(actionLoading[r.id]);
              const meta = STATUS_META[r.status] || { tone: "neutral", icon: Clock };
              return (
                <Surface
                  as="article"
                  key={r.id}
                  className={cn("flex flex-col p-4", r.status === "PENDING" && "border-amber-300 ring-1 ring-amber-200")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-9 flex-none items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 ring-1 ring-brand-100">
                        {(r.name || "?").trim().charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-gray-900">{r.name}</p>
                        <p className="text-xs text-gray-500">{formatDate(r.createdAt)}</p>
                      </div>
                    </div>
                    <div className="flex flex-none items-center gap-1">
                      <Badge tone={meta.tone} icon={meta.icon}>
                        {statusLabel(r.status)}
                      </Badge>
                      <RowActions
                        title={r.name}
                        items={[
                          {
                            key: "approve",
                            label: t("Admin.feedback.approve", {}, "Approuver"),
                            icon: Check,
                            hidden: r.status === "APPROVED",
                            disabled: isProcessing,
                            onSelect: () => handleUpdateStatus(r, "APPROVED"),
                          },
                          {
                            key: "reject",
                            label: t("Admin.feedback.reject", {}, "Rejeter"),
                            icon: X,
                            hidden: r.status === "REJECTED",
                            disabled: isProcessing,
                            onSelect: () => handleUpdateStatus(r, "REJECTED"),
                          },
                          {
                            key: "delete",
                            label: t("common.delete", {}, "Supprimer"),
                            icon: Trash2,
                            destructive: true,
                            onSelect: () => setToDelete(r),
                          },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3">
                    <Burgers value={r.rating} />
                    <span className="text-xs font-semibold tabular-nums text-gray-700">{r.rating} / 5</span>
                  </div>

                  {r.topics && r.topics.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {r.topics.map((topic, i) => (
                        <Badge key={i}>{topic}</Badge>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 flex-1">
                    {r.comment ? (
                      <p className="rounded-xl bg-gray-50 p-3 text-sm leading-relaxed text-gray-700">« {r.comment} »</p>
                    ) : (
                      <p className="text-xs italic text-gray-400">{t("Admin.feedback.noComment", {}, "Aucun commentaire rédigé (note seule).")}</p>
                    )}
                  </div>

                  {/* Moderation is the main task on a pending review: keep it one click away */}
                  {r.status === "PENDING" && (
                    <div className="mt-4 flex gap-2 border-t border-gray-100 pt-3">
                      <Button type="button" size="sm" className="flex-1" disabled={isProcessing} onClick={() => handleUpdateStatus(r, "APPROVED")}>
                        {isProcessing ? <RefreshCw className="animate-spin" /> : <Check />}
                        {t("Admin.feedback.approve", {}, "Approuver")}
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="flex-1" disabled={isProcessing} onClick={() => handleUpdateStatus(r, "REJECTED")}>
                        <X /> {t("Admin.feedback.reject", {}, "Rejeter")}
                      </Button>
                    </div>
                  )}
                </Surface>
              );
            })}
          </div>

          <Surface>
            <TablePagination
              bordered={false}
              page={page}
              pageSize={pageSize}
              total={total}
              pageSizeOptions={[12, 24, 48, 96]}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
            />
          </Surface>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("Admin.feedback.deleteModalTitle", {}, "Supprimer l'avis")}
        description={t("Admin.feedback.deleteModalDesc", {}, "Êtes-vous sûr de vouloir supprimer définitivement cet avis client ? Cette action est irréversible.")}
        confirmLabel={t("Admin.feedback.deletePermanent", {}, "Supprimer définitivement")}
        onConfirm={confirmDelete}
      />
    </PageShell>
  );
}
