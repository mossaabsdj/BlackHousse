"use client";

import { Toaster, toast } from "sonner";
import { useI18n } from "@/lib/i18n/I18nContext";

/**
 * Single entry point for admin feedback messages (success / error / warning / info).
 * Never use window.alert / window.confirm in the admin: use these + <ConfirmDialog>.
 */
export const notify = {
  success: (message, options) => toast.success(message, options),
  error: (message, options) => toast.error(message, options),
  warning: (message, options) => toast.warning(message, options),
  info: (message, options) => toast.info(message, options),
  /** Plain toast (custom icon / action). */
  message: (message, options) => toast(message, options),
  /** Error toast from a caught exception, with a fallback text. */
  fromError: (err, fallback, options) => toast.error(err?.message || fallback, options),
  dismiss: (id) => toast.dismiss(id),
};

/** Mounted once at the admin root: toasts show on every admin page. */
export function AdminToaster() {
  const { isRTL } = useI18n();
  return (
    <Toaster
      position={isRTL ? "top-left" : "top-right"}
      dir={isRTL ? "rtl" : "ltr"}
      richColors
      closeButton
      visibleToasts={4}
      toastOptions={{ duration: 4000, className: "font-sans" }}
    />
  );
}
