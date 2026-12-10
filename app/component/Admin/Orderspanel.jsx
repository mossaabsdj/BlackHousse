"use client";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import {
  RefreshCw,
  Search,
  Bell,
  CheckCircle2,
  X,
  Volume2,
  Plus,
  Truck,
  Store,
  Clock,
  Phone,
  MapPin,
  ChefHat,
  PackageCheck,
  ClipboardCheck,
  Printer,
  Undo2,
  SlidersHorizontal,
  EyeOff,
  XCircle,
  Power,
  Loader2,
  ShoppingBag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, formatDate, formatPrice, useList } from "./adminApi";
import { card } from "./Ui";
import {
  PageShell,
  PageHeader,
  SearchInput,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  TablePagination,
  Surface,
  CardsSkeleton,
  notify,
} from "./kit";
import { cn } from "@/lib/utils";
import { useRealtimeAdminOrders } from "@/lib/Firebase";
import { DASHBOARD } from "@/lib/realtime/config";
import { useI18n } from "@/lib/i18n/I18nContext";
import QuickOrderModal from "./QuickOrderModal";
import AvailabilityModal from "./AvailabilityModal";
import {
  printOrderTicket,
  claimPrint,
  releasePrint,
  loadAutoPrint,
  saveAutoPrint,
} from "@/lib/admin/thermalPrint";

const AUTO_CONFIRM_KEY = "blackhousse:autoConfirm";

export function loadAutoConfirm() {
  try {
    return localStorage.getItem(AUTO_CONFIRM_KEY) !== "0"; // activé par défaut
  } catch {
    return true;
  }
}

export function saveAutoConfirm(on) {
  try {
    localStorage.setItem(AUTO_CONFIRM_KEY, on ? "1" : "0");
  } catch {}
}

/* One shared AudioContext for the whole page. Creating one per order leaks them
   (browsers cap the number of live contexts, then the chime goes silent). */
let chimeCtx = null;
function getChimeContext() {
  if (typeof window === "undefined") return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!chimeCtx || chimeCtx.state === "closed") chimeCtx = new AudioContextClass();
  return chimeCtx;
}

/* Browsers only allow audio after a user gesture: unlock the context on the
   first click / key / touch so later chimes can play without interaction. */
function unlockChimeOnFirstGesture() {
  if (typeof window === "undefined") return () => {};
  const unlock = () => {
    const ctx = getChimeContext();
    if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  };
  const events = ["pointerdown", "keydown", "touchstart"];
  events.forEach((e) => window.addEventListener(e, unlock, { passive: true }));
  return () => events.forEach((e) => window.removeEventListener(e, unlock));
}

/** Synthesizes a crisp, two-tone service bell chime (Ding-Dong) using the Web Audio API */
function playOrderChime() {
  try {
    const ctx = getChimeContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const t0 = ctx.currentTime;

    // First tone (E5: ~659.25Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(659.25, t0);
    gain1.gain.setValueAtTime(0.3, t0);
    gain1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(t0);
    osc1.stop(t0 + 0.45);

    // Second tone (A5: 880Hz)
    const t1 = t0 + 0.18;
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, t1);
    gain2.gain.setValueAtTime(0.35, t1);
    gain2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.75);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t1);
    osc2.stop(t1 + 0.75);

    // Harmonic bell shimmer (E6: ~1318.5Hz)
    const osc3 = ctx.createOscillator();
    const gain3 = ctx.createGain();
    osc3.type = "triangle";
    osc3.frequency.setValueAtTime(1318.5, t1);
    gain3.gain.setValueAtTime(0.12, t1);
    gain3.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.9);
    osc3.connect(gain3);
    gain3.connect(ctx.destination);
    osc3.start(t1);
    osc3.stop(t1 + 0.9);
  } catch (err) {
    console.warn("[Orders] Audio notification error:", err);
  }
}

/* ------------------------------------------------------------------ */
/*  Statuts : correspondance avec les valeurs existantes de l'API      */
/*  (ajuste ces alias si tes valeurs de statut sont différentes)       */
/* ------------------------------------------------------------------ */
const ALIASES = {
  confirmed: ["CONFIRMED", "PENDING", "NEW", "RECEIVED"],
  preparing: ["PREPARING", "IN_PREPARATION", "IN_PROGRESS"],
  ready: ["READY", "READY_FOR_PICKUP"],
  delivering: ["OUT_FOR_DELIVERY", "DELIVERING", "IN_DELIVERY", "ON_THE_WAY"],
  pickupDone: ["COMPLETED", "PICKED_UP", "COLLECTED", "DELIVERED"],
  deliveryDone: ["DELIVERED", "COMPLETED"],
  cancelled: ["CANCELLED", "CANCELED"],
};

const CLOSED = [...ALIASES.pickupDone, ...ALIASES.deliveryDone, ...ALIASES.cancelled];
const COMPLETED_STATUSES = [...ALIASES.pickupDone, ...ALIASES.deliveryDone];

const DISMISSED_CANCELLED_KEY = "blackhousse:dismissed_cancelled_orders";

function loadDismissedCancelled() {
  try {
    const raw = sessionStorage.getItem(DISMISSED_CANCELLED_KEY);
    return raw ? new Set(JSON.parse(raw)) : new Set();
  } catch {
    return new Set();
  }
}

function saveDismissedCancelled(set) {
  try {
    sessionStorage.setItem(DISMISSED_CANCELLED_KEY, JSON.stringify([...set]));
  } catch {}
}

const norm = (s) => String(s ?? "").toUpperCase();

/** Retourne la vraie valeur de statut (telle que définie par l'API) pour une étape logique */
function pickStatus(key, list) {
  const aliases = ALIASES[key];
  if (!list || list.length === 0) return aliases[0];
  for (const a of aliases) {
    const hit = list.find((s) => norm(s.value) === a);
    if (hit) return hit.value;
  }
  return null;
}

/** Colonne d'une commande selon son statut */
function columnOf(order) {
  const s = norm(order.status);
  if (ALIASES.ready.includes(s) || ALIASES.delivering.includes(s)) return "ready";
  if (ALIASES.preparing.includes(s)) return "preparing";
  return "confirmed";
}

