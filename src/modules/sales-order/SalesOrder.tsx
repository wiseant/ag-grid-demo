import { useCallback, useMemo, useRef, useState } from 'react';
import type { CellValueChangedEvent, ColDef, GridApi, IRowNode } from 'ag-grid-community';
import {
  DataGridSheet, CheckboxRenderer, CheckboxEditor, useCellLinkage, useProductPicker,
  enabledParser, formatDecimal2, numberParser,
  type TradeRowBase,
} from '../../grid-kit';

type SalesRow = TradeRowBase & { enabled: boolean };

const INITIAL_ROWS: SalesRow[] = [
  { id: 'so-1', productId: 'P001', productCode: 'IP16P-256', product: '苹果 iPhone 16 Pro', spec: '256GB / 钛金属', qty: 2, stock: 128, price: 8999, amount: 17998, enabled: true },
  { id: 'so-2', productId: 'P004', productCode: 'TX1-G7-32', product: '联想 ThinkPad X1', spec: '14" / i7 / 32GB', qty: 1, stock: 45, price: 12999, amount: 12999, enabled: true },
  { id: 'so-3', productId: 'P009', productCode: 'MON-27-4K', product: '显示器 27寸 4K', spec: '27" / 3840×2160 / IPS', qty: 3, stock: 31, price: 1899, amount: 5697, enabled: true },
];

const makeBlankRow = (): SalesRow => ({
  id: crypto.randomUUID(), productId: '', productCode: '', product: '', spec: '',
  qty: null, stock: null, price: null, amount: null, enabled: true, spare: true,
});

const isStockExceeded = (params: { value: unknown; data?: SalesRow | null }) => {
  const qty = params.value;
  const stock = params.data?.stock;
  return typeof qty === 'number' && stock != null && Number.isFinite(stock) && qty > stock;
};

/** 销售订单明细：与采购合同共用联动和商品能力，额外用 cellClassRules 做库存超限标红。 */
export default function SalesOrder() {
  const [status, setStatus] = useState('可直接编辑数量；超过可用库存标红');
  const [stats, setStats] = useState({ rows: 3, total: 17998 + 12999 + 5697, exceeded: 0 });
  const apiRef = useRef<GridApi<SalesRow> | null>(null);

  const refreshStats = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    let rows = 0;
    let total = 0;
    let exceeded = 0;
    api.forEachNode((node) => {
      if (node.data?.spare) return;
      rows += 1;
      total += Number(node.data?.amount) || 0;
      if (isStockExceeded({ value: node.data?.qty, data: node.data })) exceeded += 1;
    });
    setStats({ rows, total, exceeded });
  }, []);

  /** 商品回写会改 stock，qty 列的 class 依赖它，需要主动刷新样式。 */
  const refreshStockStyles = useCallback(() => {
    apiRef.current?.refreshCells({ columns: ['qty'], force: true });
    refreshStats();
  }, [refreshStats]);

  const picker = useProductPicker<SalesRow>({ onChanged: refreshStockStyles });
  const linkage = useCellLinkage<SalesRow>({});

  const columnDefs = useMemo<ColDef<SalesRow>[]>(() => [
    ...picker.productColumns,
    {
      headerName: '数量', field: 'qty', flex: 1, minWidth: 100, editable: true,
      cellEditor: 'agNumberCellEditor', valueParser: numberParser,
      cellClassRules: { 'stock-exceeded': isStockExceeded },
    },
    {
      headerName: '单价', field: 'price', flex: 1, minWidth: 130, editable: true,
      cellEditor: 'agNumberCellEditor', valueParser: numberParser,
      valueFormatter: (params) => formatDecimal2(params.value),
    },
    {
      headerName: '金额（可输入）', field: 'amount', flex: 1, minWidth: 160, editable: true,
      cellEditor: 'agNumberCellEditor', cellClass: 'amount-cell',
      valueParser: numberParser, valueFormatter: (params) => formatDecimal2(params.value),
    },
    {
      headerName: '启用', field: 'enabled', width: 110, editable: true,
      cellRenderer: CheckboxRenderer, cellEditor: CheckboxEditor,
      cellEditorPopup: true, valueParser: enabledParser,
    },
  ], [picker.productColumns]);

  const parsePastedValue = useCallback((field: string | undefined, raw: string) => {
    if (field === 'qty' || field === 'price' || field === 'amount') return numberParser({ newValue: raw });
    if (field === 'enabled') return enabledParser({ newValue: raw });
    return raw;
  }, []);

  const handleCellChanged = useCallback((event: CellValueChangedEvent<SalesRow>, isPasting: boolean) => {
    picker.handleCellValueChanged(event);
    if (!isPasting) linkage.onCellValueChanged(event);
    refreshStockStyles();
  }, [picker, linkage, refreshStockStyles]);

  const handlePasted = useCallback((nodes: IRowNode<SalesRow>[], fields: Set<string>) => {
    picker.resolvePastedCodes(nodes, fields);
    nodes.forEach((node) => linkage.reconcileRow(node));
    refreshStockStyles();
  }, [picker, linkage, refreshStockStyles]);

  return (
    <section className="module">
      <div className="master-bar">
        <label>订单编号 <input defaultValue="SO-2026-0001" readOnly /></label>
        <label>客商名称 <input defaultValue="广州云帆贸易有限公司" readOnly /></label>
        <label>销售代表 <input defaultValue="陈晓" readOnly /></label>
      </div>

      <div className="panel">
        <div className="panel-head">
          <span className="badge">!</span>
          <div>
            <h2>销售订单明细 · 库存校验</h2>
            <p>复用采购合同的商品选择、三向联动、哨兵行、复制粘贴与快照排序；差异只有一条：数量超过可用库存时标红。</p>
          </div>
        </div>
        <p className="hint">{status}</p>
      </div>

      <div className="panel grid-panel">
        <DataGridSheet<SalesRow>
          gridId="sales-order"
          initialRowData={INITIAL_ROWS}
          columnDefs={columnDefs}
          createBlankRow={makeBlankRow}
          isSpareFilled={(data) => Boolean(data.product) || data.qty != null || data.price != null}
          enableSpareRow
          parsePastedValue={parsePastedValue}
          onCellValueChanged={handleCellChanged}
          onPasted={handlePasted}
          onStatus={setStatus}
          onGridReady={(api) => { apiRef.current = api; refreshStats(); }}
        />
        <div className="stat-bar">
          <span>当前数据行 <strong>{stats.rows}</strong></span>
          <span>金额合计 <strong>{formatDecimal2(stats.total)}</strong></span>
          <span className="exceeded-count">超库存行 <strong>{stats.exceeded}</strong></span>
        </div>
      </div>

      {picker.searchDialog}
    </section>
  );
}
