import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import type { Column, GridApi, IRowNode } from 'ag-grid-community';
import type { GridRowBase, LogFn, PasteValueParser } from '../types';
import { escapeTsvCell, parseTsv } from '../utils';

interface CopyRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

interface UseGridClipboardOptions<T extends GridRowBase> {
  apiRef: RefObject<GridApi<T> | null>;
  gridWrapRef: RefObject<HTMLDivElement | null>;
  createBlankRow: () => T;
  parseValue?: PasteValueParser;
  /** 写入前：已锁定的目标节点（含哨兵行），此时转正不会影响 Excel 行序。 */
  onBeforeWrite?: (nodes: IRowNode<T>[]) => void;
  /** 写入后：目标节点 + 本次实际写入的字段集合，业务可做商品反查、联动协调、补哨兵行。 */
  onAfterWrite?: (nodes: IRowNode<T>[], fields: Set<string>) => void;
  onLog?: LogFn;
  onStatus?: (message: string) => void;
}

/**
 * MIT 版自带选区复制 / Excel 粘贴：
 * - AG Grid v37 的 CellSelectionModule / ClipboardModule 属于 Enterprise，这里全部自己实现。
 * - 选区高亮直接操作 DOM class，不用 refreshCells（force 重建 DOM 会吞拖拽事件）。
 * - 粘贴先锁定已有目标节点再增行，避免 postSortRows 改变显示顺序导致 Excel 行序颠倒。
 */
