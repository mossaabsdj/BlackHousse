"use client";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { signOut } from "next-auth/react";
import {
  ShoppingBag,
  History,
  TrendingUp,
  Receipt,
  UtensilsCrossed,
  Sliders,
  Layers,
  Truck,
  ExternalLink,
  ShieldCheck,
  LogOut,
  MessageSquareQuote,
  Settings,
  Loader2,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";
import { useI18n, LOCALE_META, SUPPORTED_LOCALES } from "@/lib/i18n/I18nContext";
import { usePushNotifications } from "@/lib/Firebase";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { api } from "./adminApi";
import { AdminThemeProvider, AdminToaster, Surface } from "./kit";
import OrdersPanel from "./Orderspanel";
import OrdersHistoryPanel from "./OrdersHistoryPanel";
import FinancePanel from "./FinancePanel";
import ExpensesPanel from "./ExpensesPanel";
import ProductsPanel from "./Productspanel";
import OptionGroupsPanel from "./Optiongroupspanel";
import SimplePanel from "./Simplepanel";
import FeedbackPanel from "./FeedbackPanel";
import SettingsPanel from "./SettingsPanel";

const NAV_GROUPS_CONFIG = [
  {
    key: "sales",
    defaultTitle: "Commandes & Ventes",
    items: [
      { id: "orders", key: "orders", defaultLabel: "Commandes en cours", icon: ShoppingBag },
      { id: "history", key: "history", defaultLabel: "Historique", icon: History },
      { id: "feedback", key: "feedback", defaultLabel: "Avis & Commentaires", icon: MessageSquareQuote },
    ],
  },
  {
    key: "finance",
    defaultTitle: "Comptabilité",
    items: [
      { id: "finance", key: "finance", defaultLabel: "Finances & Bilan", icon: TrendingUp },
      { id: "expenses", key: "expenses", defaultLabel: "Registre Dépenses", icon: Receipt },
    ],
  },
  {
    key: "menu",
    defaultTitle: "Menu & Restaurant",
    items: [
      { id: "products", key: "products", defaultLabel: "Produits", icon: UtensilsCrossed },
      { id: "options", key: "options", defaultLabel: "Options & Suppléments", icon: Sliders },
      { id: "categories", key: "categories", defaultLabel: "Catégories", icon: Layers },
      { id: "municipalities", key: "municipalities", defaultLabel: "Municipalités & Frais", icon: Truck },
    ],
  },
  {
    key: "system",
    defaultTitle: "Système & Données",
    items: [
      { id: "settings", key: "settings", defaultLabel: "Paramètres", icon: Settings },
    ],
  },
];

const KNOWN_TABS = NAV_GROUPS_CONFIG.flatMap((g) => g.items.map((i) => i.id));
const SIDEBAR_KEY = "blackhousse:adminSidebarOpen";
const GROUPS_KEY = "blackhousse:adminNavGroupsClosed";

function Categories() {
  const { t } = useI18n();
  return (
    <SimplePanel
      icon={Layers}
      title={t("Admin.simple.categoriesTitle", {}, "Catégories")}
      description={t("Admin.simple.categoriesSubtitle", {}, "Organisez le menu en sections. L'ordre d'affichage définit leur position sur le site.")}
      url="/api/admin/categories"
      addLabel={t("Admin.simple.addCategory", {}, "Ajouter une catégorie")}
      entityLabel={t("Admin.simple.category", {}, "Catégorie")}
      blank={{ sortOrder: "0" }}
      columns={[
        { key: "name", label: t("Admin.simple.name", {}, "Nom"), sortable: true },
        { key: "productCount", label: t("Admin.nav.products", {}, "Produits"), align: "end", sortable: true },
        { key: "sortOrder", label: t("Admin.simple.sortOrder", {}, "Ordre"), align: "end", sortable: true, hideBelow: "sm" },
      ]}
      fields={[
        { key: "name", label: t("Admin.simple.name", {}, "Nom"), type: "text", required: true, maxLength: 80 },
        { key: "sortOrder", label: t("Admin.simple.sortOrder", {}, "Ordre d'affichage"), type: "int", optional: true, hint: t("Admin.simple.sortOrderHint", {}, "Plus petit = affiché en premier") },
        { key: "isActive", label: t("Admin.simple.active", {}, "Visible sur le menu"), type: "switch" },
      ]}
      describeDelete={(c) => t("Admin.simple.deleteCategoryDesc", { name: c.name }, `Supprimer la catégorie « ${c.name} » ?`)}
    />
  );
}

function Municipalities() {
  const { t, formatPrice } = useI18n();
  return (
    <SimplePanel
      icon={Truck}
      title={t("Admin.simple.municipalitiesTitle", {}, "Municipalités de livraison")}
      description={t("Admin.simple.municipalitiesSubtitle", {}, "Zones desservies et frais de livraison appliqués aux commandes.")}
      url="/api/admin/municipalities"
      addLabel={t("Admin.simple.addMunicipality", {}, "Ajouter une municipalité")}
      entityLabel={t("Admin.simple.municipality", {}, "Municipalité")}
      blank={{ sortOrder: "0", deliveryFee: "" }}
      columns={[
        { key: "name", label: t("Admin.simple.name", {}, "Municipalité"), sortable: true },
        {
          key: "deliveryFee",
          label: t("Admin.simple.deliveryFee", {}, "Frais de livraison"),
          align: "end",
          sortable: true,
          render: (m) =>
            m.deliveryFee == null ? (
              <span className="text-gray-400">{t("Admin.simple.undefinedFee", {}, "non défini")}</span>
            ) : m.deliveryFee === 0 ? (
              <span className="font-medium text-emerald-700">{t("common.free", {}, "Gratuit")}</span>
            ) : (
              <span className="font-medium text-gray-900">{formatPrice(m.deliveryFee)}</span>
            ),
        },
        { key: "orderCount", label: t("Admin.nav.orders", {}, "Commandes"), align: "end", sortable: true, hideBelow: "sm" },
      ]}
      fields={[
        { key: "name", label: t("Admin.simple.name", {}, "Nom de la municipalité"), type: "text", required: true, maxLength: 80 },
        {
          key: "deliveryFee",
          label: t("Admin.simple.deliveryFee", {}, "Frais de livraison (DA)"),
          type: "int",
          nullable: true,
          optional: true,
          hint: t("Admin.simple.deliveryFeeHint", {}, "Vide = aucun frais configuré · 0 = livraison gratuite"),
        },
        { key: "sortOrder", label: t("Admin.simple.sortOrder", {}, "Ordre d'affichage"), type: "int", optional: true },
        { key: "isActive", label: t("Admin.simple.active", {}, "Livraison active"), type: "switch" },
      ]}
      describeDelete={(m) => t("Admin.simple.deleteMunicipalityDesc", { name: m.name }, `Supprimer « ${m.name} » ? Les anciennes commandes gardent leur copie du nom.`)}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Sidebar                                                             */
/* ------------------------------------------------------------------ */
function useOpenGroups() {
  // Which nav families are expanded (persisted). Unknown keys default to open.
  const [closed, setClosed] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = JSON.parse(localStorage.getItem(GROUPS_KEY) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const toggle = useCallback((key) => {
    setClosed((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  return [closed, toggle];
}

/** Footer icon button of the sidebar (tooltip + accessible name). */
function FooterButton({ label, tooltipSide, className, children, ...props }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className={
            "flex h-11 w-full items-center justify-center rounded-xl text-white transition group-data-[collapsible=icon]:size-12 " +
            (className || "bg-white/15 hover:bg-white/25")
          }
          {...props}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide}>{label}</TooltipContent>
    </Tooltip>
  );
}

function AdminSidebar({ navGroups, tab, onNavigate, me, side, isRTL }) {
  const { t, locale, setLocale } = useI18n();
  const { isMobile, setOpenMobile, state, toggleSidebar } = useSidebar();
  const [closedGroups, toggleGroup] = useOpenGroups();
  const collapsed = state === "collapsed" && !isMobile;
  const initials = me?.email?.slice(0, 2).toUpperCase() || "AD";
  const tooltipSide = isRTL ? "left" : "right";
  const footerTipSide = collapsed ? tooltipSide : "top";
  const toggleLabel = collapsed ? t("Admin.expandSidebar", {}, "Agrandir le menu") : t("Admin.collapseSidebar", {}, "Réduire le menu");
  const currentLocale = LOCALE_META[locale] || LOCALE_META.fr;

  const go = (id) => {
    onNavigate(id);
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar side={side} collapsible="icon" className="border-0 shadow-xl shadow-black/15">
      {/* Brand + collapse toggle */}
      <SidebarHeader className="border-b border-white/15 px-4 py-5 group-data-[collapsible=icon]:px-0">
        <div className="flex items-center gap-3 group-data-[collapsible=icon]:justify-center">
          <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 group-data-[collapsible=icon]:hidden">
            <Image src="/images/logo.png" width={28} height={28} alt="BlackHousse" className="object-contain" />
          </span>
          <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-lg font-extrabold leading-tight tracking-tight text-white">BlackHousse</p>
            <p className="truncate text-xs text-white/70">{t("Admin.dashboardTitle", {}, "Administration")}</p>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleSidebar}
                aria-label={isMobile ? t("common.close", {}, "Fermer") : toggleLabel}
                className="flex size-11 flex-none items-center justify-center rounded-xl border-2 border-white/70 text-white transition hover:bg-white/15"
              >
                {isMobile ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide}>{t("Admin.toggleSidebar", {}, "Afficher / masquer le menu (Ctrl+B)")}</TooltipContent>
          </Tooltip>
        </div>
      </SidebarHeader>

      {/* Navigation: one collapsible section per family (icons only when the sidebar is collapsed) */}
      <SidebarContent className="gap-0 px-2 py-3 group-data-[collapsible=icon]:px-0">
        {navGroups.map((group, index) => {
          const open = collapsed || !closedGroups.includes(group.key);
          const hasActive = group.items.some((i) => i.id === tab);
          const panelId = `admin-nav-${group.key}`;
          return (
            <SidebarGroup key={group.key} className="py-1 group-data-[collapsible=icon]:py-0.5">
              {index > 0 && <div className="mx-auto my-1.5 hidden h-px w-8 bg-white/20 group-data-[collapsible=icon]:block" aria-hidden="true" />}
              <button
                type="button"
                onClick={() => toggleGroup(group.key)}
                aria-expanded={open}
                aria-controls={panelId}
                className="flex h-8 w-full items-center gap-2 rounded-lg px-3 text-[11px] font-bold uppercase tracking-widest text-white/60 transition hover:bg-white/10 hover:text-white group-data-[collapsible=icon]:hidden"
              >
                <span className="min-w-0 flex-1 truncate text-start">{group.title}</span>
                {!open && hasActive && <span className="size-1.5 rounded-full bg-white" aria-hidden="true" />}
                <ChevronDown className={"size-4 flex-none transition-transform duration-200 " + (open ? "" : (isRTL ? "rotate-90" : "-rotate-90"))} aria-hidden="true" />
              </button>
              <div
                id={panelId}
                className={"grid transition-[grid-template-rows,opacity] duration-200 ease-out " + (open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
                inert={open ? undefined : true}
              >
                <div className="min-h-0 overflow-hidden">
                  <SidebarGroupContent className="pt-1">
                    <SidebarMenu className="gap-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = tab === item.id;
                        return (
                          <SidebarMenuItem key={item.id}>
                            <SidebarMenuButton
                              isActive={active}
                              onClick={() => go(item.id)}
                              tooltip={{ children: item.label, side: tooltipSide }}
                              aria-current={active ? "page" : undefined}
                              className={
                                "relative h-11 gap-3 rounded-xl px-3.5 text-start text-[15px] font-semibold text-white/85 " +
                                "hover:bg-white/10 hover:text-white active:bg-white/15 active:text-white " +
                                "data-[active=true]:bg-gradient-to-r data-[active=true]:from-brand-400 data-[active=true]:to-brand-500 " +
                                "data-[active=true]:font-bold data-[active=true]:text-white data-[active=true]:shadow-lg data-[active=true]:shadow-black/15 " +
                                "data-[active=true]:hover:text-white rtl:data-[active=true]:bg-gradient-to-l " +
                                "before:absolute before:inset-y-2 before:start-0 before:w-1 before:rounded-e-full before:bg-white before:opacity-0 data-[active=true]:before:opacity-100 " +
                                "group-data-[collapsible=icon]:before:hidden"
                              }
                            >
                              <Icon />
                              <span className="group-data-[collapsible=icon]:hidden">{item.label}</span>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </div>
              </div>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      {/* Account + Settings / Backup / Language / Logout */}
      <SidebarFooter className="gap-3 border-t border-white/15 p-4 group-data-[collapsible=icon]:px-0">
        <div className="flex items-center gap-3 group-data-[collapsible=icon]:hidden">
          <span className="flex size-9 flex-none items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white ring-1 ring-white/25">
            {initials}
          </span>
          <span className="grid min-w-0 flex-1 leading-tight">
            <span className="truncate text-xs font-semibold text-white">{me?.email}</span>
            <span className="flex items-center gap-1 text-[11px] text-white/65">
              <ShieldCheck className="size-3" aria-hidden="true" />
              {t("Admin.roleAdmin", {}, "Administrateur")}
            </span>
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                href="/"
                aria-label={t("Admin.viewSite", {}, "Voir le site")}
                className="flex size-8 flex-none items-center justify-center rounded-lg text-white/70 transition hover:bg-white/15 hover:text-white"
              >
                <ExternalLink className="size-4" />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="top">{t("Admin.viewSite", {}, "Voir le site")}</TooltipContent>
          </Tooltip>
        </div>
        <div className="grid grid-cols-3 gap-2 group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:grid-cols-1">
          <FooterButton
            label={t("Admin.nav.settings", {}, "Paramètres")}
            tooltipSide={footerTipSide}
            onClick={() => go("settings")}
            aria-current={tab === "settings" ? "page" : undefined}
            className={tab === "settings" ? "bg-white/30" : undefined}
          >
            <Settings className="size-5" />
          </FooterButton>
          <DropdownMenu dir={isRTL ? "rtl" : "ltr"}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={t("Admin.settings.language", {}, "Langue")}
                    className="flex h-11 w-full items-center justify-center gap-1 rounded-xl bg-white/15 text-white transition hover:bg-white/25 data-[state=open]:bg-white/30 group-data-[collapsible=icon]:size-12"
                  >
                    <span className="text-base leading-none" aria-hidden="true">{currentLocale.flag}</span>
                    <span className="text-[11px] font-bold uppercase group-data-[collapsible=icon]:hidden">{locale}</span>
                  </button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side={footerTipSide}>{t("Admin.settings.language", {}, "Langue")}</TooltipContent>
            </Tooltip>
            <DropdownMenuContent side={collapsed ? tooltipSide : "top"} align={collapsed ? "end" : "center"} sideOffset={8} className="min-w-44 rounded-xl">
              <DropdownMenuLabel className="text-xs font-medium text-gray-500">{t("Admin.settings.language", {}, "Langue")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={locale} onValueChange={setLocale}>
                {SUPPORTED_LOCALES.map((code) => (
                  <DropdownMenuRadioItem key={code} value={code} className="cursor-pointer gap-2">
                    <span aria-hidden="true">{LOCALE_META[code].flag}</span>
                    {LOCALE_META[code].nativeName}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <FooterButton
            label={t("Admin.logout", {}, "Se déconnecter")}
            tooltipSide={footerTipSide}
            onClick={() => signOut({ callbackUrl: "/Login" })}
            className="bg-red-600/85 shadow-sm hover:bg-red-600"
          >
            <LogOut className="size-5 rtl:-scale-x-100" />
          </FooterButton>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

/** Keeps the admin push registration alive (foreground listener + token rotation) on every tab. */
function AdminPushKeepAlive() {
  usePushNotifications({ role: "ADMIN" });
  return null;
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */
function Dashboard() {
  const { t, isRTL } = useI18n();
  const [gate, setGate] = useState({ status: "loading" });
  const [tab, setTabState] = useState("orders");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Restore the desktop sidebar state (expanded / icons only)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore persisted UI preference
      if (saved != null) setSidebarOpen(saved === "1");
    } catch {}
  }, []);
  const changeSidebar = useCallback((open) => {
    setSidebarOpen(open);
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? "1" : "0");
    } catch {}
  }, []);

  // Deep link from push notifications: /Admin?tab=orders&ref=...
  useEffect(() => {
    try {
      const wanted = new URLSearchParams(window.location.search).get("tab");
      const target = wanted === "database" ? "settings" : wanted; // the backup now lives in Paramètres
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read URL once on mount
      if (target && KNOWN_TABS.includes(target)) setTabState(target);
      if (wanted === "database") {
        setTimeout(() => document.getElementById("backup")?.scrollIntoView({ block: "start" }), 400);
      }
    } catch {}
  }, []);

  const setTab = useCallback((id) => {
    setTabState(id);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    api
      .get("/api/admin/me")
      .then((me) => setGate({ status: "ok", me }))
      .catch((e) =>
        setGate({
          status: e.status === 401 ? "login" : e.status === 403 ? "forbidden" : "error",
          message: e.message,
        })
      );
  }, []);

  const navGroups = useMemo(
    () =>
      NAV_GROUPS_CONFIG.map((group) => ({
        ...group,
        title: t(`Admin.groups.${group.key}`, {}, group.defaultTitle),
        items: group.items.map((item) => ({
          ...item,
          label: t(`Admin.nav.${item.key}`, {}, item.defaultLabel),
        })),
      })),
    [t]
  );

  const allNavItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);
  const activeItem = allNavItems.find((i) => i.id === tab) || allNavItems[0];

  if (gate.status !== "ok") {
    const text = {
      loading: t("Admin.gateLoading", {}, "Vérification de l'accès..."),
      login: t("Admin.gateLogin", {}, "Vous devez être connecté pour accéder à l'administration."),
      forbidden: t("Admin.gateForbidden", {}, "Accès réservé aux administrateurs."),
      error: gate.message || t("Admin.gateError", {}, "Impossible de vérifier l'accès."),
    }[gate.status];
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
        <Surface className="w-full max-w-md space-y-4 p-8 text-center">
          {gate.status === "loading" && <Loader2 className="mx-auto size-6 animate-spin text-brand-600" aria-hidden="true" />}
          <p className="text-gray-700" role={gate.status === "loading" ? "status" : "alert"}>
            {text}
          </p>
          {gate.status === "login" && (
            <Button asChild>
              <a href="/Login">{t("Auth.signInBtn", {}, "Se connecter")}</a>
            </Button>
          )}
        </Surface>
      </main>
    );
  }

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={changeSidebar}
      className="text-gray-900"
      style={{ "--sidebar-width": "280px", "--sidebar-width-icon": "80px" }}
    >
      <AdminSidebar
        navGroups={navGroups}
        tab={tab}
        onNavigate={setTab}
        me={gate.me}
        side={isRTL ? "right" : "left"}
        isRTL={isRTL}
      />

      <SidebarInset className="admin-page-bg min-w-0">
        {/* Mobile only: open the menu (no top bar) */}
        <SidebarTrigger
          className="fixed top-[calc(0.75rem+env(safe-area-inset-top,0px))] start-3 z-30 size-10 rounded-xl border border-gray-200 bg-white/95 text-gray-700 shadow-md backdrop-blur hover:bg-brand-50 hover:text-brand-700 md:hidden"
          aria-label={t("Admin.expandSidebar", {}, "Agrandir le menu")}
        />
        <AdminPushKeepAlive />

        {/* Page content: the window is the only vertical scroller */}
        <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-16 pb-6 sm:px-6 md:pt-6 lg:px-8">
          {/* Always mounted: the real-time listener (chime, auto-print, auto-confirm)
              must keep running while the admin is on another tab. */}
          <div hidden={tab !== "orders"}>
            <OrdersPanel />
          </div>
          {tab === "history" && <OrdersHistoryPanel />}
          {tab === "feedback" && <FeedbackPanel />}
          {tab === "finance" && <FinancePanel onNavigateToExpenses={() => setTab("expenses")} />}
          {tab === "expenses" && <ExpensesPanel />}
          {tab === "products" && <ProductsPanel />}
          {tab === "options" && <OptionGroupsPanel />}
          {tab === "categories" && <Categories />}
          {tab === "municipalities" && <Municipalities />}
                  {tab === "settings" && <SettingsPanel />}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

export default function AdminDashboard() {
  return (
    <AdminThemeProvider>
      <Dashboard />
      <AdminToaster />
    </AdminThemeProvider>
  );
}
