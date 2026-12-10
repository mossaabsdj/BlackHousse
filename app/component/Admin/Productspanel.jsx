"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Plus, Trash2, RefreshCw, UtensilsCrossed, PackageCheck, PackageX, EyeOff, Eye, Layers, CircleCheck, CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, useList } from "./adminApi";
import { Badge, Field, Toggle, inputClass } from "./Ui";
import CloudinaryImagePicker from "./CloudinaryImagePicker";
import { useRealtimeProducts } from "@/lib/Firebase";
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
  AmountBadge,
  DataTable,
  FormDialog,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  notify,
} from "./kit";

const BLANK = {
  name: "",
  description: "",
  price: "",
  imageUrl: "",
  categoryId: "",
  available: true,
  isActive: true,
  sortOrder: "0",
  groupIds: [],
};

export default function ProductsPanel() {
  const { t, formatPrice } = useI18n();
  const products = useList("/api/admin/products");

  // Keep admin products list in sync with real-time Firebase changes.
  // Several changes in a burst -> one reload.
  const reloadTimer = useRef(null);
  const reloadProductsRef = useRef(products.reload);
  useEffect(() => {
    reloadProductsRef.current = products.reload;
  }, [products.reload]);
  useEffect(() => () => clearTimeout(reloadTimer.current), []);
  useRealtimeProducts(() => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(() => reloadProductsRef.current(true), 400);
  });
  const categories = useList("/api/admin/categories");
  const groups = useList("/api/admin/option-groups");
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState(null); // { id?, values }
  const [formError, setFormError] = useState({ message: "", fields: {} });
  const [busy, setBusy] = useState(false);
  const [productToDelete, setProductToDelete] = useState(null);
  const [toggling, setToggling] = useState({});

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.items.filter(
      (p) =>
        (!cat || p.categoryId === cat) &&
        (!q || p.name.toLowerCase().includes(q)) &&
        (!status ||
          (status === "available" && p.available) ||
          (status === "unavailable" && !p.available) ||
          (status === "hidden" && !p.isActive))
    );
  }, [products.items, query, cat, status]);

  const stats = useMemo(() => {
    const all = products.items;
    return {
      total: all.length,
      available: all.filter((p) => p.available && p.isActive).length,
      unavailable: all.filter((p) => !p.available).length,
      hidden: all.filter((p) => !p.isActive).length,
    };
  }, [products.items]);

  const open = (p) => {
    setFormError({ message: "", fields: {} });
    setForm({
      id: p?.id,
      values: p
        ? {
            name: p.name,
            description: p.description ?? "",
            price: String(p.price),
            imageUrl: p.imageUrl ?? "",
            categoryId: p.categoryId,
            available: p.available,
            isActive: p.isActive,
            sortOrder: String(p.sortOrder),
            groupIds: p.groupIds,
          }
        : { ...BLANK, categoryId: cat || categories.items[0]?.id || "" },
    });
  };
  const set = (key, value) => setForm((s) => ({ ...s, values: { ...s.values, [key]: value } }));
  const toggleGroup = (id) =>
    set(
      "groupIds",
      form.values.groupIds.includes(id)
        ? form.values.groupIds.filter((g) => g !== id)
        : [...form.values.groupIds, id]
    );

  const validate = (v) => {
    const errs = {};
    if (!v.name.trim()) errs.name = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    if (v.price === "") errs.price = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    else if (!Number.isFinite(Number(v.price)) || Number(v.price) < 0) errs.price = t("Admin.ui.positiveNumber", {}, "Saisissez un nombre positif.");
    if (!v.categoryId) errs.categoryId = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    return errs;
  };

  const save = async () => {
    if (busy) return;
    const v = form.values;
    const errs = validate(v);
    if (Object.keys(errs).length) {
      setFormError({ message: "", fields: errs });
      return;
    }
    setBusy(true);
    setFormError({ message: "", fields: {} });
    const body = {
      name: v.name.trim(),
      description: v.description.trim(),
      price: v.price === "" ? undefined : Number(v.price),
      imageUrl: v.imageUrl.trim(),
      categoryId: v.categoryId,
      available: v.available,
      isActive: v.isActive,
      sortOrder: v.sortOrder === "" ? 0 : Number(v.sortOrder),
      groupIds: v.groupIds,
    };
    try {
      if (form.id) await api.patch(`/api/admin/products/${form.id}`, body);
      else await api.post("/api/admin/products", body);
      notify.success(
        form.id
          ? t("Admin.ui.updated", { name: body.name }, `« ${body.name} » mis à jour.`)
          : t("Admin.ui.created", { name: body.name }, `« ${body.name} » ajouté.`)
      );
      setForm(null);
      products.reload(true);
      categories.reload(true);
    } catch (err) {
      setFormError({ message: err.message, fields: err.fields || {} });
    } finally {
      setBusy(false);
    }
  };

  const quickToggle = async (p, key) => {
    const id = `${p.id}:${key}`;
    if (toggling[id]) return;
    setToggling((s) => ({ ...s, [id]: true }));
    try {
      await api.patch(`/api/admin/products/${p.id}`, { [key]: !p[key] });
      await products.reload(true);
      const on = !p[key];
      notify.success(
        key === "available"
          ? on
            ? t("Admin.ui.nowAvailable", { name: p.name }, `« ${p.name} » est disponible.`)
            : t("Admin.ui.nowUnavailable", { name: p.name }, `« ${p.name} » est indisponible.`)
          : on
          ? t("Admin.ui.nowVisible", { name: p.name }, `« ${p.name} » est maintenant visible.`)
          : t("Admin.ui.nowHidden", { name: p.name }, `« ${p.name} » est maintenant masqué.`)
      );
    } catch (err) {
      notify.fromError(err, t("common.error", {}, "Une erreur est survenue"));
    } finally {
      setToggling((s) => {
        const { [id]: _removed, ...rest } = s;
        return rest;
      });
    }
  };

  const confirmDelete = async () => {
    await api.del(`/api/admin/products/${productToDelete.id}`);
    notify.success(t("Admin.ui.deleted", { name: productToDelete.name }, `« ${productToDelete.name} » supprimé.`));
    setProductToDelete(null);
    products.reload(true);
    categories.reload(true);
  };

  const error = products.error || categories.error || groups.error;
  const noCategory = !categories.loading && categories.items.length === 0;
  const refreshAll = () => {
    products.reload();
    categories.reload();
    groups.reload();
  };

  const columns = [
    {
      key: "name",
      header: t("Admin.products.tableHeaderProduct", {}, "Produit"),
      sortable: true,
      cell: (p) => (
        <div className="flex min-w-[200px] items-center gap-3">
          {p.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.imageUrl} alt="" className="size-10 flex-none rounded-lg object-cover ring-1 ring-gray-200" loading="lazy" />
          ) : (
            <div aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-lg bg-brand-50 font-semibold text-brand-700 ring-1 ring-brand-100">
              {p.name.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className={cn("truncate font-medium", p.isActive ? "text-gray-900" : "text-gray-400")}>{p.name}</p>
            {p.description && <p className="line-clamp-1 max-w-xs text-xs text-gray-500">{p.description}</p>}
          </div>
        </div>
      ),
    },
    { key: "categoryName", header: t("Admin.products.tableHeaderCategory", {}, "Catégorie"), sortable: true, hideBelow: "md" },
    {
      key: "price",
      header: t("Admin.products.tableHeaderPrice", {}, "Prix"),
      align: "end",
      sortable: true,
      cell: (p) => <AmountBadge>{formatPrice(p.price)}</AmountBadge>,
    },
    {
      key: "options",
      header: t("Admin.products.tableHeaderOptions", {}, "Options"),
      hideBelow: "lg",
      cell: (p) =>
        p.groupIds.length ? (
          <Badge>{t("Admin.products.groupCountBadge", { count: p.groupIds.length }, `${p.groupIds.length} groupe(s)`)}</Badge>
        ) : (
          <span className="text-gray-400">—</span>
        ),
    },
    {
      key: "available",
      header: t("Admin.products.tableHeaderAvailable", {}, "Dispo"),
      align: "center",
      width: 84,
      cell: (p) => (
        <span className="inline-flex justify-center">
          <Toggle
            checked={p.available}
            disabled={Boolean(toggling[`${p.id}:available`])}
            onChange={() => quickToggle(p, "available")}
            label={t("Admin.products.labelAvailable", { name: p.name }, `Disponible : ${p.name}`)}
          />
        </span>
      ),
    },
    {
      key: "isActive",
      header: t("Admin.products.tableHeaderVisible", {}, "Visible"),
      align: "center",
      width: 84,
      hideBelow: "sm",
      cell: (p) => (
        <span className="inline-flex justify-center">
          <Toggle
            checked={p.isActive}
            disabled={Boolean(toggling[`${p.id}:isActive`])}
            onChange={() => quickToggle(p, "isActive")}
            label={t("Admin.products.labelVisible", { name: p.name }, `Visible : ${p.name}`)}
          />
        </span>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        icon={UtensilsCrossed}
        title={t("Admin.products.title", {}, "Produits")}
        description={t("Admin.products.subtitle", {}, "Gérez la carte : prix, photos, disponibilité et options de chaque produit.")}
        actions={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder={t("Admin.products.searchPlaceholder", {}, "Rechercher un produit...")} />
            <FiltersMenu activeCount={(cat ? 1 : 0) + (status ? 1 : 0)} onReset={() => { setCat(""); setStatus(""); }}>
              <FilterSelect
                stacked
                value={cat}
                onChange={setCat}
                icon={Layers}
                label={t("Admin.products.tableHeaderCategory", {}, "Catégorie")}
                allLabel={t("Admin.products.allCategories", {}, "Toutes les catégories")}
                options={categories.items.map((c) => ({ value: c.id, label: c.name }))}
              />
              <FilterSelect
                stacked
                value={status}
                onChange={setStatus}
                label={t("Admin.ui.status", {}, "Statut")}
                allLabel={t("Admin.ui.allStatuses", {}, "Tous les statuts")}
                options={[
                  { value: "available", label: t("Admin.ui.statAvailable", {}, "En vente") },
                  { value: "unavailable", label: t("Admin.ui.statUnavailable", {}, "Indisponibles") },
                  { value: "hidden", label: t("Admin.ui.statHidden", {}, "Masqués") },
                ]}
              />
            </FiltersMenu>
            <ResetFiltersButton show={Boolean(query || cat || status)} onClick={() => { setQuery(""); setCat(""); setStatus(""); }} />
            <Button
              type="button"
              onClick={() => open(null)}
              disabled={noCategory}
              title={noCategory ? t("Admin.products.firstCreateCategory", {}, "Créez d'abord une catégorie") : undefined}
            >
              <Plus /> {t("Admin.products.addProduct", {}, "Ajouter un produit")}
            </Button>
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={refreshAll} disabled={products.loading}>
              <RefreshCw className={products.loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={4}>
        <StatCard
          label={t("Admin.ui.statTotalProducts", {}, "Produits")}
          value={stats.total}
          icon={UtensilsCrossed}
          loading={products.loading && products.items.length === 0}
          onClick={() => setStatus("")}
          active={status === ""}
        />
        <StatCard
          label={t("Admin.ui.statAvailable", {}, "En vente")}
          value={stats.available}
          icon={PackageCheck}
          tone="success"
          loading={products.loading && products.items.length === 0}
          onClick={() => setStatus("available")}
          active={status === "available"}
        />
        <StatCard
          label={t("Admin.ui.statUnavailable", {}, "Indisponibles")}
          value={stats.unavailable}
          icon={PackageX}
          tone="warning"
          loading={products.loading && products.items.length === 0}
          onClick={() => setStatus("unavailable")}
          active={status === "unavailable"}
        />
        <StatCard
          label={t("Admin.ui.statHidden", {}, "Masqués")}
          value={stats.hidden}
          icon={EyeOff}
          tone="neutral"
          loading={products.loading && products.items.length === 0}
          onClick={() => setStatus("hidden")}
          active={status === "hidden"}
        />
      </StatGrid>

      {error && <ErrorState message={error} onRetry={refreshAll} />}

      <DataTable
        columns={columns}
        rows={visible}
        loading={products.loading}
        paginate={20}
        minWidth={560}
        empty={
          products.items.length === 0 ? (
            <EmptyState
              icon={UtensilsCrossed}
              title={t("Admin.products.emptyProducts", {}, "Aucun produit.")}
              description={
                noCategory
                  ? t("Admin.products.firstCreateCategory", {}, "Créez d'abord une catégorie")
                  : t("Admin.ui.emptyHint", {}, "Commencez par ajouter un premier élément.")
              }
              action={
                !noCategory && (
                  <Button type="button" onClick={() => open(null)}>
                    <Plus /> {t("Admin.products.addProduct", {}, "Ajouter un produit")}
                  </Button>
                )
              }
            />
          ) : (
            <EmptyState
              compact
              title={t("Admin.ui.noResults", {}, "Aucun résultat")}
              description={t("Admin.ui.noResultsHint", {}, "Essayez un autre mot-clé ou réinitialisez les filtres.")}
              action={
                <Button type="button" variant="outline" onClick={() => { setQuery(""); setCat(""); setStatus(""); }}>
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              }
            />
          )
        }
        rowActions={(p) => [
          { key: "edit", label: t("common.edit", {}, "Modifier"), icon: Pencil, onSelect: () => open(p) },
          {
            key: "available",
            label: p.available ? t("Admin.ui.markUnavailable", {}, "Marquer indisponible") : t("Admin.ui.markAvailable", {}, "Marquer disponible"),
            icon: p.available ? CircleSlash : CircleCheck,
            onSelect: () => quickToggle(p, "available"),
          },
          {
            key: "visible",
            label: p.isActive ? t("Admin.ui.hide", {}, "Masquer") : t("Admin.ui.show", {}, "Rendre visible"),
            icon: p.isActive ? EyeOff : Eye,
            onSelect: () => quickToggle(p, "isActive"),
          },
          { key: "delete", label: t("common.delete", {}, "Supprimer"), icon: Trash2, destructive: true, onSelect: () => setProductToDelete(p) },
        ]}
      />

      {form && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setForm(null)}
          icon={UtensilsCrossed}
          title={form.id ? t("Admin.products.editProduct", {}, "Modifier le produit") : t("Admin.products.addProduct", {}, "Ajouter un produit")}
          size="lg"
          busy={busy}
          onSubmit={save}
          formError={formError.message}
          submitLabel={form.id ? t("common.save", {}, "Enregistrer") : t("Admin.products.addProduct", {}, "Ajouter un produit")}
        >
          <Field label={t("Admin.products.name", {}, "Nom")} required error={formError.fields.name}>
            <input className={inputClass} value={form.values.name} onChange={(e) => set("name", e.target.value)} maxLength={120} />
          </Field>
          <Field label={t("Admin.products.descriptionLabel", {}, "Description")} optional error={formError.fields.description}>
            <textarea
              className={`${inputClass} resize-none`}
              rows={2}
              value={form.values.description}
              onChange={(e) => set("description", e.target.value)}
              maxLength={500}
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t("Admin.products.price", {}, "Prix (DA)")} required error={formError.fields.price}>
              <input
                className={inputClass}
                type="number"
                inputMode="numeric"
                min={0}
                value={form.values.price}
                onChange={(e) => set("price", e.target.value)}
              />
            </Field>
            <Field label={t("Admin.products.category", {}, "Catégorie")} required error={formError.fields.categoryId}>
              <select className={inputClass} value={form.values.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                {!form.values.categoryId && <option value="">—</option>}
                {categories.items.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <CloudinaryImagePicker
            value={form.values.imageUrl}
            onChange={(url) => set("imageUrl", url)}
            folder="blackhousse/products"
            error={formError.fields.imageUrl}
          />
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3">
            <Field label={t("Admin.products.sortOrder", {}, "Ordre d'affichage")} optional error={formError.fields.sortOrder}>
              <input className={inputClass} type="number" inputMode="numeric" value={form.values.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
            </Field>
            <div className="flex h-[38px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3">
              <span className="text-sm font-medium text-gray-900">{t("Admin.products.available", {}, "Disponible")}</span>
              <Toggle checked={form.values.available} onChange={(v) => set("available", v)} label={t("Admin.products.available", {}, "Disponible")} />
            </div>
            <div className="flex h-[38px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3">
              <span className="text-sm font-medium text-gray-900">{t("Admin.products.active", {}, "Visible")}</span>
              <Toggle checked={form.values.isActive} onChange={(v) => set("isActive", v)} label={t("Admin.products.active", {}, "Visible")} />
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-gray-900">
              {t("Admin.products.formProductGroupsLegend", {}, "Groupes d'options du produit")}
            </legend>
            <p className="text-xs text-gray-500">
              {t("Admin.products.formProductGroupsHint", {}, "Seuls les groupes cochés seront proposés au client pour ce produit (taille, sauces, suppléments...).")}
            </p>
            {groups.items.length === 0 && (
              <p className="text-sm text-gray-500">{t("Admin.products.noGroupsYet", {}, "Aucun groupe d'options. Créez-en dans l'onglet « Options ».")}</p>
            )}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {groups.items.map((g) => {
                const on = form.values.groupIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors",
                      on ? "border-brand-400 bg-brand-50" : "border-gray-200 bg-white hover:bg-gray-50"
                    )}
                  >
                    <input type="checkbox" checked={on} onChange={() => toggleGroup(g.id)} className="size-4 accent-[var(--brand-600)]" />
                    <span className="flex-1 font-medium text-gray-900">{g.name}</span>
                    <span className="text-xs text-gray-500">
                      {g.selection === "SINGLE" ? t("Admin.options.single", {}, "1 choix") : t("Admin.options.multiple", {}, "multiple")}
                    </span>
                  </label>
                );
              })}
            </div>
            {formError.fields.groupIds && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {t("Admin.products.invalidGroups", {}, "Groupes invalides.")}
              </p>
            )}
          </fieldset>
        </FormDialog>
      )}

      <ConfirmDialog
        open={Boolean(productToDelete)}
        onOpenChange={(o) => !o && setProductToDelete(null)}
        title={t("Admin.products.deleteModalTitle", {}, "Supprimer le produit")}
        description={t(
          "Admin.products.deleteConfirm",
          { name: productToDelete?.name },
          `Supprimer « ${productToDelete?.name} » ? Les anciennes commandes gardent leur copie. (Vous pouvez aussi simplement le masquer.)`
        )}
        onConfirm={confirmDelete}
      />
    </PageShell>
  );
}
