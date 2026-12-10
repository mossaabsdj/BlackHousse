"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Trash2, RefreshCw, Sliders, X, CircleDot, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api, useList } from "./adminApi";
import { Badge, Field, Toggle, inputClass } from "./Ui";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import {
  PageShell,
  PageHeader,
  SearchInput,
  ResetFiltersButton,
  StatGrid,
  StatCard,
  RowActions,
  FormDialog,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  CardsSkeleton,
  IconButton,
  Surface,
  notify,
} from "./kit";

const BLANK_OPTION = { name: "", price: "0", available: true, isActive: true };

export default function OptionGroupsPanel() {
  const { t, formatPrice } = useI18n();
  const { items, loading, error, reload } = useList("/api/admin/option-groups");
  const [form, setForm] = useState(null); // { id?, values }
  const [formError, setFormError] = useState({ message: "", fields: {} });
  const [busy, setBusy] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState(null);
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("ALL");
  const [toggling, setToggling] = useState({});

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (g) =>
        (selection === "ALL" || g.selection === selection) &&
        (!q || g.name.toLowerCase().includes(q) || g.options.some((o) => o.name.toLowerCase().includes(q)))
    );
  }, [items, query, selection]);

  const open = (g) => {
    setFormError({ message: "", fields: {} });
    setForm({
      id: g?.id,
      values: g
        ? {
            name: g.name,
            selection: g.selection,
            required: g.required,
            minSelect: String(g.minSelect),
            maxSelect: g.maxSelect == null ? "" : String(g.maxSelect),
            options: g.options.map((o) => ({ ...o, price: String(o.price) })),
          }
        : {
            name: "",
            selection: "SINGLE",
            required: false,
            minSelect: "0",
            maxSelect: "",
            options: [{ ...BLANK_OPTION }],
          },
    });
  };
  const set = (key, value) => setForm((s) => ({ ...s, values: { ...s.values, [key]: value } }));
  const setOption = (i, patch) =>
    setForm((s) => ({ ...s, values: { ...s.values, options: s.values.options.map((o, idx) => (idx === i ? { ...o, ...patch } : o)) } }));

  const validate = (v) => {
    const errs = {};
    if (!v.name.trim()) errs.name = t("Admin.ui.fieldRequired", {}, "Ce champ est obligatoire.");
    if (v.options.length === 0) errs.options = t("Admin.options.atLeastOne", {}, "Ajoutez au moins une option.");
    v.options.forEach((o, i) => {
      const e = {};
      if (!o.name.trim()) e.name = true;
      if (o.price !== "" && (!Number.isFinite(Number(o.price)) || Number(o.price) < 0)) e.price = true;
      if (Object.keys(e).length) errs[`options.${i}`] = e;
    });
    return errs;
  };

  const save = async () => {
    if (busy) return;
    const v = form.values;
    const errs = validate(v);
    if (Object.keys(errs).length) {
      setFormError({
        message: Object.keys(errs).some((k) => k.startsWith("options."))
          ? t("Admin.options.fixOptions", {}, "Complétez le nom de chaque option (le prix doit être positif).")
          : "",
        fields: errs,
      });
      return;
    }
    setBusy(true);
    setFormError({ message: "", fields: {} });
    const body = {
      name: v.name.trim(),
      selection: v.selection,
      required: v.required,
      minSelect: v.selection === "MULTIPLE" ? Number(v.minSelect || 0) : 0,
      maxSelect: v.selection === "MULTIPLE" && v.maxSelect !== "" ? Number(v.maxSelect) : null,
      options: v.options.map((o) => ({
        id: o.id,
        name: o.name.trim(),
        price: o.price === "" ? 0 : Number(o.price),
        available: o.available,
        isActive: o.isActive,
      })),
    };
    try {
      if (form.id) await api.put(`/api/admin/option-groups/${form.id}`, body);
      else await api.post("/api/admin/option-groups", body);
      notify.success(
        form.id
          ? t("Admin.ui.updated", { name: body.name }, `« ${body.name} » mis à jour.`)
          : t("Admin.ui.created", { name: body.name }, `« ${body.name} » ajouté.`)
      );
      setForm(null);
      reload(true);
    } catch (err) {
      setFormError({ message: err.message, fields: err.fields || {} });
    } finally {
      setBusy(false);
    }
  };

  const toggleOption = async (o) => {
    if (toggling[o.id]) return;
    setToggling((s) => ({ ...s, [o.id]: true }));
    try {
      await api.patch(`/api/admin/options/${o.id}`, { available: !o.available });
      await reload(true);
    } catch (err) {
      notify.fromError(err, t("common.error", {}, "Une erreur est survenue"));
    } finally {
      setToggling((s) => {
        const { [o.id]: _removed, ...rest } = s;
        return rest;
      });
    }
  };

  const confirmDelete = async () => {
    await api.del(`/api/admin/option-groups/${groupToDelete.id}`);
    notify.success(t("Admin.ui.deleted", { name: groupToDelete.name }, `« ${groupToDelete.name} » supprimé.`));
    setGroupToDelete(null);
    reload(true);
  };

  const rule = (g) =>
    g.selection === "SINGLE"
      ? g.required
        ? t("Admin.options.ruleSingleRequired", {}, "1 choix obligatoire")
        : t("Admin.options.ruleSingleOptional", {}, "1 choix facultatif")
      : t(
          "Admin.options.ruleMultiple",
          {
            req: g.required ? t("Admin.options.requiredText", {}, "Obligatoire") : t("Admin.options.optionalText", {}, "Facultatif"),
            min: g.minSelect > 0 ? t("Admin.options.minText", { min: g.minSelect }, `min ${g.minSelect} · `) : "",
            max: g.maxSelect == null ? t("Admin.options.unlimitedText", {}, "illimité") : t("Admin.options.maxText", { max: g.maxSelect }, `max ${g.maxSelect}`),
          },
          `${g.required ? "Obligatoire" : "Facultatif"} · ${g.minSelect > 0 ? `min ${g.minSelect} · ` : ""}${g.maxSelect == null ? "illimité" : `max ${g.maxSelect}`}`
        );

  const counts = useMemo(
    () => ({
      ALL: items.length,
      SINGLE: items.filter((g) => g.selection === "SINGLE").length,
      MULTIPLE: items.filter((g) => g.selection === "MULTIPLE").length,
    }),
    [items]
  );

  return (
    <PageShell>
      <PageHeader
        icon={Sliders}
        title={t("Admin.options.title", {}, "Groupes d'options")}
        description={t("Admin.options.subtitle", {}, "Taille, viande, sauces, suppléments... Un groupe se réutilise sur plusieurs produits.")}
        actions={
          <>
            <SearchInput value={query} onChange={setQuery} placeholder={t("Admin.options.searchPlaceholder", {}, "Rechercher un groupe ou une option...")} />
            <ResetFiltersButton show={Boolean(query || selection !== "ALL")} onClick={() => { setQuery(""); setSelection("ALL"); }} />
            <Button type="button" onClick={() => open(null)}>
              <Plus /> {t("Admin.options.addGroup", {}, "Ajouter un groupe")}
            </Button>
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => reload()} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      <StatGrid cols={3}>
        <StatCard
          icon={Sliders}
          label={t("common.all", {}, "Tous")}
          value={counts.ALL}
          loading={loading && items.length === 0}
          active={selection === "ALL"}
          onClick={() => setSelection("ALL")}
        />
        <StatCard
          icon={CircleDot}
          tone="info"
          label={t("Admin.options.singleShort", {}, "Choix unique")}
          value={counts.SINGLE}
          loading={loading && items.length === 0}
          active={selection === "SINGLE"}
          onClick={() => setSelection(selection === "SINGLE" ? "ALL" : "SINGLE")}
        />
        <StatCard
          icon={ListChecks}
          tone="success"
          label={t("Admin.options.multipleShort", {}, "Choix multiple")}
          value={counts.MULTIPLE}
          loading={loading && items.length === 0}
          active={selection === "MULTIPLE"}
          onClick={() => setSelection(selection === "MULTIPLE" ? "ALL" : "MULTIPLE")}
        />
      </StatGrid>

      {error && <ErrorState message={error} onRetry={() => reload()} />}

      {loading && items.length === 0 ? (
        <CardsSkeleton count={4} className="grid grid-cols-1 gap-4 lg:grid-cols-2" itemClassName="h-48" />
      ) : filtered.length === 0 && !error ? (
        <Surface>
          {items.length === 0 ? (
            <EmptyState
              icon={Sliders}
              title={t("Admin.options.emptyGroups", {}, "Aucun groupe d'options.")}
              description={t("Admin.options.emptyHint", {}, "Créez un groupe (ex : Sauces) puis associez-le à vos produits.")}
              action={
                <Button type="button" onClick={() => open(null)}>
                  <Plus /> {t("Admin.options.addGroup", {}, "Ajouter un groupe")}
                </Button>
              }
            />
          ) : (
            <EmptyState
              compact
              title={t("Admin.ui.noResults", {}, "Aucun résultat")}
              action={
                <Button type="button" variant="outline" onClick={() => { setQuery(""); setSelection("ALL"); }}>
                  {t("Admin.ui.resetFilters", {}, "Réinitialiser les filtres")}
                </Button>
              }
            />
          )}
        </Surface>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((g) => (
            <Surface as="article" key={g.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 border-b border-gray-100 p-4">
                <div className="min-w-0 space-y-2">
                  <h3 className="truncate text-base font-semibold text-gray-900">{g.name}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone="brand">
                      {g.selection === "SINGLE" ? t("Admin.options.singleShort", {}, "Choix unique") : t("Admin.options.multipleShort", {}, "Choix multiple")}
                    </Badge>
                    <Badge tone={g.required ? "warning" : "neutral"}>{rule(g)}</Badge>
                    <Badge>{t("Admin.options.productCountBadge", { count: g.productCount }, `${g.productCount} produit(s)`)}</Badge>
                  </div>
                </div>
                <RowActions
                  title={g.name}
                  items={[
                    { key: "edit", label: t("common.edit", {}, "Modifier"), icon: Pencil, onSelect: () => open(g) },
                    { key: "delete", label: t("common.delete", {}, "Supprimer"), icon: Trash2, destructive: true, onSelect: () => setGroupToDelete(g) },
                  ]}
                />
              </div>
              <ul className="divide-y divide-gray-100 px-4">
                {g.options.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className={cn("min-w-0 truncate", o.available ? "font-medium text-gray-900" : "text-gray-400 line-through")}>{o.name}</span>
                    <span className="flex flex-none items-center gap-4">
                      <span className="tabular-nums text-gray-600">
                        {o.price > 0 ? `+ ${formatPrice(o.price)}` : t("Admin.options.freeOption", {}, "gratuit")}
                      </span>
                      <Toggle
                        size="sm"
                        checked={o.available}
                        disabled={Boolean(toggling[o.id])}
                        onChange={() => toggleOption(o)}
                        label={t("Admin.products.labelAvailable", { name: o.name }, `Disponible : ${o.name}`)}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </Surface>
          ))}
        </div>
      )}

      {form && (
        <FormDialog
          open
          onOpenChange={(o) => !o && setForm(null)}
          icon={Sliders}
          title={form.id ? t("Admin.options.editGroup", {}, "Modifier le groupe") : t("Admin.options.addGroup", {}, "Ajouter un groupe")}
          size="lg"
          busy={busy}
          onSubmit={save}
          formError={formError.message}
        >
          <Field label={t("Admin.options.name", {}, "Nom du groupe")} required error={formError.fields.name}>
            <input
              className={inputClass}
              value={form.values.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder={t("Admin.options.groupNamePlaceholder", {}, "Ex : Sauces")}
              maxLength={80}
            />
          </Field>
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2">
            <Field label={t("Admin.options.selectionType", {}, "Type de choix")} required>
              <select className={inputClass} value={form.values.selection} onChange={(e) => set("selection", e.target.value)}>
                <option value="SINGLE">{t("Admin.options.singleChoiceOption", {}, "Un seul choix (ex : taille)")}</option>
                <option value="MULTIPLE">{t("Admin.options.multipleChoiceOption", {}, "Plusieurs choix (ex : sauces)")}</option>
              </select>
            </Field>
            <div className="flex h-[38px] items-center justify-between gap-3 rounded-lg border border-gray-200 px-3">
              <span className="text-sm font-medium text-gray-900">{t("Admin.options.requiredText", {}, "Obligatoire")}</span>
              <Toggle checked={form.values.required} onChange={(v) => set("required", v)} label={t("Admin.options.requiredText", {}, "Obligatoire")} />
            </div>
          </div>
          {form.values.selection === "MULTIPLE" && (
            <div className="grid grid-cols-2 gap-4">
              <Field label={t("Admin.options.minimumLabel", {}, "Minimum")} optional error={formError.fields.minSelect}>
                <input className={inputClass} type="number" inputMode="numeric" min={0} value={form.values.minSelect} onChange={(e) => set("minSelect", e.target.value)} />
              </Field>
              <Field
                label={t("Admin.options.maximumLabel", {}, "Maximum")}
                optional
                hint={t("Admin.options.maximumHint", {}, "Vide = illimité")}
                error={formError.fields.maxSelect}
              >
                <input className={inputClass} type="number" inputMode="numeric" min={1} value={form.values.maxSelect} onChange={(e) => set("maxSelect", e.target.value)} />
              </Field>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="flex items-baseline gap-1 text-sm font-medium text-gray-900">
              {t("Admin.options.optionsList", {}, "Options")}
              <span className="text-red-600" aria-hidden="true">*</span>
            </legend>
            {formError.fields.options && typeof formError.fields.options === "string" && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {formError.fields.options}
              </p>
            )}
            <div className="hidden grid-cols-[1fr_120px_44px_36px] gap-2 px-1 text-xs font-medium text-gray-500 sm:grid">
              <span>{t("Admin.options.optionNamePlaceholder", {}, "Nom")}</span>
              <span>{t("Admin.options.optionPricePlaceholder", {}, "Prix +")}</span>
              <span>{t("Admin.products.tableHeaderAvailable", {}, "Dispo")}</span>
              <span />
            </div>
            {form.values.options.map((o, i) => {
              const err = formError.fields[`options.${i}`];
              return (
                <div key={o.id ?? `new-${i}`} className="grid grid-cols-[1fr_96px_44px_36px] items-center gap-2 sm:grid-cols-[1fr_120px_44px_36px]">
                  <input
                    aria-label={`${t("Admin.options.optionNamePlaceholder", {}, "Nom")} ${i + 1}`}
                    aria-invalid={err?.name ? true : undefined}
                    className={inputClass}
                    placeholder={t("Admin.options.optionNamePlaceholder", {}, "Nom")}
                    value={o.name}
                    onChange={(e) => setOption(i, { name: e.target.value })}
                    maxLength={80}
                  />
                  <input
                    aria-label={`${t("Admin.options.optionPricePlaceholder", {}, "Prix +")} ${i + 1}`}
                    aria-invalid={err?.price ? true : undefined}
                    className={inputClass}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    placeholder="0"
                    value={o.price}
                    onChange={(e) => setOption(i, { price: e.target.value })}
                  />
                  <Toggle
                    checked={o.available}
                    onChange={(v) => setOption(i, { available: v })}
                    label={`${t("Admin.products.tableHeaderAvailable", {}, "Disponible")} ${i + 1}`}
                  />
                  <IconButton
                    variant="ghost"
                    className="size-9 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    label={`${t("common.remove", {}, "Retirer")} ${o.name || i + 1}`}
                    onClick={() => set("options", form.values.options.filter((_, idx) => idx !== i))}
                  >
                    <X />
                  </IconButton>
                </div>
              );
            })}
            <Button type="button" variant="outline" size="sm" onClick={() => set("options", [...form.values.options, { ...BLANK_OPTION }])}>
              <Plus /> {t("Admin.options.addOptionBtn", {}, "Ajouter une option")}
            </Button>
            <p className="text-xs text-gray-500">
              {t("Admin.options.optionsNotice", {}, "Prix = supplément en DA (0 = gratuit). L'interrupteur indique si l'option est en stock.")}
            </p>
          </fieldset>
        </FormDialog>
      )}

      <ConfirmDialog
        open={Boolean(groupToDelete)}
        onOpenChange={(o) => !o && setGroupToDelete(null)}
        title={t("Admin.options.deleteModalTitle", {}, "Supprimer le groupe d'options")}
        description={t("Admin.options.deleteModalDesc", { name: groupToDelete?.name }, `Supprimer le groupe « ${groupToDelete?.name} » et ses options ?`)}
        onConfirm={confirmDelete}
      >
        {groupToDelete?.productCount > 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            {t(
              "Admin.options.warningUsedBy",
              { count: groupToDelete.productCount },
              `Ce groupe est utilisé par ${groupToDelete.productCount} produit(s). Il sera retiré de ces produits.`
            )}
          </p>
        )}
      </ConfirmDialog>
    </PageShell>
  );
}
