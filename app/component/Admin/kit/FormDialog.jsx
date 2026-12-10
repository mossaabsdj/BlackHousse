"use client";

import { useId, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AlertCircle, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/I18nContext";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
  xl: "sm:max-w-4xl",
};

const FOCUSABLE_FIELD =
  'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([disabled]):not([readonly]), textarea:not([disabled]), select:not([disabled])';

/** Focus `[data-autofocus]`, else the first editable field of the dialog body. */
function focusFirstField(root) {
  if (!root) return;
  const target = root.querySelector("[data-autofocus]") || root.querySelector(`[data-dialog-body] :is(${FOCUSABLE_FIELD})`);
  (target || root).focus({ preventScroll: true });
  if (target && typeof target.select === "function" && target.value && target.type !== "number") {
    try {
      target.setSelectionRange(target.value.length, target.value.length);
    } catch {}
  }
}

/**
 * Base admin dialog. Fixed header and footer, ONE scrollable body.
 * Background scroll is locked by Radix; Escape / outside click close it
 * unless `busy` (an operation is running).
 *
 * The content is not CSS-transformed, so `position: fixed` children
 * (e.g. the image gallery) still cover the whole viewport.
 */
export function AdminDialog({
  open = true,
  onOpenChange,
  title,
  description,
  icon: Icon,
  size = "md",
  footer,
  busy = false,
  autoFocus = true,
  bodyClassName,
  className,
  children,
}) {
  const { t } = useI18n();
  const contentRef = useRef(null);

  const handleOpenChange = (next) => {
    if (!next && busy) return;
    onOpenChange?.(next);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 sm:items-center sm:p-4">
          <DialogPrimitive.Content
            ref={contentRef}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              // Wait until the dialog (and its fields) are painted.
              requestAnimationFrame(() => (autoFocus ? focusFirstField(contentRef.current) : contentRef.current?.focus()));
            }}
            className={cn(
              "relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-gray-200 bg-white text-gray-900 shadow-xl outline-none sm:max-h-[88dvh] sm:rounded-2xl",
              SIZES[size] || size,
              className
            )}
          >
            <div className="flex flex-none items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
              <div className="flex min-w-0 items-start gap-3">
                {Icon && (
                  <span className="flex size-9 flex-none items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <DialogPrimitive.Title className="text-base font-semibold leading-6 text-gray-900">{title}</DialogPrimitive.Title>
                  {description ? (
                    <DialogPrimitive.Description className="mt-0.5 text-sm text-gray-500">{description}</DialogPrimitive.Description>
                  ) : (
                    <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
                  )}
                </div>
              </div>
              <DialogPrimitive.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={busy}
                  aria-label={t("common.close", {}, "Fermer")}
                  className="-me-2 -mt-1 size-8 rounded-lg text-gray-500 hover:text-gray-900"
                >
                  <X />
                </Button>
              </DialogPrimitive.Close>
            </div>

            <div data-dialog-body className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4", bodyClassName)}>
              {children}
            </div>

            {footer && (
              <div className="flex flex-none flex-col-reverse gap-2 border-t border-gray-100 bg-gray-50/70 px-5 py-3 sm:flex-row sm:items-center sm:justify-end">
                {footer}
              </div>
            )}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Error summary shown at the top of a form (server message). */
export function FormAlert({ message }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
      <AlertCircle className="mt-0.5 size-4 flex-none" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

/**
 * Add / Edit dialog.
 * - autofocus on the first field once mounted
 * - Enter submits from single-line inputs (never from textarea, select, buttons,
 *   comboboxes or during IME composition); Ctrl/⌘+Enter submits from a textarea
 * - submit disabled + spinner while `busy` (no duplicate requests), can't close while busy
 */
export function FormDialog({
  open = true,
  onOpenChange,
  title,
  description,
  icon,
  size = "md",
  onSubmit,
  busy = false,
  submitLabel,
  busyLabel,
  cancelLabel,
  submitDisabled = false,
  formError,
  footerStart,
  children,
}) {
  const { t } = useI18n();
  const formId = useId();

  const handleKeyDown = (e) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.altKey || e.shiftKey) return;
    const el = e.target;
    const tag = el.tagName;
    if (tag === "TEXTAREA") {
      if (!(e.ctrlKey || e.metaKey)) return;
    } else {
      if (tag === "SELECT" || tag === "BUTTON" || tag === "A" || el.isContentEditable) return;
      if (el.getAttribute?.("role") === "combobox" || el.closest?.('[role="listbox"],[role="menu"]')) return;
      if (tag === "INPUT" && ["checkbox", "radio", "file", "button", "submit", "reset"].includes(el.type)) return;
    }
    e.preventDefault();
    if (!busy && !submitDisabled) e.currentTarget.requestSubmit();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy || submitDisabled) return;
    onSubmit?.(e);
  };

  return (
    <AdminDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      icon={icon}
      size={size}
      busy={busy}
      footer={
        <>
          {footerStart && <div className="me-auto hidden sm:block">{footerStart}</div>}
          <DialogPrimitive.Close asChild>
            <Button type="button" variant="outline" disabled={busy}>
              {cancelLabel || t("common.cancel", {}, "Annuler")}
            </Button>
          </DialogPrimitive.Close>
          <Button type="submit" form={formId} disabled={busy || submitDisabled} aria-busy={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? busyLabel || t("common.saving", {}, "Enregistrement...") : submitLabel || t("common.save", {}, "Enregistrer")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} onKeyDown={handleKeyDown} noValidate className="space-y-4">
        <FormAlert message={formError} />
        {children}
      </form>
    </AdminDialog>
  );
}
