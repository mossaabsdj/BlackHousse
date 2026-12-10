"use client";

import { Check, Languages, Palette, Settings, Bell } from "lucide-react";
import { useI18n, SUPPORTED_LOCALES, LOCALE_META } from "@/lib/i18n/I18nContext";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PageHeader, PageShell, Surface, SectionTitle, notify, useAdminTheme, ADMIN_THEMES } from "./kit";
import { Badge, Toggle } from "./Ui";
import AdminNotificationToggle from "./AdminNotificationToggle";
import DatabaseBackupPanel from "./DatabaseBackupPanel";

const SCALE = [
  [50, "bg-brand-50"],
  [100, "bg-brand-100"],
  [200, "bg-brand-200"],
  [300, "bg-brand-300"],
  [400, "bg-brand-400"],
  [500, "bg-brand-500"],
  [600, "bg-brand-600"],
  [700, "bg-brand-700"],
  [800, "bg-brand-800"],
  [900, "bg-brand-900"],
];

export default function SettingsPanel() {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useAdminTheme();

  const themeLabel = (th) => t(`Admin.settings.themes.${th.id}`, {}, th.defaultLabel);

  const chooseTheme = (th) => {
    if (th.id === theme) return;
    setTheme(th.id);
    notify.success(t("Admin.settings.themeSaved", { name: themeLabel(th) }, `Thème « ${themeLabel(th)} » appliqué.`));
  };

  return (
    <PageShell>
      <PageHeader
        icon={Settings}
        title={t("Admin.settings.title", {}, "Paramètres")}
        description={t("Admin.settings.subtitle", {}, "Personnalisez l'apparence et les préférences de l'administration sur cet appareil.")}
      />

      {/* Appearance */}
      <Surface className="p-5 space-y-5">
        <SectionTitle
          title={
            <span className="flex items-center gap-2">
              <Palette className="size-4 text-brand-600" aria-hidden="true" />
              {t("Admin.settings.appearance", {}, "Apparence")}
            </span>
          }
          description={t("Admin.settings.appearanceDesc", {}, "Couleur principale utilisée pour les boutons, badges, graphiques, focus et le menu latéral. Mémorisée sur cet appareil.")}
        />

        <div role="radiogroup" aria-label={t("Admin.settings.primaryColor", {}, "Couleur principale")} className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
          {ADMIN_THEMES.map((th) => {
            const active = th.id === theme;
            return (
              <button
                key={th.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => chooseTheme(th)}
                className={cn(
                  "group flex flex-col items-center gap-2 rounded-xl border p-3 text-sm transition-colors",
                  active ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                )}
              >
                <span
                  className="flex size-10 items-center justify-center rounded-full shadow-inner ring-4 ring-white"
                  style={{ backgroundColor: th.swatch }}
                  aria-hidden="true"
                >
                  {active && <Check className="size-5 text-white" />}
                </span>
                <span className={cn("font-medium", active ? "text-gray-900" : "text-gray-600")}>{themeLabel(th)}</span>
              </button>
            );
          })}
        </div>

        {/* Live preview of the selected theme */}
        <div className="space-y-4 rounded-xl border border-dashed border-gray-200 bg-gray-50/60 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t("Admin.settings.preview", {}, "Aperçu")}</p>
          {/* The 10-step scale of the current theme */}
          <div className="grid grid-cols-10 overflow-hidden rounded-xl ring-1 ring-black/5" aria-hidden="true">
            {SCALE.map(([step, cls]) => (
              <div key={step} className={cn("flex h-12 items-end p-1.5 text-[10px] font-semibold", cls, step >= 500 ? "text-white" : "text-brand-900")}>
                {step}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button">{t("Admin.settings.previewPrimary", {}, "Action principale")}</Button>
            <Button type="button" variant="outline">{t("Admin.settings.previewSecondary", {}, "Secondaire")}</Button>
            <Button type="button" variant="destructive">{t("common.delete", {}, "Supprimer")}</Button>
            <Badge tone="brand">{t("Admin.settings.previewBadge", {}, "Nouveau")}</Badge>
            <Badge tone="success">{t("common.active", {}, "Actif")}</Badge>
            <Toggle checked onChange={() => {}} label={t("Admin.settings.preview", {}, "Aperçu")} />
            <span className="text-sm font-medium text-brand-700 underline underline-offset-4">{t("Admin.settings.previewLink", {}, "Lien")}</span>
            <span className="h-2 w-28 overflow-hidden rounded-full bg-gray-200">
              <span className="block h-full w-2/3 rounded-full bg-brand-500" />
            </span>
          </div>
        </div>
      </Surface>

      {/* Language */}
      <Surface className="p-5 space-y-4">
        <SectionTitle
          title={
            <span className="flex items-center gap-2">
              <Languages className="size-4 text-brand-600" aria-hidden="true" />
              {t("Admin.settings.language", {}, "Langue")}
            </span>
          }
          description={t("Admin.settings.languageDesc", {}, "Langue de l'interface d'administration et des tickets.")}
        />
        <div role="radiogroup" aria-label={t("Admin.settings.language", {}, "Langue")} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {SUPPORTED_LOCALES.map((code) => {
            const meta = LOCALE_META[code];
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setLocale(code)}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start text-sm transition-colors",
                  active ? "border-brand-400 bg-brand-50 text-brand-800" : "border-gray-200 text-gray-700 hover:bg-gray-50"
                )}
              >
                <span className="flex items-center gap-3">
                  <span className="text-lg" aria-hidden="true">{meta.flag}</span>
                  <span className="font-medium">{meta.nativeName}</span>
                </span>
                {active && <Check className="size-4" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </Surface>

      {/* Notifications */}
      <Surface className="p-5">
        <SectionTitle
          title={
            <span className="flex items-center gap-2">
              <Bell className="size-4 text-brand-600" aria-hidden="true" />
              {t("Admin.notifications.manageTitle", {}, "Notifications de commandes")}
            </span>
          }
          description={t("Admin.notifications.manageSubtitle", {}, "Alertes instantanées en cas de nouvelle commande")}
          actions={<AdminNotificationToggle />}
        />
      </Surface>

      {/* Database backup (export / import JSON) */}
      <div className="scroll-mt-6 border-t border-gray-200/80 pt-5">
        <DatabaseBackupPanel embedded />
      </div>
    </PageShell>
  );
}
