import type { IRowNode } from 'ag-grid-community';

/** 所有走 DataGridSheet 的行至少要有一个稳定 id；spare 是可选的末尾空行标记。 */
export interface GridRowBase {
  id: string;
  spare?: boolean;
}

/** 带商品主数据字段的行，ProductPickerKit 用这个约束。 */
export interface ProductRowBase extends GridRowBase {
  productId: string;
  productCode: string;
  product: string;
  spec: string;
  stock: number | null;
}

/** 带三向联动字段的行，useCellLinkage 用这个约束。 */
export interface TradeRowBase extends ProductRowBase {
  qty: number | null;
  price: number | null;
  amount: number | null;
}

export type GridNode<T> = IRowNode<T>;

/** 业务模块给 useGridClipboard 注入的粘贴值解析规则。 */
export type PasteValueParser = (field: string | undefined, raw: string) => unknown;

/** 日志回调，Business 模块可接到自己的日志面板。 */
export type LogFn = (message: string) => void;
