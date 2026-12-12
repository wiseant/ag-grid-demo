import { useCallback, useMemo, type RefObject } from 'react';
import type { ColDef, GridApi, IRowNode } from 'ag-grid-community';
import type { GridRowBase, LogFn } from '../types';
import RowActionsRenderer from '../RowActionsRenderer';

interface UseRowActionsOptions<T extends GridRowBase> {
  apiRef: RefObject<GridApi<T> | null>;
  createBlankRow: () => T;
  onChanged?: () => void;
  onLog?: LogFn;
}

/** 行操作：当前行上方插入 / 删除当前行。 */
export function useRowActions<T extends GridRowBase>({
  apiRef,
  createBlankRow,
  onChanged,
  onLog,
}: UseRowActionsOptions<T>) {
  const insertRowAbove = useCallback((node: IRowNode<T>) => {
    const api = apiRef.current;
    if (!api) return;
    let dataIndex = -1;
    api.forEachNode((candidate, index) => {
      if (candidate === node) dataIndex = index;
    });
    const newRow = createBlankRow();
    newRow.spare = false;
    api.applyTransaction({ add: [newRow], addIndex: dataIndex >= 0 ? dataIndex : null });
    onChanged?.();
    onLog?.(`在 row-index=${node.rowIndex} 行上方插入新行（数据索引 ${dataIndex}）`);
  }, [apiRef, createBlankRow, onChanged, onLog]);

  const deleteRow = useCallback((node: IRowNode<T>) => {
    const api = apiRef.current;
    if (!api || !node.data || node.data.spare) return;
    api.applyTransaction({ remove: [node.data] });
    onChanged?.();
    onLog?.(`删除行：${node.data.id}`);
  }, [apiRef, onChanged, onLog]);

  const actionsColumn = useMemo<ColDef<T>>(() => ({
    colId: 'actions',
    headerName: '操作',
    pinned: 'right',
    width: 84,
    sortable: false,
    filter: false,
    resizable: false,
    editable: false,
    cellRenderer: RowActionsRenderer,
    cellRendererParams: {
      onInsertAbove: (node: IRowNode<T>) => insertRowAbove(node),
      onDelete: (node: IRowNode<T>) => deleteRow(node),
    },
  }), [insertRowAbove, deleteRow]);

  return { insertRowAbove, deleteRow, actionsColumn };
}
