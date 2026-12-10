"use client";
import { Children, cloneElement, isValidElement } from "react";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";
import { AdminDialog } from "./kit/FormDialog";
import { ErrorState } from "./kit/States";

/* ------------------------------------------------------------------ */
/* Design tokens as class strings (kept for the components that build  */
/* their own markup). Colours come from the theme (primary / brand-*). */
/* ------------------------------------------------------------------ */
export const inputClass =
  "w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-sm text-gray-900 placeholder-gray-400 outline-none transition focus:border-brand-500 focus:ring-3 focus:ring-brand-500/20 disabled:bg-gray-50 disabled:text-gray-500 aria-[invalid=true]:border-red-400 aria-[invalid=true]:focus:ring-red-500/20";
const btn =
  "inline-flex items-center justify-center gap-2 h-9 px-4 rounded-xl text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none whitespace-nowrap";
export const btnPrimary = `${btn} bg-primary text-primary-foreground hover:bg-brand-700 shadow-sm`;
export const btnGhost = `${btn} bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 hover:text-gray-900 shadow-xs`;
export const btnDanger = `${btn} bg-white border border-red-200 text-red-600 hover:bg-red-50`;
export const card = "rounded-2xl bg-white border border-gray-200 shadow-sm";

/**
 * Generic dialog (fixed header/footer, single scroll area, focus trap,
 * background scroll lock, Escape to close). Built on the shared AdminDialog.
 */
export function Modal({ title, description, onClose, footer, wide = false, busy = false, children }) {
  const size = typeof wide === "string" ? wide : wide ? "lg" : "md";
  return (
    <AdminDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      description={description}
      size={size}
      footer={footer}
      busy={busy}
    >
      {children}
    </AdminDialog>
  );
}

/**
 * Form field: label, required marker, hint and the error right under the input.
 * `optional` fields are rendered recessed (grey) until focused or filled.
 */
export function Field({ label, error, hint, required = false, optional = false, className, children }) {
  const { t } = useI18n();
  const invalid = Boolean(error);

  const enhanced = Children.map(children, (child) => {
    if (!isValidElement(child) || !["input", "textarea", "select"].includes(child.type)) return child;
    const extra = { "aria-invalid": invalid || undefined, "aria-required": required || undefined };
    if (optional && child.type !== "select") {
      extra.className = cn(child.props.className, "admin-optional");
      // :placeholder-shown needs a placeholder to detect an empty field
      if (!child.props.placeholder) extra.placeholder = " ";
    }
    return cloneElement(child, extra);
  });

  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="flex items-baseline gap-1 text-sm font-medium text-gray-900">
        {label}
        {required && (
          <span className="text-red-600" aria-hidden="true">
            *
          </span>
        )}
        {optional && <span className="text-xs font-normal text-gray-400">({t("common.optional", {}, "Facultatif")})</span>}
      </span>
      {enhanced}
      {hint && !error && <span className="block text-xs text-gray-500">{hint}</span>}
      {error && (
        <span role="alert" className="block text-xs font-medium text-red-600">
          {typeof error === "string" ? error : t("common.invalidValue", {}, "Valeur invalide ou manquante.")}
        </span>
      )}
    </label>
  );
}

/** Switch (on = theme colour). */
export function Toggle({ checked, onChange, label, disabled = false, size = "md" }) {
  const sm = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "relative inline-flex flex-none items-center rounded-full transition-colors duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50",
        sm ? "h-5 w-9" : "h-6 w-11",
        checked ? "bg-primary" : "bg-gray-300"
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 rounded-full bg-white shadow transition-all duration-200",
          sm ? "size-4" : "size-5",
          checked ? (sm ? "start-[18px]" : "start-[22px]") : "start-0.5"
        )}
      />
    </button>
  );
}

/* Status badges: one palette for the whole admin. */
const BADGE_TONES = {
  neutral: "bg-gray-100 text-gray-700 ring-gray-200",
  gray: "bg-gray-100 text-gray-700 ring-gray-200",
  brand: "bg-brand-50 text-brand-700 ring-brand-200",
  orange: "bg-brand-50 text-brand-700 ring-brand-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
  info: "bg-sky-50 text-sky-700 ring-sky-200",
  blue: "bg-sky-50 text-sky-700 ring-sky-200",
};

export const Badge = ({ children, tone = "neutral", icon: Icon, className }) => (
  <span
    className={cn(
      "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
      BADGE_TONES[tone] || BADGE_TONES.neutral,
      className
    )}
  >
    {Icon && <Icon className="size-3" aria-hidden="true" />}
    {children}
  </span>
);

/** Inline loading error with retry (kept for compatibility, uses ErrorState). */
export const ErrorBox = ({ message, onRetry }) => <ErrorState message={message} onRetry={onRetry} />;
