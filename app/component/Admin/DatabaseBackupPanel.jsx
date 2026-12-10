"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Download, Upload, Loader2, FileJson, Layers, UtensilsCrossed, Receipt, Truck, ShoppingBag, Sliders, FileCheck, ShieldCheck, Database, RefreshCw, CheckCircle2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "./adminApi";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import { PageShell, PageHeader, Surface, SectionTitle, ConfirmDialog, ErrorState, FormAlert, IconButton, notify } from "./kit";
import { Skeleton } from "@/components/ui/skeleton";

function CountTile({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      <span className="flex size-8 flex-none items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs text-gray-500">{label}</p>
        <p className="text-base font-semibold tabular-nums text-gray-900">{value}</p>
      </div>
    </div>
  );
}

export default function DatabaseBackupPanel({ embedded = false }) {
  const { t, formatDate } = useI18n();
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");

  const [exporting, setExporting] = useState(false);

  const [file, setFile] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [importMode, setImportMode] = useState("merge"); // "merge" | "replace"
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  const [importError, setImportError] = useState("");
  const [confirmReplace, setConfirmReplace] = useState(false);

  const fileInputRef = useRef(null);

  const loadStats = useCallback(
    async (silent = false) => {
      if (!silent) setStatsLoading(true);
      setStatsError("");
      try {
        const data = await api.get("/api/admin/database/stats");
        setStats(data.stats);
      } catch (err) {
        setStatsError(err.message || t("common.error", {}, "Impossible de charger les statistiques de la base"));
      } finally {
        setStatsLoading(false);
      }
    },
    [t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch
    loadStats();
  }, [loadStats]);

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await fetch("/api/admin/database/export", { credentials: "same-origin" });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || `Erreur serveur ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `blackhousse-database-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      notify.success(t("Admin.database.exportDone", {}, "Sauvegarde téléchargée."));
    } catch (err) {
      notify.fromError(err, t("common.error", {}, "Une erreur est survenue"));
    } finally {
      setExporting(false);
    }
  };

  const clearFile = () => {
    setFile(null);
    setFilePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    setImportError("");
    setImportResult(null);
    if (!selected) {
      clearFile();
      return;
    }
    if (!selected.name.endsWith(".json")) {
      setImportError(t("Admin.database.dropzoneHint", {}, "Veuillez sélectionner un fichier au format .json."));
      clearFile();
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result);
        const dataObj = parsed.data || parsed;
        const counts = {
          categories: Array.isArray(dataObj.categories) ? dataObj.categories.length : 0,
          products: Array.isArray(dataObj.products) ? dataObj.products.length : 0,
          optionGroups: Array.isArray(dataObj.optionGroups) ? dataObj.optionGroups.length : 0,
          options: Array.isArray(dataObj.options) ? dataObj.options.length : 0,
          municipalities: Array.isArray(dataObj.municipalities) ? dataObj.municipalities.length : 0,
          expenses: Array.isArray(dataObj.expenses) ? dataObj.expenses.length : 0,
          orders: Array.isArray(dataObj.orders) ? dataObj.orders.length : 0,
          comptes: Array.isArray(dataObj.comptes) ? dataObj.comptes.length : 0,
        };
        const totalEntries = Object.values(counts).reduce((a, b) => a + b, 0);
        if (totalEntries === 0) {
          setImportError(t("Admin.database.noCollections", {}, "Le fichier JSON ne contient aucune collection reconnue (produits, catégories, commandes...)."));
          clearFile();
          return;
        }
        setFile(selected);
        setFilePreview({
          name: selected.name,
          sizeKb: Math.round(selected.size / 1024),
          counts,
          totalEntries,
          parsedPayload: parsed,
          exportedAt: parsed?.meta?.exportedAt ? formatDate(parsed.meta.exportedAt) : null,
        });
      } catch (err) {
        setImportError(err.message || t("common.error", {}, "Fichier JSON invalide ou corrompu"));
        clearFile();
      }
    };
    reader.onerror = () => setImportError(t("common.error", {}, "Erreur lors de la lecture du fichier."));
    reader.readAsText(selected);
  };

  /** Throws on failure so the ConfirmDialog stays open (replace mode). */
  const executeImport = async () => {
    if (!filePreview?.parsedPayload || importing) return;
    setImporting(true);
    setImportError("");
    setImportResult(null);
    try {
      const res = await api.post("/api/admin/database/import", {
        mode: importMode,
        data: filePreview.parsedPayload.data || filePreview.parsedPayload,
      });
      setImportResult(res);
      clearFile();
      notify.success(res?.message || t("Admin.database.importDone", {}, "Importation terminée."));
      await loadStats(true);
    } catch (err) {
      setImportError(err.message || t("common.error", {}, "Erreur lors de l'importation de la base de données."));
      throw err;
    } finally {
      setImporting(false);
    }
  };

  const handleImportClick = () => {
    if (importMode === "replace") setConfirmReplace(true);
    else executeImport().catch(() => {});
  };

  const tiles = stats
    ? [
        { icon: UtensilsCrossed, label: t("Admin.database.productsCount", {}, "Produits"), value: stats.products },
        { icon: Layers, label: t("Admin.database.categoriesCount", {}, "Catégories"), value: stats.categories },
        { icon: Sliders, label: t("Admin.database.optionGroupsCount", {}, "Groupes Opt."), value: stats.optionGroups },
        { icon: Sliders, label: t("Admin.database.optionsCount", {}, "Options"), value: stats.options },
        { icon: Truck, label: t("Admin.database.municipalitiesCount", {}, "Communes"), value: stats.municipalities },
        { icon: Receipt, label: t("Admin.database.expensesCount", {}, "Dépenses"), value: stats.expenses },
        { icon: ShoppingBag, label: t("Admin.database.ordersCount", {}, "Commandes"), value: stats.orders },
        ...(stats.comptes != null ? [{ icon: ShieldCheck, label: t("Admin.database.comptesCount", {}, "Comptes"), value: stats.comptes }] : []),
      ]
    : [];

  const headerActions = (
    <>
      <Button type="button" onClick={handleExport} disabled={exporting}>
        {exporting ? <Loader2 className="animate-spin" /> : <Download />}
        {exporting ? t("Admin.database.generatingFile", {}, "Génération du fichier...") : t("Admin.database.exportShort", {}, "Exporter (JSON)")}
      </Button>
      <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => loadStats()} disabled={statsLoading}>
        <RefreshCw className={statsLoading ? "animate-spin" : ""} />
      </IconButton>
    </>
  );
  const title = t("Admin.database.title", {}, "Sauvegarde de la base");
  const description = t("Admin.database.subtitle", {}, "Sauvegarde complète au format JSON");

  return (
    <PageShell id={embedded ? "backup" : undefined}>
      {embedded ? (
        <SectionTitle
          title={
            <span className="flex items-center gap-2">
              <Database className="size-4 text-brand-600" aria-hidden="true" />
              {title}
            </span>
          }
          description={description}
          actions={headerActions}
        />
      ) : (
        <PageHeader icon={Database} title={title} description={description} actions={headerActions} />
      )}

      {statsError && <ErrorState message={statsError} onRetry={() => loadStats()} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {statsLoading && !stats
          ? Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[66px] rounded-xl bg-gray-200/70" />)
          : tiles.map((tile) => <CountTile key={tile.label} {...tile} />)}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Export */}
        <Surface className="flex flex-col gap-4 p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <Download className="size-4 text-brand-600" aria-hidden="true" />
                {t("Admin.database.exportTitle", {}, "Exporter la base de données")}
              </span>
            }
            description={t(
              "Admin.database.exportFullDesc",
              {},
              "Générez un fichier JSON contenant l'intégralité de vos tables : produits, catégories, options, communes, dépenses et historique des commandes."
            )}
          />
          <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50/60 p-4 text-xs text-gray-600">
            <p className="flex items-center gap-1.5 font-medium text-gray-900">
              <FileJson className="size-4 text-brand-600" aria-hidden="true" /> {t("Admin.database.formatStandard", {}, "Format de sauvegarde standard :")}
            </p>
            <ul className="list-inside list-disc space-y-1 ps-1">
              <li>{t("Admin.database.formatPoints.0", {}, "Compatible avec la fonction d'importation de cette application.")}</li>
              <li>{t("Admin.database.formatPoints.1", {}, "Horodaté avec métadonnées d'intégrité et compteurs vérifiés.")}</li>
              <li>{t("Admin.database.formatPoints.2", {}, "Préserve tous les identifiants, relations de catalogue et historiques.")}</li>
            </ul>
          </div>
          <Button type="button" className="mt-auto w-full" onClick={handleExport} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />}
            {exporting ? t("Admin.database.generatingFile", {}, "Génération du fichier...") : t("Admin.database.downloadBackup", {}, "Télécharger la sauvegarde JSON")}
          </Button>
        </Surface>

        {/* Import */}
        <Surface className="flex flex-col gap-4 p-5">
          <SectionTitle
            title={
              <span className="flex items-center gap-2">
                <Upload className="size-4 text-brand-600" aria-hidden="true" />
                {t("Admin.database.restoreTitle", {}, "Restaurer / importer un fichier JSON")}
              </span>
            }
            description={t("Admin.database.restoreSubtitle", {}, "Importez des données depuis une sauvegarde")}
          />

          <label
            htmlFor="db-file-input"
            className="group flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 p-6 text-center transition hover:border-brand-400 hover:bg-brand-50/40 focus-within:border-brand-500"
          >
            <FileJson className="mb-2 size-8 text-gray-400 transition group-hover:text-brand-600" aria-hidden="true" />
            <span className="text-sm font-medium text-gray-700">
              {file ? file.name : t("Admin.database.dropzoneTitle", {}, "Cliquez pour sélectionner un fichier JSON")}
            </span>
            <span className="mt-1 text-xs text-gray-400">{t("Admin.database.dropzoneHint", {}, "Format .json uniquement (ex: blackhousse-database-backup.json)")}</span>
            <input id="db-file-input" ref={fileInputRef} type="file" accept=".json,application/json" onChange={handleFileChange} className="sr-only" />
          </label>

          <FormAlert message={importError} />

          {filePreview && (
            <div className="space-y-3 rounded-xl border border-gray-200 p-4">
              <div className="flex items-start justify-between gap-2 text-xs">
                <span className="flex min-w-0 items-center gap-1.5 font-medium text-gray-900">
                  <FileCheck className="size-4 flex-none text-emerald-600" aria-hidden="true" />
                  <span className="truncate">
                    {filePreview.name} ({filePreview.sizeKb} Ko)
                  </span>
                </span>
                <IconButton variant="ghost" className="size-7" label={t("common.remove", {}, "Retirer")} onClick={clearFile}>
                  <X />
                </IconButton>
              </div>
              {filePreview.exportedAt && (
                <p className="text-xs text-gray-500">{t("Admin.database.savedAt", { date: filePreview.exportedAt }, `Sauvegardé le ${filePreview.exportedAt}`)}</p>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                {[
                  [t("Admin.database.productsCount", {}, "Produits"), filePreview.counts.products],
                  [t("Admin.database.categoriesCount", {}, "Catégories"), filePreview.counts.categories],
                  [t("Admin.database.expensesCount", {}, "Dépenses"), filePreview.counts.expenses],
                  [t("Admin.database.ordersCount", {}, "Commandes"), filePreview.counts.orders],
                  [t("Admin.database.comptesCount", {}, "Comptes"), filePreview.counts.comptes ?? 0],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-gray-50 p-2 text-center">
                    <p className="text-gray-500">{label}</p>
                    <p className="font-semibold tabular-nums text-gray-900">{value}</p>
                  </div>
                ))}
              </div>

              <fieldset className="space-y-2 border-t border-gray-100 pt-3">
                <legend className="mb-2 text-xs font-medium text-gray-900">{t("Admin.database.importModeTitle", {}, "Mode d'importation :")}</legend>
                <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  {[
                    {
                      value: "merge",
                      title: t("Admin.database.modeMergeTitle", {}, "Fusionner (recommandé)"),
                      desc: t("Admin.database.modeMergeDesc", {}, "Ajoute et met à jour sans supprimer les données existantes."),
                      danger: false,
                    },
                    {
                      value: "replace",
                      title: t("Admin.database.modeReplaceTitle", {}, "Remplacement complet"),
                      desc: t("Admin.database.modeReplaceDesc", {}, "Réinitialise et remplace par le contenu exact du fichier."),
                      danger: true,
                    },
                  ].map((m) => {
                    const active = importMode === m.value;
                    return (
                      <label
                        key={m.value}
                        className={cn(
                          "flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors",
                          active ? (m.danger ? "border-red-400 bg-red-50" : "border-brand-400 bg-brand-50") : "border-gray-200 hover:bg-gray-50"
                        )}
                      >
                        <input
                          type="radio"
                          name="import-mode"
                          value={m.value}
                          checked={active}
                          onChange={() => setImportMode(m.value)}
                          className={cn("mt-0.5", m.danger ? "accent-red-600" : "accent-[var(--brand-600)]")}
                        />
                        <span>
                          <span className={cn("block font-medium", m.danger ? "text-red-700" : "text-gray-900")}>{m.title}</span>
                          <span className="block text-[11px] text-gray-500">{m.desc}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          )}

          {importResult && (
            <div role="status" className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
              <p className="flex items-center gap-2 text-sm font-medium">
                <CheckCircle2 className="size-4 flex-none text-emerald-600" aria-hidden="true" />
                {importResult.message || t("common.success", {}, "Opération réussie")}
              </p>
              {importResult.counts && (
                <p className="text-emerald-800">
                  {importResult.counts.products} {t("Admin.database.productsCount", {}, "produits")}, {importResult.counts.categories}{" "}
                  {t("Admin.database.categoriesCount", {}, "catégories")}, {importResult.counts.expenses} {t("Admin.database.expensesCount", {}, "dépenses")},{" "}
                  {importResult.counts.orders} {t("Admin.database.ordersCount", {}, "commandes")}.
                </p>
              )}
              <p className="text-emerald-700">{t("Admin.database.resyncSuccess", {}, "Séquences ID et clés primaires resynchronisées avec succès.")}</p>
            </div>
          )}

          <Button
            type="button"
            className="mt-auto w-full"
            variant={importMode === "replace" ? "destructive" : "default"}
            onClick={handleImportClick}
            disabled={!filePreview || importing}
          >
            {importing ? <Loader2 className="animate-spin" /> : <Upload />}
            {importing
              ? t("Admin.database.importing", {}, "Traitement et insertion en cours...")
              : importMode === "replace"
              ? t("Admin.database.importButtonReplace", {}, "Remplacer la base par ce fichier")
              : t("Admin.database.importButtonMerge", {}, "Lancer l'importation (fusionner)")}
          </Button>
        </Surface>
      </div>

      <ConfirmDialog
        open={confirmReplace}
        onOpenChange={setConfirmReplace}
        title={t("Admin.database.replaceWarningTitle", {}, "Remplacement complet de la base")}
        description={t(
          "Admin.database.replaceWarningDesc",
          { file: filePreview?.name },
          `Le mode « Remplacement complet » va vider toutes les collections existantes (produits, options, catégories, dépenses, commandes) pour les remplacer par celles présentes dans le fichier ${filePreview?.name}.`
        )}
        confirmLabel={t("Admin.database.confirmReplace", {}, "Confirmer et écraser la base")}
        pendingLabel={t("Admin.database.importing", {}, "Traitement et insertion en cours...")}
        onConfirm={executeImport}
      >
        <p className="text-xs text-gray-500">
          {t("Admin.database.replaceWarningTip", {}, "Il est recommandé de télécharger une sauvegarde de précaution avant de continuer.")}
        </p>
      </ConfirmDialog>
    </PageShell>
  );
}