/** Action principale unique selon le statut et le type de commande */
function getAction(order, list, t) {
  const tr = (k, def) => (t ? t(k, {}, def) : def);
  const s = norm(order.status);
  const isDelivery = order.fulfillment === "delivery";
  const col = columnOf(order);

  // Étape 1 : Si en attente de confirmation, action principale = Confirmer la commande
  if (s === "PENDING" || s === "RECEIVED" || s === "NEW") {
    return { next: "CONFIRMED", label: tr("Admin.orders.actionConfirm", "Confirmer la commande"), icon: ClipboardCheck };
  }

  // Étape 2 : Si confirmée, action = Démarrer la préparation
  if (col === "confirmed")
    return { next: pickStatus("preparing", list) || "PREPARING", label: tr("Admin.orders.actionStartPrep", "Démarrer la préparation"), icon: ChefHat };

  // Étape 3 : Si en préparation, action = Marquer prête (pour livraison ou retrait)
  if (col === "preparing")
    return {
      next: pickStatus("ready", list) || "READY",
      label: isDelivery ? tr("Admin.orders.actionReadyDelivery", "Prête (Attente livraison)") : tr("Admin.orders.actionReadyPickup", "Marquer prête (Retrait)"),
      icon: PackageCheck,
    };

  // Étape 4 : Prête
  if (!isDelivery)
    return { next: pickStatus("pickupDone", list) || "COMPLETED", label: tr("Admin.orders.actionMarkPickedUp", "Marquer récupérée"), icon: CheckCircle2 };

  if (ALIASES.delivering.includes(s))
    return { next: pickStatus("deliveryDone", list) || "COMPLETED", label: tr("Admin.orders.actionConfirmDelivery", "Confirmer la livraison"), icon: CheckCircle2 };

  const start = pickStatus("delivering", list) || "OUT_FOR_DELIVERY";
  if (start) return { next: start, label: tr("Admin.orders.actionStartDelivery", "Démarrer la livraison"), icon: Truck };
  return { next: pickStatus("deliveryDone", list) || "COMPLETED", label: tr("Admin.orders.actionConfirmDelivery", "Confirmer la livraison"), icon: CheckCircle2 };
}

/** Statut de l'étape précédente (null si la commande est déjà à la première étape) */
function getPrev(order, list) {
  const s = norm(order.status);
  const col = columnOf(order);
  if (s === "CONFIRMED") return "PENDING";
  if (col === "preparing") return "CONFIRMED";
  if (col === "ready") {
    if (ALIASES.delivering.includes(s)) return "READY";
    return "PREPARING";
  }
  return null;
}

/** Libellé de l'étape précédente, pour l'infobulle du bouton « Retour » */
function prevLabelOf(order, t) {
  const tr = (k, def) => (t ? t(k, {}, def) : def);
  const s = norm(order.status);
  const col = columnOf(order);
  if (s === "CONFIRMED") return tr("Admin.orders.colConfirmed", "En attente");
  if (col === "preparing") return tr("Admin.orders.colConfirmed", "Confirmée");
  if (col === "ready") return ALIASES.delivering.includes(s) ? tr("Admin.orders.colReady", "Prête") : tr("Admin.orders.colPreparing", "En préparation");
  return "";
}

const DEFAULT_COLUMNS = [
  {
    key: "confirmed",
    title: "À Confirmer / En attente",
    short: "Commandes",
    icon: ClipboardCheck,
    border: "border-brand-200",
    head: "bg-brand-50 text-brand-700 border-brand-200",
    count: "bg-primary text-primary-foreground",
    btn: "bg-primary hover:bg-primary/90 shadow-black/5",
    empty: "Aucune nouvelle commande",
  },
  {
    key: "preparing",
    title: "En préparation",
    short: "Préparation",
    icon: ChefHat,
    border: "border-amber-200",
    head: "bg-amber-50 text-amber-700 border-amber-200",
    count: "bg-amber-500 text-white",
    btn: "bg-amber-500 hover:bg-amber-600 shadow-amber-500/25",
    empty: "Rien en préparation",
  },
  {
    key: "ready",
    title: "Prêt / Livraison",
    short: "Prêt",
    icon: PackageCheck,
    border: "border-emerald-200",
    head: "bg-emerald-50 text-emerald-700 border-emerald-200",
    count: "bg-emerald-500 text-white",
    btn: "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/25",
    empty: "Aucune commande prête",
  },
];

/* ------------------------------ Attente ------------------------------ */
const waitMinutes = (createdAt, now) => {
  const t = new Date(createdAt).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 60000));
};
const formatWait = (m, t) => {
  const minUnit = t ? t("common.minutesShort", {}, "min") : "min";
  const hrUnit = t ? t("common.hoursShort", {}, "h") : "h";
  return m < 1
    ? (t ? t("Admin.orders.justNow", {}, "À l'instant") : "À l'instant")
    : m < 60
    ? `${m} ${minUnit}`
    : `${Math.floor(m / 60)} ${hrUnit} ${String(m % 60).padStart(2, "0")}`;
};
const waitTone = (m) =>
  m >= 30
    ? "bg-red-50 text-red-700 border-red-200"
    : m >= 15
    ? "bg-amber-50 text-amber-700 border-amber-200"
    : "bg-gray-50 text-gray-600 border-gray-200";

