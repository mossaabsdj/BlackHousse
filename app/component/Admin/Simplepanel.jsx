"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Eye, EyeOff, RefreshCw, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/I18nContext";
import { api, useList } from "./adminApi";
import { Field, Toggle, inputClass } from "./Ui";
import {
  PageShell,
  PageHeader,
  SearchInput,
  FilterSelect,
  FiltersMenu,
  ResetFiltersButton,
  StatGrid,
  StatCard,
  DataTable,
  FormDialog,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  notify,
} from "./kit";

/**
 * Generic CRUD page (categories, municipalities).
 * fields:  [{ key, label, type: "text" | "int" | "switch", nullable?, hint?, required?, optional?, maxLength? }]
 * columns: [{ key, label, render?(item), align?, sortable?, hideBelow? }]
 */
export default function SimplePanel({ icon, title, description, url, columns, fields, blank, addLabel, entityLabel, describeDelete }) {
  const { t } = useI18n();
  const { items, loading, error, reload } = useList(url);
  const [form, setForm] = useState(null); // { id?, values }
  const [formError, setFormError] = useState({ message: "", fields: {} });
  const [busy, setBusy] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [query, setQuery] = useState("");
  const [visibility, setVisibility] = useState("");
  const [toggling, setToggling] = useState({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!q || String(i.name ?? "").toLowerCase().includes(q)) &&
        (!visibility || (visibility === "visible" ? i.isActive : !i.isActive))
    );
  }, [items, query, visibility]);

  const open = (item) => {
    setFormError({ message: "", fields: {} });
    setForm({
      id: item?.id,
      values: Object.fromEntries(
        fields.map((f) => [
          f.key,
          item
            ? f.type === "switch"
              ? item[f.key]
              : item[f.key] ?? ""
            : blank[f.key] ?? (f.type === "switch" ? true : ""),
        ])
      ),
    });
  };
  const setValue = (key, v) => setForm((s) => ({ ...s, values: { ...s.values, [key]: v } }));

  const buildBody = () =>
    Object.fromEntries(
      fields.map((f) => {
        const v = form.values[f.key];
        if (f.type === "switch") return [f.key, !!v];
        if (f.type === "int") return [f.key, v === "" || v === null ? (f.nullable ? null : undefined) : Number(v)];
        return [f.key, String(v).trim()];
      })
    );

  /** Client-side checks (the API re-validates): errors shown next to each field. */
  const validate = () => {
    const errs = {};
    for (const f of fields) {
      const v = form.values[f.key];
      if (f.required && f.type !== "switch" && String(v ?? "").trim() === "") {
        errs[f.key] = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
      } else if (f.type === "int" && v !== "" && v != null && (!Number.isFinite(Number(v)) || Number(v) < 0)) {
        errs[f.key] = t("Admin.ui.positiveNumber", {}, "Saisissez un nombre positif.");
      }
    }
    return errs;
  };

  const save = async () => {
    if (busy) return;
    const errs = validate();
    if (Object.keys(errs).length) {
      setFormError({ message: "", fields: errs });
      return;
    }
    setBusy(true);
    setFormError({ message: "", fields: {} });
    try {
      if (form.id) await api.patch(`${url}/${form.id}`, buildBody());
      else await api.post(url, buildBody());
      notify.success(
        form.id
          ? t("Admin.ui.updated", { name: form.values.name }, `« ${form.values.name} » mis à jour.`)
          : t("Admin.ui.created", { name: form.values.name }, `« ${form.values.name} » ajouté.`)
      );
      setForm(null);
      reload(true);
    } catch (err) {
      setFormError({ message: err.message, fields: err.fields || {} });
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (item) => {
    if (toggling[item.id]) return;
    setToggling((s) => ({ ...s, [item.id]: true }));
    try {
      await api.patch(`${url}/${item.id}`, { isActive: !item.isActive });
      await reload(true);
      notify.success(
        !item.isActive
          ? t("Admin.ui.nowVisible", { name: item.name }, `« ${item.name} » est maintenant visible.`)
          : t("Admin.ui.nowHidden", { name: item.name }, `« ${item.name} » est maintenant masqué.`)
      );
    } catch (err) {
      notify.fromError(err, t("common.error", {}, "Une erreur est survenue"));
    } finally {
      setToggling((s) => {
        const { [item.id]: _removed, ...rest } = s;
        return rest;
      });
    }
  };

  const confirmDelete = async () => {
    await api.del(`${url}/${itemToDelete.id}`);
    notify.success(t("Admin.ui.deleted", { name: itemToDelete.name }, `« ${itemToDelete.name} » supprimé.`));
    setItemToDelete(null);
    reload(true);
  };

  const tableColumns = [
    ...columns.map((c) => ({
      key: c.key,
      header: c.label,
      align: c.align,
      sortable: c.sortable,
      hideBelow: c.hideBelow,
      className: c.key === "name" ? "font-medium text-gray-900" : undefined,
      cell: c.render,
    })),
    {
      key: "isActive",
      header: t("Admin.simple.tableHeaderVisible", {}, "Visible"),
      align: "center",
      width: 96,
      cell: (item) => (
        <span className="inline-flex justify-center">
          <Toggle
            checked={item.isActive}
            disabled={Boolean(toggling[item.id])}
            onChange={() => toggleActive(item)}
            label={`${t("Admin.simple.tableHeaderVisible", {}, "Visible")} : ${item.name}`}
          />
        </span>
      ),
    },
  ];

  return (
    <PageShell>
      <PageHeader
        icon={icon}
        title={title}
        description={description}
        actions={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder={t("Admin.ui.searchByName", {}, "Rechercher par nom...")} />
            <FiltersMenu activeCount={visibility ? 1 : 0} onReset={() => setVisibility("")}>
              <FilterSelect
                stacked
                value={visibility}
                onChange={setVisibility}
                label={t("Admin.simple.tableHeaderVisible", {}, "Visible")}
                allLabel={t("Admin.ui.allVisibility", {}, "Toutes les visibilités")}
                options={[
                  { value: "visible", label: t("Admin.ui.visibleOnly", {}, "Visibles") },
                  { value: "hidden", label: t("Admin.ui.hiddenOnly", {}, "Masqués") },
                ]}
              />
            </FiltersMenu>
            <ResetFiltersButton show={Boolean(query || visibility)} onClick={() => { setQuery(""); setVisibility(""); }} />
            <Button type="button" onClick={() => open(null)}>
              <Plus /> {addLabel}
            </Button>
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => reload()} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={3}>
        <StatCard
          icon={List}
          label={t("Admin.ui.statTotal", {}, "Total")}
          value={items.length}
          loading={loading && items.length === 0}
          active={!visibility}
          onClick={() => setVisibility("")}
        />
        <StatCard
          icon={Eye}
          tone="success"
          label={t("Admin.ui.visibleOnly", {}, "Visibles")}
          value={items.filter((i) => i.isActive).length}
          loading={loading && items.length === 0}
          active={visibility === "visible"}
          onClick={() => setVisibility(visibility === "visible" ? "" : "visible")}
        />
        <StatCard
          icon={EyeOff}
          tone="neutral"
          label={t("Admin.ui.hiddenOnly", {}, "Masqués")}
          value={items.filter((i) => !i.isActive).length}
          loading={loading && items.length === 0}
          active={visibility === "hidden"}
          onClick={() => setVisibility(visibility === "hidden" ? "" : "hidden")}
        />
      </StatGrid>

      {error && <ErrorState message={error} onRetry={() => reload()} />}

      <DataTable
        columns={tableColumns}
        rows={filtered}
        loading={loading}
        minWidth={520}
        paginate={20}
        empty={
          items.length === 0 ? (
            <EmptyState
              title={t("Admin.simple.emptyList", {}, "Aucun élément pour le moment.")}
              description={t("Admin.ui.emptyHint", {}, "Commencez par ajouter un premier élément.")}
              action={
                <Button type="button" onClick={() => open(null)}>
                  <Plus /> {addLabel}
                </Button>
              }
            />
          ) : (
            <EmptyState
              compact
              title={t("Admin.ui.noResults", {}, "Aucun résultat")}
              description={t("Admin.ui.noResultsHint", {}, "Essayez un autre mot-clé ou réinitialisez les filtres.")}
              action={
                <Button type="button" variant="outline" onClick={() => { setQuery(""); setVisibility(""); }}>
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              }
            />
          )
        }
        rowActions={(item) => [
          { key: "edit", label: t("common.edit", {}, "Modifier"), icon: Pencil, onSelect: () => open(item) },
          {
            key: "visibility",
            label: item.isActive ? t("Admin.ui.hide", {}, "Masquer") : t("Admin.ui.show", {}, "Rendre visible"),
            icon: item.isActive ? EyeOff : Eye,
            onSelect: () => toggleActive(item),
          },
          { key: "delete", label: t("common.delete", {}, "Supprimer"), icon: Trash2, destructive: true, onSelect: () => setItemToDelete(item) },
        ]}
      />

      {form && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setForm(null)}
          icon={icon}
          title={form.id ? `${t("common.edit", {}, "Modifier")} · ${entityLabel || title}` : addLabel}
          size="sm"
          busy={busy}
          onSubmit={save}
          formError={formError.message}
          submitLabel={form.id ? t("common.save", {}, "Enregistrer") : t("common.add", {}, "Ajouter")}
        >
          {fields.map((f) =>
            f.type === "switch" ? (
              <div key={f.key} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3 py-2.5">
                <span className="text-sm font-medium text-gray-900">{f.label}</span>
                <Toggle checked={!!form.values[f.key]} onChange={(v) => setValue(f.key, v)} label={f.label} />
              </div>
            ) : (
              <Field
                key={f.key}
                label={f.label}
                hint={f.hint}
                required={f.required}
                optional={f.optional}
                error={formError.fields[f.key]}
              >
                <input
                  className={inputClass}
                  type={f.type === "int" ? "number" : "text"}
                  inputMode={f.type === "int" ? "numeric" : undefined}
                  min={f.type === "int" ? 0 : undefined}
                  maxLength={f.maxLength}
                  value={form.values[f.key] ?? ""}
                  onChange={(e) => setValue(f.key, e.target.value)}
                />
              </Field>
            )
          )}
        </FormDialog>
      )}

      <ConfirmDialog
        open={Boolean(itemToDelete)}
        onOpenChange={(o) => !o && setItemToDelete(null)}
        title={t("common.confirmDelete", {}, "Confirmer la suppression")}
        description={
          itemToDelete && describeDelete
            ? describeDelete(itemToDelete)
            : t("Admin.simple.deleteGenericDesc", {}, "Voulez-vous vraiment supprimer cet élément ?")
        }
        onConfirm={confirmDelete}
      />
    </PageShell>
  );
}
