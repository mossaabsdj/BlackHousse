"use client";

import { cn } from "@/lib/utils";

/**
 * Top of every admin page: brand icon badge, bold title, description and the
 * page toolbar (search, filters, reset, "new", refresh) on the end side.
 * The toolbar wraps under the title on smaller screens.
 */
export function PageHeader({ title, description, actions, icon: Icon, className }) {
  return (
    <header
      className={cn(
        "flex flex-col gap-4 border-b border-gray-200/80 pb-5 xl:flex-row xl:items-center xl:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3.5">
        {Icon && (
          <span className="flex size-11 flex-none items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md shadow-brand-600/25 sm:size-12">
            <Icon className="size-[22px]" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-gray-900 sm:text-[28px] sm:leading-tight">{title}</h1>
          {description && <p className="mt-0.5 text-sm text-gray-500">{description}</p>}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 xl:flex-none xl:justify-end [&>*]:shrink-0">{actions}</div>
      )}
    </header>
  );
}

/** Standard page wrapper: one vertical rhythm for every admin page. */
export function PageShell({ children, className, ...props }) {
  return (
    <section className={cn("space-y-5", className)} {...props}>
      {children}
    </section>
  );
}

/** Card surface shared by every admin block. */
export function Surface({ as: Comp = "div", className, children, ...props }) {
  return (
    <Comp className={cn("rounded-2xl border border-gray-200/80 bg-white shadow-sm", className)} {...props}>
      {children}
    </Comp>
  );
}

/** Heading of a section inside a page (inside a Surface or between blocks). */
export function SectionTitle({ title, description, actions, className }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-base font-bold text-gray-900">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-gray-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