/* ------------------------------ Carte ------------------------------ */
function OrderCard({
  order,
  action,
  busy,
  printing,
  canCancel,
  canUndo,
  prevLabel,
  isNew,
  now,
  accent,
  onAdvance,
  onCancel,
  onUndo,
  onPrint,
  onDismiss,
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const isDelivery = order.fulfillment === "delivery";
  const minutes = waitMinutes(order.createdAt, now);
  const items = order.items ?? [];
  const visible = expanded ? items : items.slice(0, 4);
  const hiddenCount = items.length - visible.length;
  const ActionIcon = action?.icon;
  const isCancelled = norm(order.status) === "CANCELLED";

  return (
    <article
      onClick={() => {
        if (isCancelled && onDismiss) onDismiss(order.reference);
      }}
      className={`${card} p-3 space-y-2.5 transition-all ${
        isCancelled
          ? "opacity-65 grayscale hover:grayscale-0 hover:opacity-90 bg-zinc-100/90 dark:bg-zinc-800/80 border-2 border-dashed border-red-300 dark:border-red-900/60 shadow-xs hover:shadow-md cursor-pointer select-none group relative"
          : isNew
          ? "ring-2 ring-brand-400 hover:shadow-md"
          : "hover:shadow-md"
      }`}
      title={isCancelled ? t("Admin.orders.clickToDismissTitle", {}, "Cliquer pour masquer cette commande annulée de la liste") : undefined}
    >
      {/* Bannière commande annulée */}
      {isCancelled && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-400 text-xs font-bold">
          <span className="flex items-center gap-1.5">
            <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 flex-none" />
            {t("Admin.orders.badgeCancelled", {}, "Commande annulée")}
          </span>
          <span className="text-[10px] text-red-500 font-medium group-hover:underline flex items-center gap-1">
            <EyeOff className="w-3.5 h-3.5" />
            {t("Admin.orders.clickToDismiss", {}, "Cliquer pour masquer")}
          </span>
        </div>
      )}

      {/* En-tête : numéro, référence, attente */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {order.dailyNumber != null && (
            <span
              className={`flex items-center justify-center min-w-9 h-9 px-2.5 rounded-xl font-black text-base shadow-sm ${
                isCancelled
                  ? "bg-gray-400 text-primary-foreground"
                  : "bg-primary text-primary-foreground"
              }`}
              title={t("Admin.orders.orderNumberDay", { num: order.dailyNumber }, `Commande numéro ${order.dailyNumber} de la journée`)}
            >
              #{order.dailyNumber}
            </span>
          )}
          <p className="font-bold text-gray-900 dark:text-gray-100 text-sm truncate">{order.customerName}</p>
        </div>
        <span
          title={formatDate(order.createdAt)}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs font-bold whitespace-nowrap ${
            isCancelled ? "bg-gray-100 text-gray-500 border-gray-200" : waitTone(minutes)
          }`}
        >
          <Clock className="w-3 h-3" />
          {formatWait(minutes, t)}
        </span>
      </div>

      {/* Type + client */}
      <div className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
              isDelivery
                ? "bg-blue-50 text-blue-700 border-blue-200"
                : "bg-gray-100 text-gray-700 border-gray-200"
            }`}
          >
            {isDelivery ? <Truck className="w-3 h-3" /> : <Store className="w-3 h-3" />}
            {isDelivery ? t("Admin.orders.delivery", {}, "Livraison") : t("Admin.orders.pickup", {}, "Retrait")}
          </span>

          {isCancelled ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-red-100 text-red-700 border border-red-300">
              <XCircle className="w-3.5 h-3.5 text-red-600" />
              {t("Admin.orders.cancelled", {}, "Annulée")}
            </span>
          ) : (
            <>
              {norm(order.status) === "PENDING" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                  {t("Admin.orders.badgePending", {}, "À confirmer")}
                </span>
              )}

              {norm(order.status) === "CONFIRMED" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-100 text-brand-800 border border-brand-300">
                  {t("Admin.orders.badgeAwaitingPrep", {}, "En attente prépa")}
                </span>
              )}

              {norm(order.status) === "READY" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  {isDelivery ? t("Admin.orders.badgeAwaitingCourier", {}, "Attente livreur") : t("Admin.orders.badgeReadyPickup", {}, "Prête pour retrait")}
                </span>
              )}

              {norm(order.status) === "OUT_FOR_DELIVERY" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                  {t("Admin.orders.badgeInDelivery", {}, "En livraison")}
                </span>
              )}
            </>
          )}

          <a
            href={`tel:${order.customerPhone}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 text-brand-700 font-semibold text-xs ms-auto"
          >
            <Phone className="w-3 h-3" />
            <span dir="ltr">{order.customerPhone}</span>
          </a>
        </div>
       
        {isDelivery && (
          <p className="flex items-start gap-1.5 text-xs text-gray-600">
            <MapPin className="w-3 h-3 mt-0.5 flex-none text-gray-400" />
            <span>
              <span className="font-semibold">{order.municipalityName}</span>
              {order.address ? ` · ${order.address}` : ""}
            </span>
          </p>
        )}
      </div>

      {/* Articles */}
      <ul className="text-sm space-y-1 border-t border-gray-100 pt-2">
        {visible.map((it, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="text-gray-900">
              <span className="font-bold">{it.quantity}×</span> {it.name}
              {it.options?.length > 0 && (
                <span className="block text-xs text-gray-500">{it.options.join(", ")}</span>
              )}
            </span>
            <span className="text-gray-700 whitespace-nowrap text-xs sm:text-sm">{formatPrice(it.total)}</span>
          </li>
        ))}
        {hiddenCount > 0 && (
          <li>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="text-xs font-bold text-brand-700 hover:underline"
            >
              {t("Admin.orders.moreItems", { count: hiddenCount }, `+ ${hiddenCount} autre${hiddenCount > 1 ? "s" : ""} article${hiddenCount > 1 ? "s" : ""}`)}
            </button>
          </li>
        )}
      </ul>

      {order.notes && (
        <p className="text-xs rounded-xl bg-gray-50 border border-gray-200 px-2.5 py-1.5 text-gray-700">
          📝 {order.notes}
        </p>
      )}

      {/* Total */}
      <div className="flex items-center justify-between text-sm border-t border-gray-100 pt-2">
        <span className="text-xs text-gray-500">
          {order.deliveryFee > 0 ? t("Admin.orders.deliveryFee", { fee: formatPrice(order.deliveryFee) }, `Livraison : ${formatPrice(order.deliveryFee)}`) : ""}
        </span>
        <span className="font-extrabold text-gray-900">
          {t("Admin.orders.total", { amount: formatPrice(order.total) }, `Total : ${formatPrice(order.total)}`)}
        </span>
      </div>

      {/* Actions de la carte */}
      {isCancelled ? (
        <div className="flex items-stretch gap-2 pt-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss?.(order.reference);
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black bg-white hover:bg-red-50 text-red-700 border border-red-200 dark:bg-zinc-700 dark:text-red-300 dark:border-red-900 shadow-2xs transition active:scale-[0.98]"
          >
            <EyeOff className="w-4 h-4" />
            {t("Admin.orders.dismissFromList", {}, "Masquer de la liste")}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrint(order);
            }}
            disabled={printing}
            aria-label={t("Admin.orders.print", {}, "Imprimer le ticket")}
            title={t("Admin.orders.print", {}, "Imprimer le ticket")}
            className="px-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
          >
            {printing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
          </button>
        </div>
      ) : (
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            onClick={() => onAdvance(order)}
            disabled={busy || !action.next}
            title={!action.next ? t("Admin.orders.statusUnavailable", {}, "Statut indisponible") : undefined}
            className={`flex-1 inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold shadow-sm transition active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed ${accent}`}
          >
            {busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ActionIcon className="w-4 h-4" />}
            {action.label}
          </button>
          {canUndo && (
            <button
              type="button"
              onClick={() => onUndo(order)}
              disabled={busy}
              aria-label={t("Admin.orders.undoTo", { label: prevLabel }, `Revenir à l'étape précédente : ${prevLabel}`)}
              title={t("Admin.orders.undoTo", { label: prevLabel }, `Revenir à l'étape précédente : ${prevLabel}`)}
              className="px-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
            >
              <Undo2 className="w-4 h-4 rtl-flip" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onPrint(order)}
            disabled={printing}
            aria-label={t("Admin.orders.print", {}, "Imprimer le ticket")}
            title={t("Admin.orders.print", {}, "Imprimer le ticket")}
            className="px-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 transition disabled:opacity-50"
          >
            {printing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
          </button>
          {canCancel && (
            <button
              type="button"
              onClick={() => onCancel(order)}
              disabled={busy}
              aria-label={t("Admin.orders.cancel", {}, "Annuler la commande")}
              title={t("Admin.orders.cancel", {}, "Annuler la commande")}
              className="px-3 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 transition disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export default function OrdersPanel() {
  const { t, isRTL } = useI18n();
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  const [page, setPage] = useState(1);
  // Errors are reported as toasts (shared notification system)
  const setActionError = useCallback((msg) => {
    if (msg) notify.error(msg);
  }, []);
  const [saving, setSaving] = useState({});
  const [overrides, setOverrides] = useState({});
  const [newRefs, setNewRefs] = useState([]);
  const [notification, setNotification] = useState(null);
  const [quickOrderOpen, setQuickOrderOpen] = useState(false);
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [mobileCol, setMobileCol] = useState("confirmed");
  const [now, setNow] = useState(() => Date.now());
  const [autoPrint, setAutoPrint] = useState(true);
  const [printing, setPrinting] = useState({});
  const autoPrintRef = useRef(true);
  const [autoConfirm, setAutoConfirm] = useState(true);
  const autoConfirmRef = useRef(true);
  const autoConfirmInFlight = useRef(new Set());
  const inFlight = useRef(new Set());
  const [dismissedCancelled, setDismissedCancelled] = useState(() => loadDismissedCancelled());
  const [orderToCancel, setOrderToCancel] = useState(null);
  const [restaurantConfirm, setRestaurantConfirm] = useState(false);

  const dismissCancelledOrder = useCallback((reference) => {
    if (!reference) return;
    setDismissedCancelled((prev) => {
      const next = new Set(prev);
      next.add(reference);
      saveDismissedCancelled(next);
      return next;
    });
  }, []);

  const columns = useMemo(
    () => [
      {
        key: "confirmed",
        title: t("Admin.orders.colConfirmedFull", {}, "À Confirmer / En attente"),
        short: t("Admin.orders.colConfirmed", {}, "Commandes"),
        icon: ClipboardCheck,
        border: "border-brand-200",
        head: "bg-brand-50 text-brand-800 border-brand-200",
        count: "bg-primary text-primary-foreground",
        btn: "bg-primary text-primary-foreground hover:bg-primary/90",
        empty: t("Admin.orders.emptyConfirmed", {}, "Aucune nouvelle commande"),
      },
      {
        key: "preparing",
        title: t("Admin.orders.colPreparingFull", {}, "En préparation"),
        short: t("Admin.orders.colPreparing", {}, "Préparation"),
        icon: ChefHat,
        border: "border-amber-200",
        head: "bg-amber-50 text-amber-700 border-amber-200",
        count: "bg-amber-500 text-white",
        btn: "bg-amber-500 text-amber-950 hover:bg-amber-400",
        empty: t("Admin.orders.emptyPreparing", {}, "Rien en préparation"),
      },
      {
        key: "ready",
        title: t("Admin.orders.colReadyFull", {}, "Prêt / Livraison"),
        short: t("Admin.orders.colReady", {}, "Prêt"),
        icon: PackageCheck,
        border: "border-emerald-200",
        head: "bg-emerald-50 text-emerald-700 border-emerald-200",
        count: "bg-emerald-600 text-white",
        btn: "bg-emerald-600 text-white hover:bg-emerald-700",
        empty: t("Admin.orders.emptyReady", {}, "Aucune commande prête"),
      },
    ],
    [t]
  );

  // Réglage « impression auto » (activé par défaut, mémorisé sur cet appareil)
  useEffect(() => {
    const saved = loadAutoPrint();
    autoPrintRef.current = saved;
    setAutoPrint(saved);

    const savedConfirm = loadAutoConfirm();
    autoConfirmRef.current = savedConfirm;
    setAutoConfirm(savedConfirm);
  }, []);

  const toggleAutoPrint = () => {
    const next = !autoPrintRef.current;
    autoPrintRef.current = next;
    setAutoPrint(next);
    saveAutoPrint(next);
  };

  // Restaurant open/closed = global product availability (closed -> nothing orderable).
  const [restaurant, setRestaurant] = useState(null); // { open, total, available }
  const [restaurantBusy, setRestaurantBusy] = useState(false);
  const loadRestaurant = useCallback(async () => {
    try {
      setRestaurant(await api.get("/api/admin/products/availability"));
    } catch {
      /* keep last known state */
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch, sets state after await
    loadRestaurant();
  }, [loadRestaurant]);

  const toggleRestaurant = () => {
    if (!restaurant || restaurantBusy) return;
    setRestaurantConfirm(true);
  };

  /** Runs from the ConfirmDialog: throws on failure so the dialog stays open. */
  const applyRestaurant = async () => {
    const open = !restaurant.open;
    setRestaurantBusy(true);
    try {
      setRestaurant(await api.post("/api/admin/products/availability", { available: open }));
      notify.success(
        open
          ? t("Admin.orders.restaurantOpened", {}, "Restaurant ouvert : les produits sont de nouveau disponibles.")
          : t("Admin.orders.restaurantClosedToast", {}, "Restaurant fermé : les clients ne peuvent plus commander.")
      );
    } catch (e) {
      throw new Error(e.message || t("Admin.orders.restaurantError", {}, "Impossible de changer l'état du restaurant"));
    } finally {
      setRestaurantBusy(false);
    }
  };

  const toggleAutoConfirm = () => {
    const next = !autoConfirmRef.current;
    autoConfirmRef.current = next;
    setAutoConfirm(next);
    saveAutoConfirm(next);
  };

  // Horloge pour les temps d'attente
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      setQDebounced(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(id);
  }, [q]);

  // Only fetch active (non-completed, non-cancelled) orders
  const params = new URLSearchParams({ page: String(page), pageSize: "100", scope: "active" });
  if (qDebounced) params.set("q", qDebounced);
  const { items, extra, loading, error, reload } = useList(`/api/admin/orders?${params}`);

  const markNew = (reference) => {
    if (!reference) return;
    setNewRefs((s) => [...s, reference]);
    setTimeout(() => setNewRefs((s) => s.filter((r) => r !== reference)), DASHBOARD.highlightMs);
  };

  // Unlock audio on the first interaction so the chime works without a click per order
  useEffect(() => unlockChimeOnFirstGesture(), []);

  // Deep link from an admin push: /Admin?tab=orders&ref=BH-... highlights the order
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get("ref");
      if (ref) markNew(ref);
    } catch {}
  }, []);

  /** Impression manuelle d'un ticket (tous statuts) */
  const printOrder = async (order) => {
    const ref = order.reference;
    if (printing[ref]) return;
    setPrinting((p) => ({ ...p, [ref]: true }));

    const stopSpinner = () =>
      setPrinting((p) => {
        const { [ref]: _removed, ...rest } = p;
        return rest;
      });
    // Sécurité : le chargement ne reste jamais bloqué, même si l'impression est annulée
    const safety = setTimeout(stopSpinner, 4000);

    try {
      await printOrderTicket(order, { formatPrice });
    } catch (err) {
      setActionError(t("Admin.orders.printError", { ref, error: err.message }, `Impression ${ref} : ${err.message}`));
    } finally {
      clearTimeout(safety);
      stopSpinner();
    }
  };

  /** Impression automatique d'une nouvelle commande (une seule fois par commande) */
  const printNewOrder = async (reference) => {
    if (!reference || !autoPrintRef.current || !claimPrint(reference)) return;
    try {
      // La commande complète est récupérée indépendamment des filtres de la page
      let order = null;
      for (let i = 0; i < 4 && !order; i++) {
        if (i > 0) await new Promise((r) => setTimeout(r, 800));
        const data = await api.get(`/api/admin/orders?scope=active&q=${encodeURIComponent(reference)}`);
        order = (data.items ?? []).find((o) => o.reference === reference) ?? null;
      }
      if (!order) throw new Error(t("Admin.orders.orderNotFound", {}, "Commande introuvable"));

      // Sécurité : pas d'impression en rafale de commandes anciennes
      const age = Date.now() - new Date(order.createdAt).getTime();
      if (age > DASHBOARD.autoPrintMaxAgeMs) return;

      await printOrderTicket(order, { formatPrice });
    } catch (err) {
      releasePrint(reference);
      setActionError(t("Admin.orders.autoPrintError", { ref: reference, error: err.message }, `Impression automatique ${reference} : ${err.message}`));
    }
  };

  // No overlapping API refreshes, but a refresh requested while one is running is
  // NOT dropped: it runs once right after (otherwise a new order could be missed).
  const isRefreshingRef = useRef(false);
  const reloadPendingRef = useRef(false);

  const safeReload = useCallback(
    async (silent = true) => {
      if (isRefreshingRef.current) {
        reloadPendingRef.current = true;
        return;
      }
      isRefreshingRef.current = true;
      try {
        do {
          reloadPendingRef.current = false;
          await reload(silent);
        } while (reloadPendingRef.current);
      } finally {
        isRefreshingRef.current = false;
      }
    },
    [reload]
  );

  // Firebase Real-time Listener for Instant Order Notifications & Sound
  // (Customer orders only. Orders typed in by staff arrive as silent changes.)
  const { connected } = useRealtimeAdminOrders({
    onNewOrder: (event) => {
      // Reload order list silently and immediately without requiring a page refresh
      safeReload(true);

      // Play audible restaurant notification chime
      playOrderChime();
      markNew(event.reference);
      printNewOrder(event.reference);
      autoConfirmOrder(event.reference);

      // Show prominent alert at the top of the page
      // Name / total are not in the public event: the toast reads them from the list
      setNotification({
        type: "NEW_ORDER",
        reference: event.reference,
        dailyNumber: event.dailyNumber ?? null,
        at: new Date(),
      });
    },
    onStatusChange: (event) => {
      // Keep statuses in sync if modified in another tab or worker
      safeReload(true);
      if (event?.status === "CANCELLED") {
        setNotification({
          type: "ORDER_CANCELLED",
          reference: event.reference,
          at: new Date(),
        });
      }
    },
    onSilentChange: () => {
      // Order typed in by staff on another screen: refresh only, no alert
      safeReload(true);
    },
    onReconnect: () => {
      // Refresh authoritative data silently on reconnect
      safeReload(true);
    },
  });

  useEffect(() => {
    if (!notification) return;

    const timer = setTimeout(() => {
      setNotification(null);
    }, DASHBOARD.toastMs);

    return () => clearTimeout(timer);
  }, [notification]);

  // Fallback background polling only if Firebase is not connected
  useEffect(() => {
    if (connected) return;
    const id = setInterval(() => safeReload(true), DASHBOARD.fallbackPollMs);
    return () => clearInterval(id);
  }, [safeReload, connected]);

  const allStatuses = extra.allStatuses || extra.statuses || [];
  const pages = Math.max(1, Math.ceil((extra.total ?? 0) / (extra.pageSize ?? 20)));
  const statusLabel = (value) => allStatuses.find((s) => s.value === value)?.label ?? value;

  // Statuts optimistes (mise à jour instantanée de l'interface)
  const orders = useMemo(
    () => (items ?? []).map((o) => (overrides[o.reference] ? { ...o, status: overrides[o.reference] } : o)),
    [items, overrides]
  );

  // Order shown in the real-time toast (name / total come from the authoritative list)
  const notificationOrder = notification
    ? orders.find((o) => o.reference === notification.reference) ?? null
    : null;

  // Real-time alert as a shared (sonner) toast: shown at once, then completed
  // a single time with the customer name / total when the list has reloaded.
  const toastStateRef = useRef({});
  useEffect(() => {
    if (!notification) return;
    const isCancel = notification.type === "ORDER_CANCELLED";
    const id = `order-${notification.type}-${notification.reference}`;
    const state = toastStateRef.current[id] || {};
    const detailed = Boolean(notificationOrder);
    if (state.dismissed || (state.shown && (!detailed || state.detailed))) return;
    toastStateRef.current[id] = { shown: true, detailed };

    const num = notificationOrder?.dailyNumber ?? notification.dailyNumber;
    const title = `${isCancel ? t("Admin.orders.cancelledOrderAlert", {}, "Commande annulée") : t("Admin.orders.newOrderAlert", {}, "Nouvelle commande")}${num ? ` #${num}` : ""}`;
    const description = [
      notification.reference,
      notificationOrder?.customerName,
      notificationOrder?.total ? formatPrice(notificationOrder.total) : null,
      formatDate(notification.at, { hour: "2-digit", minute: "2-digit" }),
    ]
      .filter(Boolean)
      .join(" · ");
    const onDismiss = () => {
      toastStateRef.current[id] = { ...toastStateRef.current[id], dismissed: true };
    };
    if (isCancel) {
      notify.error(title, { id, description, duration: DASHBOARD.toastMs, icon: <XCircle className="size-4" />, onDismiss, onAutoClose: onDismiss });
    } else {
      notify.message(title, {
        id,
        description,
        duration: DASHBOARD.toastMs,
        icon: <Bell className="size-4 text-brand-600" />,
        onDismiss,
        onAutoClose: onDismiss,
        action: {
          label: (
            <span className="inline-flex items-center gap-1">
              <Volume2 className="size-3.5" /> {t("Admin.orders.replaySound", {}, "Rejouer le son")}
            </span>
          ),
          onClick: (e) => {
            e.preventDefault(); // keep the toast open
            playOrderChime();
          },
        },
      });
    }
  }, [notification, notificationOrder, t]);

  // Répartition en 3 colonnes, les plus anciennes en premier (commandes annulées affichées jusqu'au clic)
  const grouped = useMemo(() => {
    const g = { confirmed: [], preparing: [], ready: [] };
    for (const o of orders) {
      if (COMPLETED_STATUSES.includes(norm(o.status))) continue;
      const isCancelled = norm(o.status) === "CANCELLED";
      if (isCancelled && dismissedCancelled.has(o.reference)) continue;
      g[columnOf(o)].push(o);
    }
    for (const k of Object.keys(g)) {
      g[k].sort((a, b) => {
        const aCancelled = norm(a.status) === "CANCELLED";
        const bCancelled = norm(b.status) === "CANCELLED";
        if (aCancelled && !bCancelled) return -1;
        if (!aCancelled && bCancelled) return 1;
        return new Date(a.createdAt) - new Date(b.createdAt);
      });
    }
    return g;
  }, [orders, dismissedCancelled]);

  /** Toast « Revenir en arrière » (10 s) : annule le dernier changement (ne restaure jamais une commande annulée) */
  const applyStatusRef = useRef(null);
  const showUndoToast = ({ order, from, to, label }) => {
    const who = order.dailyNumber != null ? `#${order.dailyNumber}` : order.reference;
    notify.success(`${who} → ${label}`, {
      id: "orders-undo",
      duration: 10000,
      action: {
        label: t("Admin.orders.undoStep", {}, "Revenir en arrière"),
        onClick: () => {
          if (norm(to) === "CANCELLED" || norm(from) === "CANCELLED" || norm(order?.status) === "CANCELLED") return;
          applyStatusRef.current?.({ ...order, status: to }, from, { track: false });
        },
      },
    });
  };

  /** Applique un statut avec protection anti-doublon et retour arrière en cas d'erreur */
  const applyStatus = async (order, next, { track = true } = {}) => {
    const ref = order.reference;
    if (!next || inFlight.current.has(ref) || norm(next) === norm(order.status)) return;

    // Protection stricte : Ne jamais tenter de modifier une commande déjà annulée
    if (norm(order.status) === "CANCELLED" && norm(next) !== "CANCELLED") {
      setActionError(`${ref} : Cette commande a été annulée et ne peut plus être modifiée.`);
      return;
    }

    const label = statusLabel(next);
    const from = order.status;
    inFlight.current.add(ref);
    setSaving((s) => ({ ...s, [ref]: true }));
    setOverrides((o) => ({ ...o, [ref]: next }));
    try {
      await api.patch(`/api/admin/orders/${ref}`, {
        status: next,
        expectedStatus: from,
      });
      await reload(true);
      // Mémorise le changement pour « Revenir en arrière » UNIQUEMENT si aucun statut n'est CANCELLED
      if (track && norm(next) !== "CANCELLED" && norm(from) !== "CANCELLED") {
        showUndoToast({ order, from, to: next, label });
      }
    } catch (err) {
      setActionError(`${ref} → « ${label} » : ${err.message}`);
      await reload(true);
    } finally {
      setOverrides((o) => {
        const { [ref]: _removed, ...rest } = o;
        return rest;
      });
      setSaving((s) => {
        const { [ref]: _removed, ...rest } = s;
        return rest;
      });
      inFlight.current.delete(ref);
    }
  };

  useEffect(() => {
    applyStatusRef.current = applyStatus;
  });

  /** Confirmation automatique d'une commande (PENDING -> CONFIRMED) */
  const autoConfirmOrder = async (orderOrRef) => {
    if (!autoConfirmRef.current) return;
    const ref = typeof orderOrRef === "string" ? orderOrRef : orderOrRef?.reference;
    if (!ref || autoConfirmInFlight.current.has(ref) || inFlight.current.has(ref)) return;

    autoConfirmInFlight.current.add(ref);
    try {
      let order = typeof orderOrRef === "object" ? orderOrRef : (items ?? []).find((o) => o.reference === ref);
      if (!order) {
        for (let i = 0; i < 4 && !order; i++) {
          if (i > 0) await new Promise((r) => setTimeout(r, 600));
          const data = await api.get(`/api/admin/orders?scope=active&q=${encodeURIComponent(ref)}`);
          order = (data.items ?? []).find((o) => o.reference === ref) ?? null;
        }
      }

      if (order && norm(order.status) === "PENDING") {
        await applyStatus(order, "CONFIRMED", { track: false });
        console.log(`[OrdersPanel] Commande #${ref} confirmée automatiquement.`);
      }
    } catch (err) {
      console.warn(`[OrdersPanel] Erreur auto-confirmation #${ref}:`, err.message);
    } finally {
      autoConfirmInFlight.current.delete(ref);
    }
  };

  // Confirme automatiquement les commandes en attente (PENDING) dès leur apparition
  useEffect(() => {
    if (!autoConfirm || !items || !items.length) return;
    items.forEach((o) => {
      if (norm(o.status) === "PENDING" && !autoConfirmInFlight.current.has(o.reference) && !inFlight.current.has(o.reference)) {
        autoConfirmOrder(o);
      }
    });
  }, [items, autoConfirm]);

  const advance = (order) => applyStatus(order, getAction(order, allStatuses, t).next);

  /** Bouton « Retour » d'une carte : revient à l'étape précédente */
  const undo = (order) => applyStatus(order, getPrev(order, allStatuses));

  const cancelOrder = (order) => {
    // L'annulation n'est possible que dans la colonne « Confirmée » et si pas déjà annulée
    if (columnOf(order) !== "confirmed" || inFlight.current.has(order.reference) || norm(order.status) === "CANCELLED") return;
    setOrderToCancel(order);
  };

  const handleConfirmCancelOrder = async () => {
    if (!orderToCancel) return;
    await applyStatus(orderToCancel, pickStatus("cancelled", allStatuses) ?? "CANCELLED");
    setOrderToCancel(null);
  };

  return (
    <PageShell>
      {/* Quick Order Modal */}
      {quickOrderOpen && (
        <QuickOrderModal
          onClose={() => setQuickOrderOpen(false)}
          onOrderCreated={(newOrder) => {
            // Staff order: no chime / alert. Just refresh, highlight and print the ticket.
            reload(true);
            markNew(newOrder.reference);
            notify.success(t("Admin.orders.orderCreated", { ref: newOrder.reference }, `Commande ${newOrder.reference} créée.`));
            if (autoPrintRef.current && claimPrint(newOrder.reference)) {
              printOrderTicket(newOrder, { formatPrice }).catch((err) => {
                releasePrint(newOrder.reference);
                setActionError(t("Admin.orders.printError", { ref: newOrder.reference, error: err.message }, `Impression ${newOrder.reference} : ${err.message}`));
              });
            }
          }}
        />
      )}

      {/* Availability Management Modal */}
      {availabilityOpen && (
        <AvailabilityModal onClose={() => { setAvailabilityOpen(false); loadRestaurant(); }} />
      )}

      <PageHeader
        icon={ShoppingBag}
        title={t("Admin.nav.orders", {}, "Commandes en cours")}
        description={t("Admin.orders.subtitle", {}, "Suivez chaque commande de la confirmation à la remise au client, en temps réel.")}
        actions={
          <>
            <SearchInput value={q} onChange={setQ} placeholder={t("Admin.history.searchPlaceholder", {}, "Nom, téléphone ou référence...")} />
            {/* Restaurant open / closed = availability of every product */}
            <SwitchChip
              checked={Boolean(restaurant?.open)}
              onClick={toggleRestaurant}
              disabled={!restaurant || restaurantBusy}
              busy={restaurantBusy}
              icon={Power}
              tone={restaurant?.open ? "success" : "danger"}
              label={restaurant?.open ? t("Admin.orders.restaurantOpen", {}, "Restaurant ouvert") : t("Admin.orders.restaurantClosed", {}, "Restaurant fermé")}
              title={
                restaurant
                  ? t("Admin.orders.restaurantTooltip", { available: restaurant.available, total: restaurant.total }, `${restaurant.available}/${restaurant.total} produits disponibles`)
                  : undefined
              }
            />
            <SwitchChip
              checked={autoPrint}
              onClick={toggleAutoPrint}
              icon={Printer}
              iconOnly
              label={t("Admin.orders.autoPrint", {}, "Impression auto")}
              title={t("Admin.orders.autoPrintTooltip", {}, "Imprimer automatiquement chaque nouvelle commande (ticket 88 mm)")}
            />
            <SwitchChip
              checked={autoConfirm}
              onClick={toggleAutoConfirm}
              icon={CheckCircle2}
              label={t("Admin.orders.autoConfirm", {}, "Confirmation auto")}
              title={t("Admin.orders.autoConfirmTooltip", {}, "Confirmer automatiquement chaque nouvelle commande dès sa réception")}
            />
            <IconButton
              label={t("Admin.orders.availabilityTooltip", {}, "Gérer la disponibilité des produits et options (stocks)")}
              onClick={() => setAvailabilityOpen(true)}
            >
              <SlidersHorizontal />
            </IconButton>
            <Button type="button" onClick={() => setQuickOrderOpen(true)}>
              <Plus /> {t("Admin.orders.addOrder", {}, "Ajouter une commande")}
            </Button>
            <IconButton label={t("Admin.orders.refresh", {}, "Actualiser")} onClick={() => reload()} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : ""} />
            </IconButton>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={() => reload()} />}

      {loading && items.length === 0 && !error && (
        <CardsSkeleton count={3} className="grid grid-cols-1 gap-3 lg:grid-cols-3" itemClassName="h-72" />
      )}

      {!loading && items.length === 0 && !error && (
        <Surface>
          <EmptyState
            icon={CheckCircle2}
            title={t("Admin.orders.noPendingOrders", {}, "Aucune commande en attente !")}
            description={t("Admin.orders.allProcessed", {}, "Toutes les commandes ont été traitées ou terminées.")}
            action={
              <Button type="button" variant="outline" onClick={() => setQuickOrderOpen(true)}>
                <Plus /> {t("Admin.orders.addOrder", {}, "Ajouter une commande")}
              </Button>
            }
          />
        </Surface>
      )}

      {items.length > 0 && (
        <>
          {/* Mobile: one column at a time */}
          <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 lg:hidden">
            {columns.map((c) => (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={mobileCol === c.key}
                onClick={() => setMobileCol(c.key)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition",
                  mobileCol === c.key ? "bg-white text-gray-900 shadow-sm ring-1 ring-gray-200" : "text-gray-500"
                )}
              >
                {c.short}
                <span className={`min-w-5 rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${c.count}`}>{grouped[c.key].length}</span>
              </button>
            ))}
          </div>

          {/* Board: 3 columns. The page is the only vertical scroller. */}
          <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-3">
            {columns.map((col) => {
              const list = grouped[col.key];
              const ColIcon = col.icon;
              return (
                <div
                  key={col.key}
                  className={`${mobileCol === col.key ? "flex" : "hidden"} min-w-0 flex-col rounded-2xl border bg-gray-100/60 lg:flex ${col.border}`}
                >
                  <header className={`flex items-center justify-between gap-2 rounded-t-2xl border-b px-3 py-2.5 ${col.head}`}>
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <ColIcon className="size-4" aria-hidden="true" />
                      {col.title}
                    </span>
                    <span className={`min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums ${col.count}`}>{list.length}</span>
                  </header>

                  <div className="space-y-2.5 p-2.5">
                    {list.length === 0 ? (
                      <p className="rounded-xl border-2 border-dashed border-gray-200 py-8 text-center text-xs font-medium text-gray-400">{col.empty}</p>
                    ) : (
                      list.map((o) => (
                        <OrderCard
                          key={o.id}
                          order={o}
                          action={getAction(o, allStatuses, t)}
                          busy={!!saving[o.reference]}
                          printing={!!printing[o.reference]}
                          canCancel={col.key === "confirmed" && norm(o.status) !== "CANCELLED"}
                          canUndo={col.key !== "confirmed" && !!getPrev(o, allStatuses) && norm(o.status) !== "CANCELLED"}
                          prevLabel={prevLabelOf(o, t)}
                          isNew={newRefs.includes(o.reference)}
                          now={now}
                          accent={col.btn}
                          onAdvance={advance}
                          onCancel={cancelOrder}
                          onUndo={undo}
                          onPrint={printOrder}
                          onDismiss={dismissCancelledOrder}
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {pages > 1 && (
        <Surface>
          <TablePagination bordered={false} page={page} pageSize={extra.pageSize ?? 100} total={extra.total ?? 0} onPageChange={setPage} />
        </Surface>
      )}

      <ConfirmDialog
        open={Boolean(orderToCancel)}
        onOpenChange={(o) => !o && setOrderToCancel(null)}
        title={t("Admin.orders.cancelModalTitle", {}, "Annuler la commande")}
        description={orderToCancel && t("Admin.orders.cancelOrderConfirm", { ref: orderToCancel.reference }, `Annuler la commande ${orderToCancel.reference} ?`)}
        cancelLabel={t("Admin.orders.keepOrder", {}, "Conserver")}
        confirmLabel={t("Admin.orders.confirmCancel", {}, "Annuler la commande")}
        pendingLabel={t("Admin.orders.cancelling", {}, "Annulation...")}
        onConfirm={handleConfirmCancelOrder}
      />

      <ConfirmDialog
        open={restaurantConfirm}
        onOpenChange={setRestaurantConfirm}
        tone={restaurant?.open ? "destructive" : "default"}
        title={restaurant?.open ? t("Admin.orders.closeRestaurantTitle", {}, "Fermer le restaurant ?") : t("Admin.orders.openRestaurantTitle", {}, "Ouvrir le restaurant ?")}
        description={
          restaurant?.open
            ? t("Admin.orders.restaurantCloseConfirm", {}, "Fermer le restaurant ? Tous les produits deviennent indisponibles et les clients ne pourront plus commander.")
            : t("Admin.orders.restaurantOpenConfirm", {}, "Ouvrir le restaurant ? Tous les produits redeviennent disponibles.")
        }
        confirmLabel={restaurant?.open ? t("Admin.orders.closeRestaurantBtn", {}, "Fermer le restaurant") : t("Admin.orders.openRestaurantBtn", {}, "Ouvrir le restaurant")}
        pendingLabel={t("Admin.ui.processing", {}, "Traitement...")}
        onConfirm={applyRestaurant}
      />
    </PageShell>
  );
}

/** Labelled on/off switch used in the orders toolbar. */
function SwitchChip({ checked, onClick, disabled, busy, icon: Icon, label, title, tone = "brand", iconOnly = false }) {
  const track = {
    brand: checked ? "bg-primary" : "bg-gray-300",
    success: "bg-emerald-500",
    danger: "bg-red-400",
  }[tone];
  const chip = {
    brand: checked ? "border-brand-200 bg-brand-50 text-brand-800" : "border-gray-200 bg-white text-gray-600",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    danger: "border-red-200 bg-red-50 text-red-700",
  }[tone];
  if (iconOnly) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className={cn(
              "inline-flex size-9 items-center justify-center rounded-xl border shadow-xs transition disabled:opacity-60",
              checked ? "border-primary bg-primary text-primary-foreground" : "border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
            )}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-60 text-center">
          <span className="font-semibold">{label}</span>
          {" · "}
          {checked ? "ON" : "OFF"}
          {title && <span className="block text-white/75">{title}</span>}
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      title={title}
      className={cn("inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold shadow-xs transition disabled:opacity-60", chip)}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
      {label}
      <span className={cn("relative inline-flex h-4 w-7 flex-none rounded-full transition-colors", track)} aria-hidden="true">
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-white shadow transition-all", checked ? "start-[14px]" : "start-0.5")} />
      </span>
    </button>
  );
}
