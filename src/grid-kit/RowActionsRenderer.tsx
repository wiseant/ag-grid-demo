import type { IRowNode } from 'ag-grid-community';
import type { CustomCellRendererProps } from 'ag-grid-react';
import type { GridRowBase } from './types';

interface RowActionsRendererParams<T extends GridRowBase> extends CustomCellRendererProps<T> {
  onInsertAbove: (node: IRowNode<T>) => void;
  onDelete: (node: IRowNode<T>) => void;
}

/** 行操作列：上方插入 / 删除；哨兵空行不显示按钮。 */
export default function RowActionsRenderer<T extends GridRowBase>(props: RowActionsRendererParams<T>) {
  const { node, data, onInsertAbove, onDelete } = props;
  if (data?.spare) return null;

  return (
    <div className="row-actions">
      <button
        type="button"
        title="在当前行上方插入一行"
        aria-label="在当前行上方插入一行"
        onClick={(event) => { event.stopPropagation(); onInsertAbove(node); }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M8 2v12M2 8h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        title="删除当前行"
        aria-label="删除当前行"
        onClick={(event) => { event.stopPropagation(); onDelete(node); }}
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path d="M3 4h10M6 4V2.5h4V4M4.5 4l.6 9h5.8l.6-9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      </button>
    </div>
  );
}
