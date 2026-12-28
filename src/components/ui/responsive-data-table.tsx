import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

export interface ResponsiveDataTableColumn<T> {
  key: string;
  label: ReactNode;
  className?: string;
  render: (row: T) => ReactNode;
}

interface ResponsiveDataTableProps<T> {
  ariaLabel: string;
  rows: T[];
  columns: ResponsiveDataTableColumn<T>[];
  getRowId: (row: T) => string;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  emptyMessage?: string;
  renderMobileCard: (row: T) => ReactNode;
  rowActions?: (row: T) => ReactNode;
  selectedIds?: Set<string>;
  onToggleRow?: (rowId: string) => void;
  onToggleAll?: (rowIds: string[]) => void;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
}

export function ResponsiveDataTable<T>({
  ariaLabel,
  rows,
  columns,
  getRowId,
  isLoading = false,
  isError = false,
  errorMessage = "Data tidak dapat dimuat.",
  emptyMessage = "Belum ada data.",
  renderMobileCard,
  rowActions,
  selectedIds,
  onToggleRow,
  onToggleAll,
  page,
  pageSize,
  total,
  onPageChange,
}: ResponsiveDataTableProps<T>) {
  const selectable = Boolean(selectedIds && onToggleRow);
  const allSelected = selectable && rows.length > 0 && rows.every((row) => selectedIds?.has(getRowId(row)));
  const rowIds = rows.map(getRowId);
  const totalPages = page && pageSize && typeof total === "number"
    ? Math.max(1, Math.ceil(total / pageSize))
    : undefined;
  const rangeStart = page && pageSize && typeof total === "number" && total > 0
    ? (page - 1) * pageSize + 1
    : 0;
  const rangeEnd = page && pageSize && typeof total === "number"
    ? Math.min(page * pageSize, total)
    : rows.length;

  return (
    <>
      <div className="hidden overflow-x-auto rounded-md border md:block">
        <Table aria-label={ariaLabel}>
          <TableHeader>
            <TableRow>
              {selectable && (
                <TableHead className="w-12">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={() => onToggleAll?.(rowIds)}
                    aria-label={`Pilih semua ${ariaLabel}`}
                  />
                </TableHead>
              )}
              {columns.map((column) => (
                <TableHead key={column.key} className={column.className}>{column.label}</TableHead>
              ))}
              {rowActions && <TableHead className="w-44 text-right">Aksi</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0)} className="h-24 text-center text-muted-foreground">
                  <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Memuat data...
                </TableCell>
              </TableRow>
            ) : isError ? (
              <TableRow>
                <TableCell colSpan={columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0)} role="alert" className="h-24 text-center text-destructive">
                  {errorMessage}
                </TableCell>
              </TableRow>
            ) : rows.length ? (
              rows.map((row) => {
                const rowId = getRowId(row);
                return (
                  <TableRow key={rowId} data-state={selectedIds?.has(rowId) ? "selected" : undefined}>
                    {selectable && (
                      <TableCell>
                        <Checkbox
                          checked={selectedIds?.has(rowId)}
                          onCheckedChange={() => onToggleRow?.(rowId)}
                          aria-label={`Pilih baris ${rowId}`}
                        />
                      </TableCell>
                    )}
                    {columns.map((column) => (
                      <TableCell key={column.key} className={column.className}>{column.render(row)}</TableCell>
                    ))}
                    {rowActions && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">{rowActions(row)}</div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0)} className="h-24 text-center text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-3 md:hidden">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Memuat data...</p>
        ) : isError ? (
          <p role="alert" className="py-8 text-center text-sm text-destructive">{errorMessage}</p>
        ) : rows.length ? (
          rows.map((row) => <div key={getRowId(row)}>{renderMobileCard(row)}</div>)
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
        )}
      </div>

      {page && pageSize && totalPages && onPageChange && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>{typeof total === "number" && total > 0 ? `${rangeStart}-${rangeEnd} dari ${total}` : "0 data"}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
              <ChevronLeft className="mr-1 h-4 w-4" />Sebelumnya
            </Button>
            <span className="px-1">Halaman {page} dari {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
              Berikutnya<ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
