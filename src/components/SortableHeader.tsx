import { useSyncExternalStore } from 'react';
import type { CustomHeaderProps } from 'ag-grid-react';

export interface SnapshotSort {
  colId: string;
  direction: 'asc' | 'desc';
}

// 模块级 store：AG Grid 在独立 React 树里渲染列头，Context 穿不进去，
// 用外部 store + useSyncExternalStore 让列头组件直接订阅排序状态。
let currentSort: SnapshotSort | null = null;
const listeners = new Set<() => void>();

export function setSnapshotSort(next: SnapshotSort | null) {
  currentSort = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function getSnapshot() {
  return currentSort;
}

/**
 * 自定义列头：箭头由 snapshotSort（快照排序状态）绘制，不从 sortModel 读——
 * 因为固化排序后 sortModel 会被清除，原生箭头会消失。
 */
export default function SortableHeader(props: CustomHeaderProps) {
  const { displayName, column, enableSorting, setSort } = props;
  const snapshotSort = useSyncExternalStore(subscribe, getSnapshot);

  const active = snapshotSort?.colId === column.getColId();
  const arrow = active ? (snapshotSort!.direction === 'asc' ? '↑' : '↓') : '';

  // sortModel 固化后被清除，progressSort 会永远从 none→asc。
  // 自己维护三态循环：无 → 升序 → 降序 → 无。
  // 箭头状态先同步更新，不等 onSortChanged：清空 sortModel 的二次事件时序不稳定。
  const cycleSort = () => {
    const colId = column.getColId();
    if (!active) {
      setSnapshotSort({ colId, direction: 'asc' });
      setSort('asc');
      return;
    }
    if (snapshotSort!.direction === 'asc') {
      setSnapshotSort({ colId, direction: 'desc' });
      setSort('desc');
      return;
    }
    setSnapshotSort(null);
    setSort(null);
  };

  return (
    <div
      className={`sortable-header${enableSorting ? ' is-sortable' : ''}`}
      onClick={enableSorting ? cycleSort : undefined}
      title={enableSorting ? '点击排序：升序 → 降序 → 取消（对当前数据快照生效）' : undefined}
    >
      <span className="sortable-header-label">{displayName}</span>
      {arrow && <span className="sortable-header-arrow">{arrow}</span>}
    </div>
  );
}
