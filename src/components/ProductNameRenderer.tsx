import type { IRowNode } from 'ag-grid-community';
import type { CustomCellRendererProps } from 'ag-grid-react';
import type { OrderRow } from '../types';

interface ProductNameRendererProps extends CustomCellRendererProps<OrderRow, string> {
  onSearch?: (node: IRowNode<OrderRow>) => void;
}

/** 商品名称只读单元格：显示名称，右侧带搜索图标用于打开商品选择弹窗。 */
export default function ProductNameRenderer({ value, node, onSearch }: ProductNameRendererProps) {
  return (
    <div className="product-name-cell">
      <span className="product-name-text">{value ?? ''}</span>
      <button
        type="button"
        className="product-search-trigger"
        title="搜索并选择商品"
        aria-label="搜索并选择商品"
        onClick={(event) => {
          event.stopPropagation();
          onSearch?.(node);
        }}
      >
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <line x1="10.5" y1="10.5" x2="14" y2="14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
