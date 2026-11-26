"use client";

import * as React from "react";
import {
  type ColumnDef, type ColumnFiltersState, type GroupingState, type RowSelectionState, type SortingState,
  type VisibilityState, type ColumnOrderState, type ColumnSizingState, type Row, type Column,
  flexRender, getCoreRowModel, getExpandedRowModel, getFacetedRowModel, getFacetedUniqueValues,
  getFilteredRowModel, getGroupedRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
} from "@tanstack/react-table";
import {
  ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronLeft, Columns3, Download, Filter, Group, Rows3, Rows4,
  Search, Bookmark, X, ArrowLeft, ArrowRight, Check, ChevronsUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { cn, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type EditorMeta =
  | { type: "select"; options: { value: string; label: string }[] }
  | { type: "text" }
  | { type: "date" }
  | { type: "number" };

export type ColumnMetaExt = {
  label?: string;
  /** Enables a multi-select filter built from the column's unique values. */
  filter?: "select";
  /** Inline editor; only active when the table's canEdit is true. */
  editor?: EditorMeta;
  /** Plain-text value for CSV export, search and grouping labels. */
  exportValue?: (row: unknown) => string;
  /** Format a grouping key for display. */
  groupLabel?: (value: unknown) => string;
};

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-object-type
  interface ColumnMeta<TData, TValue> extends ColumnMetaExt {}
}

export type TableViewState = {
  sorting: SortingState;
  columnFilters: ColumnFiltersState;
  grouping: GroupingState;
  columnVisibility: VisibilityState;
  columnOrder: ColumnOrderState;
  columnSizing: ColumnSizingState;
  globalFilter: string;
  density: "compact" | "comfortable";
};

export type SavedViewDef = { id: string; name: string; shared: boolean; state: Partial<TableViewState>; mine?: boolean };

export type BulkAction<T> = {
  label: string;
  icon?: React.ReactNode;
  variant?: "danger";
  run: (rows: T[]) => Promise<void> | void;
};

type Props<T> = {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (row: T) => string;
  /** Stable key for local preferences and saved views, e.g. "requirements". */
  tableKey: string;
  onRowClick?: (row: T) => void;
  canEdit?: boolean;
  onCellEdit?: (row: T, columnId: string, value: unknown) => Promise<void>;
  bulkActions?: BulkAction<T>[];
  toolbar?: React.ReactNode;
  savedViews?: SavedViewDef[];
  onSaveView?: (name: string, shared: boolean, state: TableViewState) => Promise<void>;
  emptyState?: React.ReactNode;
  exportName?: string;
  initialState?: Partial<TableViewState>;
  pageSize?: number;
};

const SELECT_COL = "__select";

function multiValueFilter<T>(row: Row<T>, columnId: string, values: string[]) {
  if (!values?.length) return true;
  const v = row.getValue(columnId);
  return values.includes(String(v ?? ""));
}

function loadPrefs(key: string): Partial<TableViewState> | null {
  try {
    const raw = localStorage.getItem(`tx-table:${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function DataTable<T>({
  data, columns, getRowId, tableKey, onRowClick, canEdit = false, onCellEdit, bulkActions, toolbar,
  savedViews = [], onSaveView, emptyState, exportName, initialState, pageSize = 50,
}: Props<T>) {
  const [rows, setRows] = React.useState(data);
  React.useEffect(() => setRows(data), [data]);

  const [sorting, setSorting] = React.useState<SortingState>(initialState?.sorting ?? []);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(initialState?.columnFilters ?? []);
  const [grouping, setGrouping] = React.useState<GroupingState>(initialState?.grouping ?? []);
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>(initialState?.columnVisibility ?? {});
  const [columnOrder, setColumnOrder] = React.useState<ColumnOrderState>(initialState?.columnOrder ?? []);
  const [columnSizing, setColumnSizing] = React.useState<ColumnSizingState>({});
  const [globalFilter, setGlobalFilter] = React.useState(initialState?.globalFilter ?? "");
  const [density, setDensity] = React.useState<"compact" | "comfortable">(initialState?.density ?? "comfortable");
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [activeView, setActiveView] = React.useState<string | null>(null);
  const hydrated = React.useRef(false);

  const applyState = React.useCallback((s: Partial<TableViewState>) => {
    if (s.sorting) setSorting(s.sorting);
    if (s.columnFilters) setColumnFilters(s.columnFilters);
    if (s.grouping) setGrouping(s.grouping);
    if (s.columnVisibility) setColumnVisibility(s.columnVisibility);
    if (s.columnOrder) setColumnOrder(s.columnOrder);
    if (s.columnSizing) setColumnSizing(s.columnSizing);
    if (s.globalFilter !== undefined) setGlobalFilter(s.globalFilter);
    if (s.density) setDensity(s.density);
  }, []);

  // Restore the viewer's last layout for this table (per-browser convenience).
  React.useEffect(() => {
    const p = loadPrefs(tableKey);
    if (p) applyState(p);
    hydrated.current = true;
  }, [tableKey, applyState]);

  const viewState: TableViewState = React.useMemo(
    () => ({ sorting, columnFilters, grouping, columnVisibility, columnOrder, columnSizing, globalFilter, density }),
    [sorting, columnFilters, grouping, columnVisibility, columnOrder, columnSizing, globalFilter, density],
  );

  React.useEffect(() => {
    if (!hydrated.current) return;
    try {
      localStorage.setItem(`tx-table:${tableKey}`, JSON.stringify(viewState));
    } catch {
      /* storage unavailable */
    }
  }, [tableKey, viewState]);

  const allColumns = React.useMemo<ColumnDef<T, unknown>[]>(() => {
    const withFilters = columns.map((c) =>
      c.meta?.filter === "select" ? { ...c, filterFn: multiValueFilter as never } : c,
    );
    if (!bulkActions?.length) return withFilters;
    return [
      {
        id: SELECT_COL,
        size: 40,
        enableResizing: false,
        enableSorting: false,
        enableHiding: false,
        enableGrouping: false,
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all rows"
            checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? "indeterminate" : false}
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
          />
        ),
        cell: ({ row }) =>
          row.getIsGrouped() ? null : (
            <Checkbox
              aria-label="Select row"
              checked={row.getIsSelected()}
              onClick={(e) => e.stopPropagation()}
              onCheckedChange={(v) => row.toggleSelected(!!v)}
            />
          ),
      },
      ...withFilters,
    ];
  }, [columns, bulkActions]);

  const table = useReactTable({
    data: rows,
    columns: allColumns,
    getRowId,
    state: { sorting, columnFilters, grouping, columnVisibility, columnOrder, columnSizing, globalFilter, rowSelection },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGroupingChange: setGrouping,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onGlobalFilterChange: setGlobalFilter,
    onRowSelectionChange: setRowSelection,
    columnResizeMode: "onChange",
    enableMultiSort: true,
    isMultiSortEvent: (e) => (e as MouseEvent).shiftKey,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    getGroupedRowModel: getGroupedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetExpanded: false,
    initialState: { pagination: { pageSize }, expanded: true },
    defaultColumn: { size: 160, minSize: 60, maxSize: 640 },
  });

  const selected = table.getSelectedRowModel().flatRows.map((r) => r.original);
  const filteredCount = table.getFilteredRowModel().rows.length;
  const hidableColumns = table.getAllLeafColumns().filter((c) => c.getCanHide());
  const filterColumns = table.getAllLeafColumns().filter((c) => c.columnDef.meta?.filter === "select");
  const groupColumns = table.getAllLeafColumns().filter((c) => c.getCanGroup() && c.columnDef.meta?.filter === "select");
  const activeFilterCount = columnFilters.reduce((n, f) => n + ((f.value as string[])?.length ?? 0), 0);

  const label = (c: Column<T, unknown>) => c.columnDef.meta?.label ?? (typeof c.columnDef.header === "string" ? c.columnDef.header : c.id);

  const moveColumn = (id: string, dir: -1 | 1) => {
    const order = columnOrder.length ? [...columnOrder] : table.getAllLeafColumns().map((c) => c.id);
    const i = order.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length || order[j] === SELECT_COL) return;
    [order[i], order[j]] = [order[j], order[i]];
    setColumnOrder(order);
  };

  async function handleEdit(row: T, columnId: string, value: unknown) {
    if (!onCellEdit) return;
    const id = getRowId(row);
    const prev = rows;
    const accessorKey = (columns.find((c) => (c.id ?? (c as { accessorKey?: string }).accessorKey) === columnId) as { accessorKey?: string })?.accessorKey ?? columnId;
    setRows((rs) => rs.map((r) => (getRowId(r) === id ? ({ ...r, [accessorKey]: value } as T) : r))); // optimistic
    try {
      await onCellEdit(row, columnId, value);
    } catch (e) {
      setRows(prev);
      toast.error(e instanceof Error ? e.message : "Could not save that change.");
    }
  }

  function exportRows(kind: "csv" | "xlsx") {
    const cols = table.getVisibleLeafColumns().filter((c) => c.id !== SELECT_COL);
    const source = selected.length ? selected : table.getFilteredRowModel().flatRows.filter((r) => !r.getIsGrouped()).map((r) => r.original);
    const header = cols.map(label);
    const body = source.map((r) =>
      cols.map((c) => {
        const ev = c.columnDef.meta?.exportValue;
        if (ev) return ev(r);
        const fn = (c.columnDef as { accessorFn?: (r: T, i: number) => unknown }).accessorFn;
        const key = (c.columnDef as { accessorKey?: string }).accessorKey;
        const v = fn ? fn(r, 0) : key ? (r as Record<string, unknown>)[key] : "";
        if (v instanceof Date) return formatDate(v, { year: "numeric", month: "2-digit", day: "2-digit" });
        return v == null ? "" : String(v);
      }),
    );
    const name = `${exportName ?? tableKey}-${new Date().toISOString().slice(0, 10)}`;
    if (kind === "csv") {
      const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
      const csv = [header, ...body].map((r) => r.map(esc).join(",")).join("\n");
      download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
    } else {
      import("exceljs").then(async ({ default: ExcelJS }) => {
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet("Export");
        ws.addRow(header).font = { bold: true };
        body.forEach((r) => ws.addRow(r));
        ws.columns.forEach((c) => (c.width = 22));
        const buf = await wb.xlsx.writeBuffer();
        download(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${name}.xlsx`);
      });
    }
    toast.success(`Exported ${source.length} row${source.length === 1 ? "" : "s"}`);
  }

  const cellPad = density === "compact" ? "py-1.5" : "py-2.5";
  const firstDataColId = table.getVisibleLeafColumns().find((c) => c.id !== SELECT_COL)?.id;
  const selectWidth = table.getVisibleLeafColumns().find((c) => c.id === SELECT_COL)?.getSize() ?? 0;

  const stickyStyle = (colId: string): React.CSSProperties | undefined => {
    if (colId === SELECT_COL) return { position: "sticky", left: 0, zIndex: 2 };
    if (colId === firstDataColId) return { position: "sticky", left: selectWidth, zIndex: 2 };
    return undefined;
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Search…"
            aria-label="Search table"
            className="h-8 pl-8 text-[13px]"
          />
        </div>

        {filterColumns.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" className={cn(activeFilterCount && "border-brand/50 text-brand-soft-fg")}>
                <Filter /> Filter{activeFilterCount ? ` · ${activeFilterCount}` : ""}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-96 w-60 overflow-y-auto">
              {filterColumns.map((c, i) => {
                const values = Array.from(c.getFacetedUniqueValues().keys()).filter((v) => v !== undefined && v !== null && v !== "").map(String).sort();
                const current = (c.getFilterValue() as string[]) ?? [];
                const fmt = c.columnDef.meta?.groupLabel;
                return (
                  <React.Fragment key={c.id}>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel>{label(c)}</DropdownMenuLabel>
                    {values.map((v) => (
                      <DropdownMenuCheckboxItem
                        key={v}
                        checked={current.includes(v)}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) =>
                          c.setFilterValue(on ? [...current, v] : current.filter((x) => x !== v).length ? current.filter((x) => x !== v) : undefined)
                        }
                      >
                        {fmt ? fmt(v) : v}
                        <span className="ml-auto text-[11px] text-fg-subtle tabular-nums">{c.getFacetedUniqueValues().get(v) ?? ""}</span>
                      </DropdownMenuCheckboxItem>
                    ))}
                  </React.Fragment>
                );
              })}
              {activeFilterCount > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => setColumnFilters([])}>
                    <X /> Clear filters
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {groupColumns.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" className={cn(grouping.length && "border-brand/50 text-brand-soft-fg")}>
                <Group /> {grouping.length ? `Grouped: ${label(table.getColumn(grouping[0])!)}` : "Group"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => setGrouping([])}>
                {grouping.length === 0 ? <Check /> : <span className="size-4" />} No grouping
              </DropdownMenuItem>
              {groupColumns.map((c) => (
                <DropdownMenuItem key={c.id} onSelect={() => setGrouping([c.id])}>
                  {grouping[0] === c.id ? <Check /> : <span className="size-4" />} {label(c)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm">
              <Columns3 /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel>Show, hide and reorder</DropdownMenuLabel>
            {(columnOrder.length ? columnOrder.map((id) => table.getColumn(id)!).filter(Boolean) : table.getAllLeafColumns())
              .filter((c) => c.getCanHide())
              .map((c) => (
                <div key={c.id} className="flex items-center gap-1 pr-1">
                  <DropdownMenuCheckboxItem
                    className="flex-1"
                    checked={c.getIsVisible()}
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(v) => c.toggleVisibility(!!v)}
                  >
                    {label(c)}
                  </DropdownMenuCheckboxItem>
                  <button className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label={`Move ${label(c)} left`} onClick={() => moveColumn(c.id, -1)}>
                    <ArrowLeft className="size-3.5" />
                  </button>
                  <button className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg" aria-label={`Move ${label(c)} right`} onClick={() => moveColumn(c.id, 1)}>
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              ))}
            {hidableColumns.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setColumnVisibility({}); setColumnOrder([]); setColumnSizing({}); }}>
                  Reset layout
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="sm" className={cn(activeView && "border-brand/50 text-brand-soft-fg")}>
              <Bookmark /> {activeView ? savedViews.find((v) => v.id === activeView)?.name ?? "View" : "Views"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuItem onSelect={() => { applyState({ sorting: [], columnFilters: [], grouping: [], columnVisibility: {}, columnOrder: [], globalFilter: "" }); setActiveView(null); }}>
              {activeView === null ? <Check /> : <span className="size-4" />} Default view
            </DropdownMenuItem>
            {savedViews.filter((v) => v.mine).length > 0 && <DropdownMenuLabel>My views</DropdownMenuLabel>}
            {savedViews.filter((v) => v.mine).map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => { applyState(v.state); setActiveView(v.id); }}>
                {activeView === v.id ? <Check /> : <span className="size-4" />} {v.name}
                {v.shared && <span className="ml-auto text-[11px] text-fg-subtle">Shared</span>}
              </DropdownMenuItem>
            ))}
            {savedViews.filter((v) => !v.mine).length > 0 && <DropdownMenuLabel>Shared with the team</DropdownMenuLabel>}
            {savedViews.filter((v) => !v.mine).map((v) => (
              <DropdownMenuItem key={v.id} onSelect={() => { applyState(v.state); setActiveView(v.id); }}>
                {activeView === v.id ? <Check /> : <span className="size-4" />} {v.name}
              </DropdownMenuItem>
            ))}
            {onSaveView && (
              <>
                <DropdownMenuSeparator />
                <SaveViewForm onSave={async (name, shared) => { await onSaveView(name, shared, viewState); toast.success(`Saved view “${name}”`); }} />
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex items-center gap-2">
          {toolbar}
          <Button
            variant="ghost"
            size="icon"
            aria-label={density === "compact" ? "Comfortable rows" : "Compact rows"}
            title={density === "compact" ? "Comfortable rows" : "Compact rows"}
            onClick={() => setDensity(density === "compact" ? "comfortable" : "compact")}
          >
            {density === "compact" ? <Rows3 /> : <Rows4 />}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Export">
                <Download />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{selected.length ? `Export ${selected.length} selected` : `Export ${filteredCount} rows`}</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => exportRows("csv")}>CSV</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportRows("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Bulk action bar */}
      {selected.length > 0 && bulkActions && (
        <div className="flex items-center gap-2 rounded-lg border border-brand/30 bg-brand-soft px-3 py-1.5 text-[13px] text-brand-soft-fg">
          <span className="font-medium">{selected.length} selected</span>
          <span className="mx-1 h-4 w-px bg-brand/30" />
          {bulkActions.map((a) => (
            <Button
              key={a.label}
              variant={a.variant === "danger" ? "danger" : "secondary"}
              size="sm"
              className="h-7"
              onClick={async () => {
                await a.run(selected);
                setRowSelection({});
              }}
            >
              {a.icon}
              {a.label}
            </Button>
          ))}
          <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => setRowSelection({})}>
            Clear
          </Button>
        </div>
      )}

      {/* Table */}
      {rows.length === 0 && emptyState ? (
        emptyState
      ) : (
        <div className="relative overflow-auto rounded-lg border border-border bg-surface shadow-sm" style={{ maxHeight: "calc(100vh - 260px)" }}>
          <table className="w-full border-separate border-spacing-0 text-[13px]" style={{ minWidth: table.getTotalSize() }}>
            <thead className="sticky top-0 z-10">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h) => {
                    const sorted = h.column.getIsSorted();
                    return (
                      <th
                        key={h.id}
                        scope="col"
                        aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                        className="group relative border-b border-border bg-bg-subtle px-3 py-2 text-left text-[12px] font-medium text-fg-muted"
                        style={{ width: h.getSize(), ...stickyStyle(h.column.id), ...(stickyStyle(h.column.id) ? { zIndex: 11 } : {}) }}
                      >
                        {h.isPlaceholder ? null : h.column.getCanSort() ? (
                          <button
                            className="inline-flex items-center gap-1 hover:text-fg"
                            onClick={h.column.getToggleSortingHandler()}
                            title="Click to sort, Shift+click to add a sort"
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                            {sorted === "asc" ? <ArrowUp className="size-3.5" /> : sorted === "desc" ? <ArrowDown className="size-3.5" /> : <ChevronsUpDown className="size-3 opacity-0 group-hover:opacity-60" />}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                        {h.column.getCanResize() && (
                          <div
                            onMouseDown={h.getResizeHandler()}
                            onTouchStart={h.getResizeHandler()}
                            onDoubleClick={() => h.column.resetSize()}
                            className={cn("absolute right-0 top-0 h-full w-1.5 cursor-col-resize select-none touch-none hover:bg-brand/40", h.column.getIsResizing() && "bg-brand")}
                            role="separator"
                            aria-label={`Resize ${label(h.column)}`}
                          />
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => {
                if (row.getIsGrouped()) {
                  const col = table.getColumn(row.groupingColumnId!)!;
                  const v = row.groupingValue;
                  const fmt = col.columnDef.meta?.groupLabel;
                  return (
                    <tr key={row.id} className="bg-bg-subtle/60">
                      <td colSpan={row.getVisibleCells().length} className="border-b border-border px-3 py-2">
                        <button className="inline-flex items-center gap-1.5 text-[13px] font-medium" onClick={row.getToggleExpandedHandler()}>
                          {row.getIsExpanded() ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                          {fmt ? fmt(v) : String(v ?? "—") || "—"}
                          <span className="ml-1 rounded-full bg-neutral-soft px-1.5 text-[11px] text-fg-muted">{row.subRows.length}</span>
                        </button>
                      </td>
                    </tr>
                  );
                }
                return (
                  <tr
                    key={row.id}
                    data-state={row.getIsSelected() ? "selected" : undefined}
                    onClick={() => onRowClick?.(row.original)}
                    className={cn("group/row transition-colors", onRowClick && "cursor-pointer", "hover:[&>td]:bg-surface-hover data-[state=selected]:[&>td]:bg-brand-soft/60")}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const editor = cell.column.columnDef.meta?.editor;
                      return (
                        <td
                          key={cell.id}
                          className={cn("border-b border-border bg-surface px-3 align-middle", cellPad, cell.column.id === firstDataColId && "font-medium")}
                          style={{ width: cell.column.getSize(), maxWidth: cell.column.getSize(), ...stickyStyle(cell.column.id) }}
                        >
                          {canEdit && editor && onCellEdit ? (
                            <InlineEditor editor={editor} value={cell.getValue()} onCommit={(v) => handleEdit(row.original, cell.column.id, v)}>
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </InlineEditor>
                          ) : (
                            <div className="truncate">{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {table.getRowModel().rows.length === 0 && (
                <tr>
                  <td colSpan={table.getVisibleLeafColumns().length} className="px-3 py-12 text-center text-fg-muted">
                    No rows match these filters.{" "}
                    <button className="text-brand hover:underline" onClick={() => { setColumnFilters([]); setGlobalFilter(""); }}>
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer / pagination */}
      {rows.length > 0 && (
        <div className="flex items-center justify-between text-[12px] text-fg-muted">
          <span className="tabular-nums">
            {filteredCount} of {rows.length} row{rows.length === 1 ? "" : "s"}
          </span>
          {table.getPageCount() > 1 && (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
                <ChevronLeft />
              </Button>
              <span className="tabular-nums">
                Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
              </span>
              <Button variant="ghost" size="icon" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SaveViewForm({ onSave }: { onSave: (name: string, shared: boolean) => Promise<void> }) {
  const [name, setName] = React.useState("");
  const [shared, setShared] = React.useState(false);
  return (
    <form
      className="flex flex-col gap-2 p-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        await onSave(name.trim(), shared);
        setName("");
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Save current view as…" className="h-8 text-[13px]" aria-label="View name" />
      <label className="flex items-center gap-2 text-[12px] text-fg-muted">
        <Checkbox checked={shared} onCheckedChange={(v) => setShared(!!v)} /> Share with the project team
      </label>
      <Button size="sm" type="submit" disabled={!name.trim()}>
        Save view
      </Button>
    </form>
  );
}

function InlineEditor({
  editor, value, onCommit, children,
}: { editor: EditorMeta; value: unknown; onCommit: (v: unknown) => void; children: React.ReactNode }) {
  const [editing, setEditing] = React.useState(false);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  if (editor.type === "select") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild onClick={stop}>
          <button className="-mx-1 flex max-w-full items-center gap-1 rounded-md px-1 py-0.5 text-left hover:bg-neutral-soft focus-visible:bg-neutral-soft" aria-label="Edit value">
            <span className="truncate">{children}</span>
            <ChevronDown className="size-3 shrink-0 opacity-0 group-hover/row:opacity-50" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onClick={stop}>
          {editor.options.map((o) => (
            <DropdownMenuItem key={o.value} onSelect={() => o.value !== value && onCommit(o.value)}>
              {o.value === value ? <Check /> : <span className="size-4" />}
              {o.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  if (!editing) {
    return (
      <button
        className="-mx-1 block w-[calc(100%+8px)] truncate rounded-md px-1 py-0.5 text-left hover:bg-neutral-soft"
        onClick={(e) => { stop(e); setEditing(true); }}
        aria-label="Edit value"
      >
        {children}
      </button>
    );
  }

  const initial =
    editor.type === "date" && value ? new Date(value as string).toISOString().slice(0, 10) : value == null ? "" : String(value);
  return (
    <input
      autoFocus
      type={editor.type === "date" ? "date" : editor.type === "number" ? "number" : "text"}
      defaultValue={initial}
      onClick={stop}
      className="-mx-1 h-7 w-[calc(100%+8px)] rounded-md border border-ring bg-surface px-1 text-[13px] outline-none ring-3 ring-ring/20"
      onBlur={(e) => {
        setEditing(false);
        const raw = e.target.value;
        const v = editor.type === "number" ? (raw === "" ? null : Number(raw)) : editor.type === "date" ? (raw ? new Date(raw) : null) : raw;
        if (String(raw) !== String(initial)) onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setEditing(false);
      }}
    />
  );
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
