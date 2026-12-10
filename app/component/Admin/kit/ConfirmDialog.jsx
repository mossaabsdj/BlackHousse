"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/I18nContext";
import { notify } from "./notify";
import { cn } from "@/lib/utils";

/**
 * Confirmation before an action (delete, cancel, overwrite...).
 *
 * `onConfirm` may be async: the dialog stays open with a spinner, closes on
 * success, and on failure shows an error toast and stays open (nothing lost).
 * tone: "destructive" (red, default) | "default" (brand colour).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel,
  pendingLabel,
  tone = "destructive",
  onConfirm,
  errorMessage,
}) {
  const { t } = useI18n();
  const [pending, setPending] = useState(false);

  const handleConfirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onConfirm?.();
      onOpenChange(false);
    } catch (err) {
      notify.fromError(err, errorMessage || t("common.error", {}, "Une erreur est survenue"));
    } finally {
      setPending(false);
    }
  };

  const destructive = tone === "destructive";

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <AlertDialogContent className="gap-0 overflow-hidden rounded-2xl border-gray-200 bg-white p-0 sm:max-w-md">
        <AlertDialogHeader className="flex-row items-start gap-3 p-5 text-start sm:text-start">
          <span
            className={cn(
              "flex size-10 flex-none items-center justify-center rounded-full",
              destructive ? "bg-red-50 text-red-600" : "bg-brand-50 text-brand-700"
            )}
          >
            <AlertTriangle className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1.5">
            <AlertDialogTitle className="text-base font-semibold text-gray-900">{title}</AlertDialogTitle>
            {description && (
              <AlertDialogDescription className="text-sm leading-relaxed text-gray-600">{description}</AlertDialogDescription>
            )}
            {children && <div className="pt-1 text-sm text-gray-600">{children}</div>}
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 border-t border-gray-100 bg-gray-50/70 px-5 py-3">
          <AlertDialogCancel disabled={pending} className="mt-0">
            {cancelLabel || t("common.cancel", {}, "Annuler")}
          </AlertDialogCancel>
          {/* A plain Button (not AlertDialogAction) so the dialog does not close before the request ends */}
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={handleConfirm}
            autoFocus={!destructive}
          >
            {pending && <Loader2 className="animate-spin" />}
            {pending
              ? pendingLabel || (destructive ? t("common.deleting", {}, "Suppression...") : t("Admin.ui.processing", {}, "Traitement..."))
              : confirmLabel || (destructive ? t("common.delete", {}, "Supprimer") : t("common.confirm", {}, "Confirmer"))}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
