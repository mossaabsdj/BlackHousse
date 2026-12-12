// Shared admin UI kit — import from "./kit" (or "@/app/component/Admin/kit").
export { PageHeader, PageShell, Surface, SectionTitle } from "./PageHeader";
export { StatCard, StatGrid } from "./StatCard";
export { DataTable } from "./DataTable";
export { TablePagination, useClientPagination, PAGE_SIZE_OPTIONS } from "./TablePagination";
export { RowActions } from "./RowActions";
export { FilterBar, SearchInput, FilterSelect, FiltersMenu, ResetFiltersButton, SegmentedFilter } from "./FilterBar";
export { AmountBadge } from "./AmountBadge";
export { ConfirmDialog } from "./ConfirmDialog";
export { AdminDialog, FormDialog, FormAlert } from "./FormDialog";
export { EmptyState, ErrorState, CardsSkeleton } from "./States";
export { IconButton } from "./IconButton";
export { notify, AdminToaster } from "./notify";
export { AdminThemeProvider, useAdminTheme, ADMIN_THEMES } from "./theme";
export { MonthRangeDialog, MonthRangeChip, useMonthsLabel, currentMonthKey } from "./MonthRangeDialog";