export function useGridClipboard<T extends GridRowBase>({
  apiRef,
  gridWrapRef,
  createBlankRow,
  parseValue,
  onBeforeWrite,
  onAfterWrite,
  onLog,
  onStatus,
}: UseGridClipboardOptions<T>) {
  const [copyRange, setCopyRange] = useState<CopyRange | null>(null);
  const copyRangeRef = useRef<CopyRange | null>(null);
  const draggingRef = useRef(false);
  const pasteSyncRef = useRef(false);

  const updateCopyRange = useCallback((next: CopyRange | null) => {
    copyRangeRef.current = next;
    setCopyRange(next);
  }, []);

  const getCellPosition = useCallback((target: EventTarget | null) => {
    const api = apiRef.current;
    if (!api || !(target instanceof HTMLElement)) return null;
    if (target.closest('button, input, textarea, select')) return null;
    const cell = target.closest('.ag-cell') as HTMLElement | null;
    if (!cell || cell.classList.contains('ag-header-cell')) return null;
    // AG Grid 行号在父级 .ag-row，.ag-cell 自己没有 row-index。
    const rowIndex = Number(cell.closest('.ag-row')?.getAttribute('row-index'));
    const colId = cell.getAttribute('col-id');
    if (!Number.isFinite(rowIndex) || !colId) return null;
    const colIndex = api.getAllDisplayedColumns().findIndex((column) => column.getColId() === colId);
    if (colIndex < 0) return null;
    return { row: rowIndex, col: colIndex };
  }, [apiRef]);

  const onMouseDown = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    const position = getCellPosition(event.target);
    if (!position) return;
    draggingRef.current = true;
    updateCopyRange({
      startRow: position.row,
      endRow: position.row,
      startCol: position.col,
      endCol: position.col,
    });
  }, [getCellPosition, updateCopyRange]);

  const applyHighlight = useCallback(() => {
    const element = gridWrapRef.current;
    if (!element) return;
    const range = copyRangeRef.current;
    const columns = apiRef.current?.getAllDisplayedColumns() ?? [];
    const minRow = range ? Math.min(range.startRow, range.endRow) : -1;
    const maxRow = range ? Math.max(range.startRow, range.endRow) : -1;
    const minCol = range ? Math.min(range.startCol, range.endCol) : -1;
    const maxCol = range ? Math.max(range.startCol, range.endCol) : -1;

    element.querySelectorAll('.ag-cell').forEach((cell) => {
      const rowIndex = Number(cell.closest('.ag-row')?.getAttribute('row-index'));
      const colIndex = columns.findIndex((column) => column.getColId() === cell.getAttribute('col-id'));
      const inRange = Boolean(range)
        && rowIndex >= minRow && rowIndex <= maxRow
        && colIndex >= minCol && colIndex <= maxCol;
      cell.classList.toggle('copy-range-cell', inRange);
    });
  }, [apiRef, gridWrapRef]);

  // 拖拽时用 mousemove + elementFromPoint 反查当前单元格，绕开 AG Grid 对 mouseover 的消费。
  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (!draggingRef.current) return;
      const element = document.elementFromPoint(event.clientX, event.clientY);
      const position = getCellPosition(element);
      const current = copyRangeRef.current;
      if (!position || !current) return;
      updateCopyRange({ ...current, endRow: position.row, endCol: position.col });
    };
    const stopDragging = () => { draggingRef.current = false; };
    window.addEventListener('mousemove', handleMouseMove, true);
    window.addEventListener('mouseup', stopDragging);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove, true);
      window.removeEventListener('mouseup', stopDragging);
    };
  }, [getCellPosition, updateCopyRange]);

  useEffect(() => { applyHighlight(); }, [copyRange, applyHighlight]);

  const getCellTextForCopy = useCallback((api: GridApi<T>, node: IRowNode<T>, column: Column<T>) => {
    const colDef = column.getColDef();
    const field = colDef.field;
    const data = node.data;
    const value = field && data ? (data as unknown as Record<string, unknown>)[field] : undefined;
    const formatter = colDef.valueFormatter as ((params: unknown) => string | null | undefined) | undefined;
    const text = typeof formatter === 'function'
      ? formatter({ value, data, node, colDef, column, api })
      : value;
    return text == null ? '' : String(text);
  }, []);

  const onCopy = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('input, textarea')) return;
    const api = apiRef.current;
    const range = copyRangeRef.current;
    if (!api || !range) return;

    const displayed = api.getAllDisplayedColumns();
    const fromRow = Math.min(range.startRow, range.endRow);
    const toRow = Math.max(range.startRow, range.endRow);
    const fromCol = Math.min(range.startCol, range.endCol);
    const toCol = Math.max(range.startCol, range.endCol);
    const columns = displayed.slice(fromCol, toCol + 1);
    if (columns.length === 0) return;

    const lines: string[] = [];
    for (let rowIndex = fromRow; rowIndex <= toRow; rowIndex += 1) {
      const node = api.getDisplayedRowAtIndex(rowIndex);
      if (!node) {
        lines.push('');
        continue;
      }
      lines.push(columns.map((column) => escapeTsvCell(getCellTextForCopy(api, node, column))).join('\t'));
    }

    event.clipboardData.setData('text/plain', lines.join('\n'));
    event.preventDefault();
    const message = `已复制选区 ${toRow - fromRow + 1} 行 × ${columns.length} 列到剪贴板`;
    onStatus?.(message);
    onLog?.(message);
  }, [apiRef, getCellTextForCopy, onLog, onStatus]);

  const parseCellValue = useCallback((field: string | undefined, raw: string) => {
    return parseValue ? parseValue(field, raw) : raw;
  }, [parseValue]);

  const onPaste = useCallback((event: ClipboardEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('input, textarea')) return;
    const api = apiRef.current;
    if (!api) return;
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;

    event.preventDefault();
    const data = parseTsv(text);
    if (data.length === 0) return;

    const focused = api.getFocusedCell();
    if (!focused) {
      onStatus?.('请先点选表格中的某个单元格再粘贴');
      return;
    }

    const startRow = focused.rowIndex;
    // Excel 列与表格可见列一一对应：从聚焦列开始连续取 N 列，只读列也占位但跳过写入。
    const columns: Column<T>[] = [];
    let column: Column<T> | null = focused.column as Column<T>;
    for (let index = 0; index < data[0].length && column; index += 1) {
      columns.push(column);
      column = api.getDisplayedColAfter(column);
    }

    // 增行前锁定已有目标节点；业务可用 onBeforeWrite 把命中的哨兵行当场转正。
    const existingTargets: IRowNode<T>[] = [];
    for (let index = 0; index < data.length; index += 1) {
      const node = api.getDisplayedRowAtIndex(startRow + index);
      if (node?.data) existingTargets.push(node);
    }
    onBeforeWrite?.(existingTargets);

    const rowsToAdd = data.length - existingTargets.length;
    let addedNodes: IRowNode<T>[] = [];
    if (rowsToAdd > 0) {
      const addedRows = Array.from({ length: rowsToAdd }, () => {
        const row = createBlankRow();
        row.spare = false;
        return row;
      });
      const transaction = api.applyTransaction({ add: addedRows });
      addedNodes = transaction?.add ?? [];
      const message = `自行解析粘贴 ${data.length} 行 × ${data[0].length} 列，自动增行 ${rowsToAdd} 行`;
      onStatus?.(message);
      onLog?.(message);
    } else {
      onStatus?.(`已粘贴 ${data.length} 行到已有区域`);
    }

    // targetNodes 与增行后的显示顺序解耦，严格按 Excel 行序。
    const targetNodes: IRowNode<T>[] = [...existingTargets, ...addedNodes];
    const skipped: string[] = [];
    const pastedFields = new Set<string>();

    pasteSyncRef.current = true;
    try {
      columns.forEach((currentColumn, columnIndex) => {
        const colDef = currentColumn.getColDef();
        const field = colDef.field;
        if (colDef.editable === false) {
          if (field) skipped.push(String(colDef.headerName ?? field));
          return;
        }
        if (!field) return;
        pastedFields.add(field);
        data.forEach((clipboardRow, rowIndex) => {
          const node = targetNodes[rowIndex];
          if (!node?.data) return;
          const value = parseCellValue(field, clipboardRow[columnIndex] ?? '');
          if ((node.data as unknown as Record<string, unknown>)[field] !== value) {
            node.setDataValue(field, value, 'paste');
          }
        });
      });
    } finally {
      pasteSyncRef.current = false;
    }

    if (skipped.length) onLog?.(`只读列已忽略粘贴值：${skipped.join('、')}`);
    onAfterWrite?.(targetNodes, pastedFields);
    onLog?.('paste 完成，数据已写入并按行协调');
  }, [apiRef, createBlankRow, onBeforeWrite, onAfterWrite, onLog, onStatus, parseCellValue]);

  return {
    onPaste,
    onCopy,
    onMouseDown,
    applyHighlight,
    isPasting: () => pasteSyncRef.current,
  };
}
