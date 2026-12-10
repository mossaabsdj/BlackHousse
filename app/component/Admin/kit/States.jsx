"use client";

import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/lib/i18n/I18nContext";

/** Empty list / no results. Pass an `action` (usually a Button) when there is something useful to do. */
export function EmptyState({ icon: Icon = Inbox, title, description, action, className, compact = false }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center", compact ? "px-4 py-8" : "px-6 py-14", className)}>
      <span className="mb-3 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 ring-8 ring-brand-50/50">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold text-gray-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-gray-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Loading failure with a retry button. */
export function ErrorState({ message, onRetry, className }) {
  const { t } = useI18n();
  return (
    <div role="alert" className={cn("flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between", className)}>
      <span className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 size-4 flex-none" aria-hidden="true" />
        <span className="font-medium">{message}</span>
      </span>
      {onRetry && (
        <Button type="button" size="sm" variant="outline" onClick={onRetry} className="border-red-200 bg-white text-red-700 hover:bg-red-100 hover:text-red-800">
          <RefreshCw /> {t("common.retry", {}, "Réessayer")}
        </Button>
      )}
    </div>
  );
}

/** Placeholder blocks for card grids (same footprint as the real content → no layout jump). */
export function CardsSkeleton({ count = 6, className, itemClassName = "h-44" }) {
  return (
    <div className={className} aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className={cn("rounded-2xl bg-gray-200/70", itemClassName)} />
      ))}
    </div>
  );
}
