import { useCallback, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { themeQuartz, type CellValueChangedEvent, type ColDef, type GetRowIdParams, type GridApi, type IRowNode, type RowClassParams } from 'ag-grid-community';
import type { GridRowBase, LogFn, PasteValueParser } from './types';
import SortableHeader from './SortableHeader';
import { useGridClipboard } from './hooks/useGridClipboard';
import { useRowActions } from './hooks/useRowActions';
import { useSnapshotSort } from './hooks/useSnapshotSort';
import { useSpareRow } from './hooks/useSpareRow';
import { isManualSource } from './hooks/useCellLinkage';

export interface DataGridSheetProps<T extends GridRowBase> {
  gridId: string;
  initialRowData: T[];
  columnDefs: ColDef<T>[];
  createBlankRow: () => T;
  /** 哨兵行判定；不传用通用规则（排除 id/spare/enabled 后任一字段非空）。 */
  isSpareFilled?: (data: T) => boolean;
  enableSpareRow?: boolean;
  enableRowActions?: boolean;
  enableClipboard?: boolean;
  enableSnapshotSort?: boolean;
  height?: number | string;
  pagination?: boolean;
  paginationPageSize?: number;
  /** 传数组则显示分页大小下拉；不传则隐藏选择器（单据明细默认不需要）。 */
  paginationPageSizes?: number[];
  parsePastedValue?: PasteValueParser;
  onCellValueChanged?: (event: CellValueChangedEvent<T>, isPasting: boolean) => void;
  /** 粘贴写入完成后，业务可做商品反查、联动协调、统计刷新。 */
  onPasted?: (nodes: IRowNode<T>[], fields: Set<string>) => void;
  onLog?: LogFn;
  onStatus?: (message: string) => void;
  onRowsChange?: (rows: T[]) => void;
  onGridReady?: (api: GridApi<T>) => void;
  getRowClass?: (params: RowClassParams<T>) => string;
}

const gridTheme = themeQuartz.withParams({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 13,
  headerFontSize: 13,
});

/**
 * 通用表格薄壳：只承载与业务字段无关的横切能力。
 * 业务差异（列定义、公式、商品能力、主表）完全由调用方提供。
 */
export default function DataGridSheet<T extends GridRowBase>({
  gridId,
  initialRowData,
  columnDefs,
  createBlankRow,
  isSpareFilled,
  enableSpareRow = false,
  enableRowActions = true,
  enableClipboard = true,
  enableSnapshotSort = true,
  height = 400,
  pagination = false,
  paginationPageSize = 10,
  paginationPageSizes,
  parsePastedValue,
  onCellValueChanged,
  onPasted,
  onLog,
  onStatus,
  onRowsChange,
  onGridReady,
  getRowClass,
}: DataGridSheetProps<T>) {
  const [rowData, setRowData] = useState<T[]>(initialRowData);
  const apiRef = useRef<GridApi<T> | null>(null);
  const gridWrapRef = useRef<HTMLDivElement>(null);

  const setGridData = useCallback((rows: T[]) => {
    setRowData(rows);
    apiRef.current?.setGridOption('rowData', rows);
    onRowsChange?.(rows);
  }, [onRowsChange]);

  const spare = useSpareRow<T>({
    apiRef, createBlankRow, isFilled: isSpareFilled,
  });

  const beforeWrite = useCallback((nodes: IRowNode<T>[]) => {
    if (enableSpareRow) nodes.forEach((node) => spare.promoteNode(node));
  }, [enableSpareRow, spare]);

  const afterWrite = useCallback((nodes: IRowNode<T>[], fields: Set<string>) => {
    onPasted?.(nodes, fields);
    if (enableSpareRow) spare.ensureTrailingBlankRow();
  }, [onPasted, enableSpareRow, spare]);

  const clipboard = useGridClipboard<T>({
    apiRef, gridWrapRef, createBlankRow,
    parseValue: parsePastedValue,
    onBeforeWrite: beforeWrite,
    onAfterWrite: afterWrite,
    onLog, onStatus,
  });

  const rowActions = useRowActions<T>({ apiRef, createBlankRow, onLog });
  const sort = useSnapshotSort<T>({ apiRef, gridId, setGridData, onLog });

  const resolvedColumnDefs = useMemo<ColDef<T>[]>(() => {
    const injected = columnDefs.map((column) => {
      if (column.sortable === false || column.headerComponent) return column;
      return {
        ...column,
        headerComponent: SortableHeader,
        headerComponentParams: {
          ...(column.headerComponentParams as Record<string, unknown> | undefined),
          gridId,
        },
      };
    });
    return enableRowActions ? [...injected, rowActions.actionsColumn] : injected;
  }, [columnDefs, gridId, enableRowActions, rowActions.actionsColumn]);

  const defaultColDef = useMemo(() => ({ sortable: true, resizable: true, filter: true }), []);
  const getRowId = useCallback((params: GetRowIdParams<T>) => params.data.id, []);

  const combinedRowClass = useCallback((params: RowClassParams<T>) => {
    const base = enableSpareRow ? spare.getRowClass(params) : '';
    const extra = getRowClass?.(params) ?? '';
    return [base, extra].filter(Boolean).join(' ');
  }, [enableSpareRow, spare, getRowClass]);

  const handleCellValueChanged = useCallback((event: CellValueChangedEvent<T>) => {
    onCellValueChanged?.(event, clipboard.isPasting());
    if (enableSpareRow && event.node.data?.spare && isManualSource(event.source) && !clipboard.isPasting()) {
      spare.ensureTrailingBlankRow();
    }
  }, [onCellValueChanged, enableSpareRow, clipboard, spare]);

  const handleGridReady = useCallback((params: { api: GridApi<T> }) => {
    apiRef.current = params.api;
    if (enableSpareRow) spare.ensureTrailingBlankRow();
    onGridReady?.(params.api);
  }, [enableSpareRow, spare, onGridReady]);

  return (
    <div
      ref={gridWrapRef}
      className="grid-wrap"
      style={{ height }}
      onPaste={enableClipboard ? clipboard.onPaste : undefined}
      onCopy={enableClipboard ? clipboard.onCopy : undefined}
      onMouseDown={enableClipboard ? clipboard.onMouseDown : undefined}
    >
      <AgGridReact<T>
        theme={gridTheme}
        rowData={rowData}
        columnDefs={resolvedColumnDefs}
        defaultColDef={defaultColDef}
        getRowId={getRowId}
        getRowClass={combinedRowClass}
        postSortRows={enableSpareRow ? spare.postSortRows : undefined}
        onCellValueChanged={handleCellValueChanged}
        onSortChanged={enableSnapshotSort ? sort.onSortChanged : undefined}
        onBodyScroll={clipboard.applyHighlight}
        onGridReady={handleGridReady}
        animateRows
        stopEditingWhenCellsLoseFocus
        pagination={pagination}
        paginationPageSize={paginationPageSize}
        paginationPageSizeSelector={paginationPageSizes ?? false}
      />
    </div>
  );
}
