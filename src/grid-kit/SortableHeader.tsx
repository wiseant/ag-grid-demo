import { useRef, useSyncExternalStore } from 'react';
import type { CustomHeaderProps } from 'ag-grid-react';

export interface SnapshotSort {
  colId: string;
  direction: 'asc' | 'desc';
}

interface SortStore {
  current: SnapshotSort | null;
  listeners: Set<() => void>;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => SnapshotSort | null;
}

/**
 * 排序箭头状态按 gridId 隔离：同一页面并存三个表格时互不串状态。
 * AG Grid 列头在独立 React 树里渲染，Context 穿不进去，用外部 store + useSyncExternalStore。
 */
const stores = new Map<string, SortStore>();

function getStore(gridId: string): SortStore {
  let store = stores.get(gridId);
  if (!store) {
    store = {
      current: null,
      listeners: new Set(),
      subscribe: (listener) => {
        store!.listeners.add(listener);
        return () => store!.listeners.delete(listener);
      },
      getSnapshot: () => store!.current,
    };
    stores.set(gridId, store);
  }
  return store;
}

export function setSnapshotSort(gridId: string, next: SnapshotSort | null) {
  const store = getStore(gridId);
  store.current = next;
  store.listeners.forEach((listener) => listener());
}

export function clearSnapshotSort(gridId: string) {
  setSnapshotSort(gridId, null);
}

function readGridId(props: CustomHeaderProps): string {
  const params = props.column.getColDef().headerComponentParams as { gridId?: string } | undefined;
  return params?.gridId ?? 'default';
}

/**
 * 自定义列头：箭头由 snapshotSort 绘制，不从 sortModel 读——
 * 固化排序后 sortModel 会被清除，原生箭头会消失。
 */
export default function SortableHeader(props: CustomHeaderProps) {
  const { displayName, column, enableSorting, enableFilterButton, enableFilterIcon, setSort, showFilter } = props;
  const gridId = readGridId(props);
  const store = getStore(gridId);
  const snapshotSort = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const filterButtonRef = useRef<HTMLButtonElement>(null);
  const canFilter = Boolean(enableFilterButton || enableFilterIcon);

  const active = snapshotSort?.colId === column.getColId();
  const arrow = active ? (snapshotSort!.direction === 'asc' ? '↑' : '↓') : '';

  // sortModel 固化后被清除，progressSort 会永远从 none→asc。
  // 自己维护三态循环：无 → 升序 → 降序 → 无。
  // 箭头状态先同步更新，不等 onSortChanged：清空 sortModel 的二次事件时序不稳定。
  const cycleSort = () => {
    const colId = column.getColId();
    if (!active) {
      setSnapshotSort(gridId, { colId, direction: 'asc' });
      setSort('asc');
      return;
    }
    if (snapshotSort!.direction === 'asc') {
      setSnapshotSort(gridId, { colId, direction: 'desc' });
      setSort('desc');
      return;
    }
    setSnapshotSort(gridId, null);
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
      {canFilter && (
        <button
          ref={filterButtonRef}
          type="button"
          className="sortable-header-filter"
          title="过滤"
          aria-label={`过滤 ${displayName}`}
          onClick={(event) => {
            event.stopPropagation();
            if (filterButtonRef.current) showFilter(filterButtonRef.current);
          }}
        >
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M2 3h12l-4.5 5.2V13L6.5 11V8.2L2 3Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}
