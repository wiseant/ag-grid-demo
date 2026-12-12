import { useCallback, useRef, type RefObject } from 'react';
import type { GridApi, IRowNode } from 'ag-grid-community';
import type { GridRowBase, LogFn } from '../types';
import { setSnapshotSort } from '../SortableHeader';

interface UseSnapshotSortOptions<T extends GridRowBase> {
  apiRef: RefObject<GridApi<T> | null>;
  /** 同一页面多个表格时，箭头状态按 gridId 隔离。 */
  gridId: string;
  /** 固化顺序：同时更新业务 state 与 grid 内部 rowData。 */
  setGridData: (rows: T[]) => void;
  onLog?: LogFn;
}

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a == null) return 1;  // 空值始终最后
  if (b == null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'zh-CN', { numeric: true });
}

/**
 * 严格快照排序：点击列头排序后，把当前视觉顺序固化到数据模型并清除 sortModel。
 * 之后新增/修改/删除都不再自动重排——Handsontable 早期版本的语义。
 *
 * 与基线的差异：固化时读全量节点并自己按 columnState 比较，
 * 不再用 forEachNodeAfterFilterAndSort——那个 API 在启用过滤时只返回过滤通过的节点，
 * 会把未过滤的行从数据模型里丢掉。
 */
export function useSnapshotSort<T extends GridRowBase>({
  apiRef,
  gridId,
  setGridData,
  onLog,
}: UseSnapshotSortOptions<T>) {
  const freezingRef = useRef(false);

  const onSortChanged = useCallback(() => {
    const api = apiRef.current;
    if (!api || freezingRef.current) return;

    const columnState = api.getColumnState();
    const activeSorts = columnState
      .filter((column) => column.sort && column.colId)
      .sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0));
    if (activeSorts.length === 0) return; // 取消排序由 SortableHeader 同步清箭头

    freezingRef.current = true;
    const primary = activeSorts[0];
    setSnapshotSort(gridId, {
      colId: primary.colId!,
      direction: primary.sort === 'asc' ? 'asc' : 'desc',
    });

    const nodes: IRowNode<T>[] = [];
    api.forEachNode((node) => nodes.push(node));

    const orderedNodes = nodes.slice().sort((left, right) => {
      if (Boolean(left.data?.spare) !== Boolean(right.data?.spare)) {
        return left.data?.spare ? 1 : -1; // 哨兵行永远最后
      }
      for (const column of activeSorts) {
        const field = column.colId!;
        const leftValue = left.data ? (left.data as unknown as Record<string, unknown>)[field] : undefined;
        const rightValue = right.data ? (right.data as unknown as Record<string, unknown>)[field] : undefined;
        let compared = compareValues(leftValue, rightValue);
        if (column.sort === 'desc') compared = -compared;
        if (compared !== 0) return compared;
      }
      return 0;
    });

    const ordered = orderedNodes
      .map((node) => node.data)
      .filter((data): data is T => Boolean(data));

    setGridData(ordered);
    api.applyColumnState({
      state: columnState.map((column) => ({ colId: column.colId, sort: null })),
    });
    onLog?.(`排序已固化为快照（${ordered.length} 行），后续增删改不再重排`);
    queueMicrotask(() => { freezingRef.current = false; });
  }, [apiRef, gridId, setGridData, onLog]);

  return { onSortChanged };
}
