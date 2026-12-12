import { useCallback } from 'react';
import type { GridApi, IRowNode, PostSortRowsParams, RowClassParams } from 'ag-grid-community';
import type { RefObject } from 'react';
import type { GridRowBase } from '../types';

interface UseSpareRowOptions<T extends GridRowBase> {
  apiRef: RefObject<GridApi<T> | null>;
  createBlankRow: () => T;
  /** 判断一行是否已被用户填入内容；不传则用通用规则（排除 id/spare/enabled）。 */
  isFilled?: (data: T) => boolean;
  onChanged?: () => void;
}

const defaultIsFilled = <T extends GridRowBase>(data: T): boolean =>
  Object.entries(data as unknown as Record<string, unknown>)
    .filter(([key]) => key !== 'id' && key !== 'spare' && key !== 'enabled')
    .some(([, value]) => value !== null && value !== undefined && value !== '');

/**
 * 末尾哨兵空行：保证表格末尾始终有一个空行；用户填入内容后转正并补新行。
 * postSortRows 把哨兵行固定在最后，即使处于排序状态。
 */
export function useSpareRow<T extends GridRowBase>({
  apiRef,
  createBlankRow,
  isFilled,
  onChanged,
}: UseSpareRowOptions<T>) {
  const filled = isFilled ?? defaultIsFilled;

  /** 把一个哨兵节点转正（直接改标记 + redrawRows，让 getRowClass 重新计算）。 */
  const promoteNode = useCallback((node: IRowNode<T>) => {
    const api = apiRef.current;
    if (!api || !node.data?.spare) return;
    node.data.spare = false;
    api.redrawRows({ rowNodes: [node] });
  }, [apiRef]);

  const ensureTrailingBlankRow = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;

    let spareNode: IRowNode<T> | undefined;
    api.forEachNode((node) => {
      if (node.data?.spare) spareNode = node;
    });

    if (spareNode) {
      if (!filled(spareNode.data!)) return; // 仍是空行，不用补
      promoteNode(spareNode);
    }

    api.applyTransaction({ add: [createBlankRow()] });
    onChanged?.();
  }, [apiRef, createBlankRow, filled, promoteNode, onChanged]);

  const postSortRows = useCallback((params: PostSortRowsParams<T>) => {
    const spare: IRowNode<T>[] = [];
    const normal: IRowNode<T>[] = [];
    params.nodes.forEach((node) => (node.data?.spare ? spare : normal).push(node));
    if (spare.length === 0) return;
    params.nodes.length = 0;
    normal.forEach((node) => params.nodes.push(node));
    spare.forEach((node) => params.nodes.push(node));
  }, []);

  const getRowClass = useCallback((params: RowClassParams<T>) => (params.data?.spare ? 'spare-row' : ''), []);

  return { ensureTrailingBlankRow, promoteNode, postSortRows, getRowClass };
}
