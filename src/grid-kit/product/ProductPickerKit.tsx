import { useCallback, useMemo, useState } from 'react';
import type { CellValueChangedEvent, ColDef, IRowNode } from 'ag-grid-community';
import { PRODUCTS, type ProductOption } from '../../types';
import type { LogFn, ProductRowBase } from '../types';
import AutoCompleteEditor from './AutoCompleteEditor';
import ProductNameRenderer from './ProductNameRenderer';
import ProductSearchDialog from './ProductSearchDialog';

const SOURCE_PRODUCT_SELECT = 'productSelect';

interface UseProductPickerOptions {
  products?: ProductOption[];
  onLog?: LogFn;
  /** 回写后刷新统计 / 标红等派生展示。 */
  onChanged?: () => void;
  /** 粘贴整批写入期间不要按编码回写（由 onPasted 统一处理）。 */
  isPaused?: () => boolean;
}

/**
 * 可选商品能力工具包：AutoComplete + 搜索弹窗 + 统一回写。
 * 业务模块不引入它时，DataGridSheet 完全不知道商品的存在。
 */
export function useProductPicker<T extends ProductRowBase>({
  products = PRODUCTS,
  onLog,
  onChanged,
  isPaused,
}: UseProductPickerOptions = {}) {
  const [searchNode, setSearchNode] = useState<IRowNode<T> | null>(null);

  const applyProductSelection = useCallback((node: IRowNode<T>, product: ProductOption) => {
    const write = (field: keyof ProductRowBase, value: ProductRowBase[keyof ProductRowBase]) => {
      const row = node.data;
      if (row && (row as unknown as Record<string, unknown>)[field] !== value) {
        node.setDataValue(field as never, value as never, SOURCE_PRODUCT_SELECT);
      }
    };
    write('productId', product.id);
    write('productCode', product.code);
    write('product', product.name);
    write('spec', product.spec);
    write('stock', product.stock);
    onLog?.(`选择商品 ${product.code}：已回写 ID / 编码 / 名称 / 规格 / 库存`);
    onChanged?.();
  }, [onLog, onChanged]);

  /** 接在 DataGridSheet.onCellValueChanged 之前；回车提交时编辑器已卸载，必须走网格事件。 */
  const handleCellValueChanged = useCallback((event: CellValueChangedEvent<T>) => {
    if (event.colDef.field !== 'productCode' || event.source !== 'edit' || isPaused?.()) return;
    const raw = String(event.newValue ?? '').trim();
    const product = products.find((item) => item.code === raw || item.id === raw || item.name === raw);
    if (product) applyProductSelection(event.node, product);
  }, [products, applyProductSelection, isPaused]);

  /** 粘贴含商品编码时调用：按 code/id/name 精确匹配并回写整行商品字段。 */
  const resolvePastedCodes = useCallback((nodes: IRowNode<T>[], fields: Set<string>) => {
    if (!fields.has('productCode')) return;
    nodes.forEach((node) => {
      const code = String(node.data?.productCode ?? '').trim();
      if (!code) return;
      const product = products.find((item) => item.code === code || item.id === code || item.name === code);
      if (product) applyProductSelection(node, product);
      else onLog?.(`粘贴编码 ${code} 未匹配商品，未带出主数据`);
    });
  }, [products, applyProductSelection, onLog]);

  const productColumns = useMemo<ColDef<T>[]>(() => [
    { headerName: '商品ID', field: 'productId' as never, hide: true, editable: false, sortable: false, filter: false },
    {
      headerName: '商品编码', field: 'productCode' as never, flex: 1, minWidth: 150, editable: true,
      cellEditor: AutoCompleteEditor, cellEditorPopup: true,
      cellEditorParams: { options: products },
    },
    {
      headerName: '商品名称（只读）', field: 'product' as never, flex: 2, minWidth: 190, editable: false,
      cellClass: 'readonly-cell',
      cellRenderer: ProductNameRenderer,
      cellRendererParams: {
        onSearch: (node: IRowNode<ProductRowBase>) => setSearchNode(node as IRowNode<T>),
      },
    },
    {
      headerName: '规格（只读）', field: 'spec' as never, flex: 1, minWidth: 160, editable: false,
      cellClass: 'readonly-cell',
    },
    {
      headerName: '可用库存（只读）', field: 'stock' as never, flex: 1, minWidth: 130, editable: false,
      cellClass: 'readonly-cell',
      valueFormatter: (params) => (params.value == null ? '' : String(params.value)),
    },
  ], [products]);

  const searchProductId = searchNode?.data?.productId;
  const currentProduct = searchProductId
    ? products.find((product) => product.id === searchProductId) ?? null
    : null;

  const searchDialog = searchNode ? (
    <ProductSearchDialog
      currentProduct={currentProduct}
      onConfirm={(product) => { applyProductSelection(searchNode, product); setSearchNode(null); }}
      onCancel={() => setSearchNode(null)}
    />
  ) : null;

  return {
    applyProductSelection,
    handleCellValueChanged,
    resolvePastedCodes,
    productColumns,
    searchDialog,
  };
}
