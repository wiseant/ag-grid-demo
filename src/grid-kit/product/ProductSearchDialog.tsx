import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { PRODUCTS, type ProductOption } from '../../types';

type StockOperator = '=' | '>' | '>=' | '<' | '<=';

interface ProductSearchDialogProps {
  /** 当前表格行对应的商品；不传或为 null 时，顶部当前商品区域完全不渲染。 */
  currentProduct?: ProductOption | null;
  products?: ProductOption[];
  pageSize?: number;
  onConfirm: (product: ProductOption) => void;
  onCancel: () => void;
}

interface Filters {
  code: string;
  name: string;
  spec: string;
  operator: StockOperator;
  stock: string;
}

const EMPTY_FILTERS: Filters = { code: '', name: '', spec: '', operator: '>=', stock: '' };

/** 商品选择弹窗：条件过滤 + 客户端分页 + 单选高亮 + 确定/取消。 */
export default function ProductSearchDialog({
  currentProduct = null,
  products = PRODUCTS,
  pageSize = 5,
  onConfirm,
  onCancel,
}: ProductSearchDialogProps) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const stockRaw = filters.stock.trim();
  const stockNumber = Number(stockRaw);
  const stockActive = stockRaw !== '' && Number.isFinite(stockNumber);

  const filtered = useMemo(() => {
    const code = filters.code.trim().toLowerCase();
    const name = filters.name.trim().toLowerCase();
    const spec = filters.spec.trim().toLowerCase();

    return products.filter((product) => {
      if (code && !product.code.toLowerCase().includes(code)) return false;
      if (name && !product.name.toLowerCase().includes(name)) return false;
      if (spec && !product.spec.toLowerCase().includes(spec)) return false;
      if (!stockActive) return true;
      switch (filters.operator) {
        case '=': return product.stock === stockNumber;
        case '>': return product.stock > stockNumber;
        case '>=': return product.stock >= stockNumber;
        case '<': return product.stock < stockNumber;
        case '<=': return product.stock <= stockNumber;
        default: return true;
      }
    });
  }, [products, filters, stockActive, stockNumber]);

  useEffect(() => setPage(1), [filters]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selected = products.find((product) => product.id === selectedId) ?? null;

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
  };

  return createPortal(
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="product-search-dialog" role="dialog" aria-modal="true" aria-label="选择商品">
        <div className="dialog-header">
          <h3>选择商品</h3>
          <span className="dialog-hint">单选；确定后回写当前行的 5 个商品字段</span>
        </div>

        {currentProduct && (
          <div className="dialog-current">
            <span className="dialog-current-label">当前商品</span>
            <span>{currentProduct.id}</span>
            <span>{currentProduct.code}</span>
            <span>{currentProduct.name}</span>
            <span>{currentProduct.spec}</span>
            <span>库存 {currentProduct.stock}</span>
          </div>
        )}

        <div className="dialog-filters">
          <div className="dialog-filter">
            <label>编号（商品编码）</label>
            <input
              value={filters.code}
              placeholder="模糊匹配"
              onChange={(event) => setFilter('code', event.target.value)}
            />
          </div>
          <div className="dialog-filter">
            <label>商品名称</label>
            <input
              value={filters.name}
              placeholder="模糊匹配"
              onChange={(event) => setFilter('name', event.target.value)}
            />
          </div>
          <div className="dialog-filter">
            <label>规格</label>
            <input
              value={filters.spec}
              placeholder="模糊匹配"
              onChange={(event) => setFilter('spec', event.target.value)}
            />
          </div>
          <div className="dialog-filter">
            <label>可用库存</label>
            <div className="dialog-filter-stock">
              <select
                value={filters.operator}
                onChange={(event) => setFilter('operator', event.target.value as StockOperator)}
              >
                <option value="=">=</option>
                <option value=">">&gt;</option>
                <option value=">=">&gt;=</option>
                <option value="<">&lt;</option>
                <option value="<=">&lt;=</option>
              </select>
              <input
                value={filters.stock}
                placeholder="数值"
                onChange={(event) => setFilter('stock', event.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="dialog-table">
          <div className="dialog-row dialog-head">
            <span>商品ID</span>
            <span>商品编码</span>
            <span>商品名称</span>
            <span>规格</span>
            <span>库存</span>
          </div>
          {pageRows.map((product) => (
            <div
              key={product.id}
              className={`dialog-row${product.id === selectedId ? ' is-selected' : ''}`}
              onClick={() => setSelectedId(product.id)}
              onDoubleClick={() => {
                setSelectedId(product.id);
                onConfirm(product);
              }}
            >
              <span>{product.id}</span>
              <span>{product.code}</span>
              <span>{product.name}</span>
              <span>{product.spec}</span>
              <span>{product.stock}</span>
            </div>
          ))}
          {pageRows.length === 0 && <div className="dialog-empty">没有符合条件的商品</div>}
        </div>

        <div className="dialog-footer">
          <div className="dialog-footer-left">
            <div className="dialog-pager">
              <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>上一页</button>
              <span>{safePage} / {totalPages}</span>
              <button type="button" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>下一页</button>
            </div>
            <span className="dialog-selected">
              {selected ? `已选：${selected.code} / ${selected.name}` : '未选择商品'}
            </span>
          </div>
          <div className="dialog-actions">
            <button type="button" onClick={onCancel}>取消</button>
            <button type="button" className="primary" disabled={!selected} onClick={() => selected && onConfirm(selected)}>
              确定
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
