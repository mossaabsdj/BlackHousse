"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, RefreshCw, Pencil, Trash2, Receipt, Calculator, TrendingDown, Calendar, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "./adminApi";
import { inputClass, Field } from "./Ui";
import { EXPENSE_CATEGORIES } from "@/lib/admin/finance";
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
  FormDialog,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  notify,
} from "./kit";

// Expense dates are calendar days stored at UTC midnight: format them in UTC.
const DATE_ONLY = { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" };
const todayIso = () => new Date().toISOString().slice(0, 10);

export default function ExpensesPanel() {
  const { t, formatPrice, formatDate } = useI18n();

  const periodPresets = useMemo(
    () => [
      { id: "this_month", label: t("Admin.expenses.periods.this_month", {}, "Ce mois-ci") },
      { id: "today", label: t("Admin.expenses.periods.today", {}, "Aujourd'hui") },
      { id: "yesterday", label: t("Admin.expenses.periods.yesterday", {}, "Hier") },
      { id: "this_week", label: t("Admin.expenses.periods.this_week", {}, "Cette semaine") },
      { id: "last_month", label: t("Admin.expenses.periods.last_month", {}, "Mois dernier") },
      { id: "all", label: t("Admin.expenses.periods.all", {}, "Tout l'historique") },
      { id: "custom", label: t("Admin.expenses.periods.custom", {}, "Personnalisé") },
    ],
    [t]
  );

  const getCategoryLabel = useCallback(
    (catValue, fallback) => {
      const map = {
        INGREDIENTS: "ingredients",
        SALAIRES: "salaries",
        LOYER_CHARGES: "rent",
        EQUIPEMENT: "maintenance",
        LIVRAISON: "delivery",
        MARKETING: "marketing",
        AUTRE: "other",
      };
      const key = map[catValue] || catValue?.toLowerCase();
      return t(`Admin.expenses.categories.${key}`, {}, fallback || catValue);
    },
    [t]
  );

  const [period, setPeriod] = useState("this_month");
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setUTCDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(todayIso);

  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [expenses, setExpenses] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Form
  const [modalState, setModalState] = useState(null); // 'create' | { ...expense } | null
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState({ message: "", fields: {} });
  const [values, setValues] = useState({ amount: "", description: "", category: "INGREDIENTS", date: todayIso() });
  const setValue = (k, v) => setValues((s) => ({ ...s, [k]: v }));

  const [deletingExpense, setDeletingExpense] = useState(null);

  // Debounce search input
  useEffect(() => {
    const id = setTimeout(() => {
      setSearchDebounced(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [search]);

  // Compute date params based on period
  const dateParams = useMemo(() => {
    const now = new Date();
    if (period === "today") {
      const tStr = now.toISOString().slice(0, 10);
      return { from: tStr, to: tStr };
    }
    if (period === "yesterday") {
      const y = new Date();
      y.setUTCDate(y.getUTCDate() - 1);
      const tStr = y.toISOString().slice(0, 10);
      return { from: tStr, to: tStr };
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
    if (period === "last_month") {
      const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
      return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
    }
    if (period === "custom") {
      return { from: customFrom, to: customTo };
    }
    return {};
  }, [period, customFrom, customTo]);

  const loadExpenses = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
        if (searchDebounced) params.set("q", searchDebounced);
        if (category) params.set("category", category);
        if (dateParams.from) params.set("from", dateParams.from);
        if (dateParams.to) params.set("to", dateParams.to);

        const data = await api.get(`/api/admin/expenses?${params.toString()}`);
        setExpenses(data.items || []);
        setTotalCount(data.total || 0);
        setTotalAmount(data.totalAmount || 0);
      } catch (err) {
        setError(err.message || t("common.error", {}, "Erreur lors du chargement des dépenses"));
      } finally {
        setLoading(false);
      }
    },
    [page, pageSize, searchDebounced, category, dateParams, t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch
    loadExpenses();
  }, [loadExpenses]);

  const openCreate = () => {
    setValues({ amount: "", description: "", category: category || "INGREDIENTS", date: todayIso() });
    setFormError({ message: "", fields: {} });
    setModalState("create");
  };

  const openEdit = (exp) => {
    setValues({
      amount: String(exp.amount),
      description: exp.description,
      category: exp.category || "AUTRE",
      date: exp.date ? exp.date.slice(0, 10) : todayIso(),
    });
    setFormError({ message: "", fields: {} });
    setModalState(exp);
  };

  const handleSave = async () => {
    if (saving) return;
    const errs = {};
    const parsedAmount = parseInt(values.amount, 10);
    if (values.amount === "") errs.amount = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    else if (isNaN(parsedAmount) || parsedAmount <= 0) errs.amount = t("Admin.expenses.amountInvalid", {}, "Saisissez un montant supérieur à 0.");
    if (!values.description.trim()) errs.description = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    if (!values.date) errs.date = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    if (Object.keys(errs).length) {
      setFormError({ message: "", fields: errs });
      return;
    }

    setSaving(true);
    setFormError({ message: "", fields: {} });
    try {
      const payload = {
        amount: parsedAmount,
        description: values.description.trim(),
        category: values.category,
        date: values.date,
      };
      if (modalState === "create") {
        await api.post("/api/admin/expenses", payload);
        notify.success(t("Admin.expenses.created", { amount: formatPrice(parsedAmount) }, `Dépense de ${formatPrice(parsedAmount)} enregistrée.`));
      } else {
        await api.patch(`/api/admin/expenses/${modalState.id}`, payload);
        notify.success(t("Admin.expenses.updated", {}, "Dépense mise à jour."));
      }
      setModalState(null);
      await loadExpenses(true);
    } catch (err) {
      setFormError({ message: err.message || t("common.error", {}, "Erreur lors de l'enregistrement de la dépense."), fields: err.fields || {} });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    await api.del(`/api/admin/expenses/${deletingExpense.id}`);
    notify.success(t("Admin.expenses.deleted", {}, "Dépense supprimée."));
    setDeletingExpense(null);
    await loadExpenses(true);
  };

  const averageAmount = totalCount > 0 ? Math.round(totalAmount / totalCount) : 0;
  const hasFilters = Boolean(searchDebounced || category || period !== "this_month");
  const resetFilters = () => {
    setSearch("");
    setCategory("");
    setPeriod("this_month");
    setPage(1);
  };
  const statsLoading = loading && expenses.length === 0;

  const columns = [
    {
      key: "date",
      header: t("Admin.expenses.date", {}, "Date"),
      cell: (exp) => <span className="whitespace-nowrap tabular-nums text-gray-600">{formatDate(exp.date, DATE_ONLY)}</span>,
    },
    {
      key: "description",
      header: t("Admin.expenses.description", {}, "Description"),
      cell: (exp) => <span className="line-clamp-2 min-w-[180px] font-medium text-gray-900">{exp.description}</span>,
    },
    {
      key: "category",
      header: t("Admin.expenses.category", {}, "Catégorie"),
      hideBelow: "md",
      cell: (exp) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gray-50 px-2 py-0.5 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-200">
          <span className="size-2 rounded-full" style={{ backgroundColor: exp.categoryColor || "#9ca3af" }} aria-hidden="true" />
          {getCategoryLabel(exp.category, exp.categoryLabel)}
        </span>
      ),
    },
    {
      key: "amount",
      header: t("Admin.expenses.amount", {}, "Montant"),
      align: "end",
      cell: (exp) => <AmountBadge tone="danger">{formatPrice(exp.amount)}</AmountBadge>,
    },
  ];

  return (
    <PageShell>
      <PageHeader
        icon={Receipt}
        title={t("Admin.expenses.title", {}, "Registre des dépenses")}
        description={t("Admin.expenses.subtitle", {}, "Ingrédients, salaires, loyer, équipement... Chaque dépense est déduite du bénéfice net.")}
        actions={
          <>
            <SearchInput value={search} onChange={setSearch} placeholder={t("Admin.expenses.searchPlaceholder", {}, "Rechercher par description...")} />
            <FiltersMenu activeCount={category ? 1 : 0} onReset={() => { setCategory(""); setPage(1); }}>
              <FilterSelect
                stacked
                value={category}
                onChange={(v) => {
                  setCategory(v);
                  setPage(1);
                }}
                icon={Tag}
                label={t("Admin.expenses.category", {}, "Catégorie")}
                allLabel={t("Admin.expenses.allCategories", {}, "Toutes les catégories")}
                options={EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: getCategoryLabel(c.value, c.label) }))}
              />
            </FiltersMenu>
            <FilterSelect
              value={period}
              onChange={(v) => {
                setPeriod(v || "this_month");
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
            <ResetFiltersButton show={hasFilters || Boolean(search)} onClick={resetFilters} />
            <Button type="button" onClick={openCreate}>
              <Plus /> {t("Admin.expenses.addExpense", {}, "Nouvelle dépense")}
            </Button>
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => loadExpenses()} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={3}>
        <StatCard label={t("Admin.finance.expenses", {}, "Total des dépenses")} value={formatPrice(totalAmount)} icon={TrendingDown} tone="danger" loading={statsLoading} />
        <StatCard label={t("Admin.finance.expensesLabel", {}, "Nombre de dépenses")} value={totalCount} icon={Receipt} loading={statsLoading} />
        <StatCard label={t("Admin.finance.averageTicket", {}, "Dépense moyenne")} value={formatPrice(averageAmount)} icon={Calculator} tone="info" loading={statsLoading} />
      </StatGrid>

      {error && <ErrorState message={error} onRetry={() => loadExpenses()} />}

      <DataTable
        columns={columns}
        rows={expenses}
        loading={loading}
        skeletonRows={8}
        minWidth={520}
        pagination={{
          page,
          pageSize,
          total: totalCount,
          onPageChange: setPage,
          onPageSizeChange: (n) => {
            setPageSize(n);
            setPage(1);
          },
        }}
        empty={
          <EmptyState
            icon={Receipt}
            title={t("Admin.expenses.noExpensesFound", {}, "Aucune dépense enregistrée sur cette sélection.")}
            description={hasFilters ? t("Admin.ui.noResultsHint", {}, "Essayez un autre mot-clé ou réinitialisez les filtres.") : undefined}
            action={
              hasFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetFilters}
                >
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              ) : (
                <Button type="button" onClick={openCreate}>
                  <Plus /> {t("Admin.expenses.addExpense", {}, "Nouvelle dépense")}
                </Button>
              )
            }
          />
        }
        rowActions={(exp) => [
          { key: "edit", label: t("common.edit", {}, "Modifier"), icon: Pencil, onSelect: () => openEdit(exp) },
          { key: "delete", label: t("common.delete", {}, "Supprimer"), icon: Trash2, destructive: true, onSelect: () => setDeletingExpense(exp) },
        ]}
      />

      {modalState && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setModalState(null)}
          icon={Receipt}
          title={modalState === "create" ? t("Admin.expenses.addExpense", {}, "Ajouter une dépense") : t("Admin.expenses.editExpense", {}, "Modifier la dépense")}
          size="sm"
          busy={saving}
          onSubmit={handleSave}
          formError={formError.message}
          submitLabel={modalState === "create" ? t("Admin.expenses.saveExpense", {}, "Enregistrer la dépense") : t("common.save", {}, "Enregistrer")}
        >
          <Field label={t("Admin.expenses.amountDa", {}, "Montant (DA)")} required error={formError.fields.amount}>
            <input
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              placeholder={t("Admin.expenses.amountPlaceholder", {}, "Ex: 5000")}
              value={values.amount}
              onChange={(e) => setValue("amount", e.target.value)}
              className={`${inputClass} font-semibold tabular-nums`}
            />
          </Field>
          <Field label={t("Admin.expenses.description", {}, "Description")} required error={formError.fields.description}>
            <input
              type="text"
              maxLength={250}
              placeholder={t("Admin.expenses.descriptionPlaceholder", {}, "Ex: 20kg viande hachée, Facture électricité...")}
              value={values.description}
              onChange={(e) => setValue("description", e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Admin.expenses.category", {}, "Catégorie")} required error={formError.fields.category}>
              <select value={values.category} onChange={(e) => setValue("category", e.target.value)} className={inputClass}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {getCategoryLabel(c.value, c.label)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("Admin.expenses.date", {}, "Date")} required error={formError.fields.date}>
              <input type="date" value={values.date} onChange={(e) => setValue("date", e.target.value)} className={inputClass} />
            </Field>
          </div>
        </FormDialog>
      )}

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onOpenChange={(o) => !o && setDeletingExpense(null)}
        title={t("Admin.expenses.deleteModalTitle", {}, "Supprimer la dépense")}
        description={t("Admin.expenses.deleteConfirm", {}, "Cette action est irréversible et mettra à jour les calculs de finances et de bénéfice net.")}
        confirmLabel={t("Admin.expenses.deletePermanent", {}, "Supprimer définitivement")}
        onConfirm={confirmDelete}
      >
        {deletingExpense && (
          <div className="space-y-0.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
            <p className="font-medium text-gray-900">{deletingExpense.description}</p>
            <p className="text-xs text-gray-500">
              <span className="font-semibold text-gray-900">{formatPrice(deletingExpense.amount)}</span> · {formatDate(deletingExpense.date, DATE_ONLY)}
            </p>
          </div>
        )}
      </ConfirmDialog>
    </PageShell>
  );
}
