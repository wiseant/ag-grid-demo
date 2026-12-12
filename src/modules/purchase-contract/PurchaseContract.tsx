import { useCallback, useMemo, useRef, useState } from 'react';
import type { CellValueChangedEvent, ColDef, GridApi, IRowNode } from 'ag-grid-community';
import {
  DataGridSheet, CheckboxRenderer, CheckboxEditor, useCellLinkage, useProductPicker,
  enabledParser, formatDecimal2, numberParser,
  type LogFn, type TradeRowBase,
} from '../../grid-kit';

type ContractRow = TradeRowBase & { enabled: boolean };

const INITIAL_ROWS: ContractRow[] = [
  { id: 'seed-1', productId: 'P001', productCode: 'IP16P-256', product: '苹果 iPhone 16 Pro', spec: '256GB / 钛金属', qty: 2, stock: 128, price: 8999, amount: 17998, enabled: true },
  { id: 'seed-2', productId: 'P004', productCode: 'TX1-G7-32', product: '联想 ThinkPad X1', spec: '14" / i7 / 32GB', qty: 1, stock: 45, price: 12999, amount: 12999, enabled: true },
  { id: 'seed-3', productId: 'P010', productCode: 'KB87-R', product: '机械键盘 87键', spec: '87键 / 红轴 / RGB', qty: 3, stock: 260, price: 499, amount: 1497, enabled: false },
];

const SAMPLE_HEADERS = ['商品编码', '商品名称(只读)', '规格(只读)', '可用库存(只读)', '数量', '单价', '金额(可输入)', '启用'];
const SAMPLE_ROWS: string[][] = [
  ['MI15U-16', '小米 15 Ultra', '16GB+512GB / 黑色', '64', '2', '6499', '', '是'],
  ['WH1000XM6', '索尼 WH-1000XM6', '头戴降噪 / 黑色', '76', '1', '2999', '', '是'],
  ['MON-27-4K', '显示器 27寸 4K', '27" / 3840×2160 / IPS', '31', '4', '1899', '', '是'],
  ['MBA-M4-16', 'MacBook Air M4', '13" / M4 / 16GB', '52', '1', '8999', '', '是'],
  ['MXM4-石墨', '罗技 MX Master 4', '无线鼠标 / 石墨黑', '140', '2', '899', '', '是'],
  ['HW-M70-512', '华为 Mate 70', '512GB / 曜石黑', '88', '3', '5999', '', '是'],
];
const SAMPLE_TSV = SAMPLE_ROWS.map((row) => row.join('\t')).join('\n');

const makeBlankRow = (): ContractRow => ({
  id: crypto.randomUUID(), productId: '', productCode: '', product: '', spec: '',
  qty: null, stock: null, price: null, amount: null, enabled: true, spare: true,
});

/** 采购合同明细：与基线 OrderGrid 功能等价，差异全部由业务模块自己提供。 */
export default function PurchaseContract() {
  const [logs, setLogs] = useState<string[]>([]);
  const [status, setStatus] = useState('尚未粘贴，初始 3 行 + 1 空行');
  const [stats, setStats] = useState({ rows: 3, total: 17998 + 12999 + 1497 });
  const apiRef = useRef<GridApi<ContractRow> | null>(null);

  const pushLog: LogFn = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((previous) => [`[${time}] ${message}`, ...previous].slice(0, 40));
  }, []);

  const refreshStats = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    let rows = 0;
    let total = 0;
    api.forEachNode((node) => {
      if (node.data?.spare) return;
      rows += 1;
      total += Number(node.data?.amount) || 0;
    });
    setStats({ rows, total });
  }, []);

  const picker = useProductPicker<ContractRow>({ onLog: pushLog, onChanged: refreshStats });
  const linkage = useCellLinkage<ContractRow>({ onLog: pushLog });

  const columnDefs = useMemo<ColDef<ContractRow>[]>(() => [
    ...picker.productColumns,
    {
      headerName: '数量', field: 'qty', flex: 1, minWidth: 100, editable: true,
      cellEditor: 'agNumberCellEditor', valueParser: numberParser,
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

  const handleCellChanged = useCallback((event: CellValueChangedEvent<ContractRow>, isPasting: boolean) => {
    pushLog(`cellValueChanged：第 ${(event.rowIndex ?? 0) + 1} 行 · ${event.colDef.field} → ${JSON.stringify(event.newValue)} [${event.source}]`);
    picker.handleCellValueChanged(event);
    if (!isPasting) linkage.onCellValueChanged(event);
    refreshStats();
  }, [pushLog, picker, linkage, refreshStats]);

  const handlePasted = useCallback((nodes: IRowNode<ContractRow>[], fields: Set<string>) => {
    picker.resolvePastedCodes(nodes, fields);
    nodes.forEach((node) => linkage.reconcileRow(node));
    refreshStats();
  }, [picker, linkage, refreshStats]);

  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_TSV);
      setStatus('示例数据已复制，点击网格最后一个单元格后按 Ctrl+V');
      pushLog('已复制 6 行 × 8 列 TSV 到系统剪贴板');
    } catch {
      setStatus('自动复制失败，请手动选中下方表格后复制');
    }
  };

  return (
    <section className="module">
      <div className="master-bar">
        <label>合同编号 <input defaultValue="HT-2026-0001" readOnly /></label>
        <label>客商名称 <input defaultValue="深圳市智联科技有限公司" readOnly /></label>
        <span className="master-hint">采购合同录入 · 明细表由 DataGridSheet 驱动</span>
      </div>

      <div className="panel">
        <div className="panel-head">
          <span className="badge">1</span>
          <div>
            <h2>Excel 区域复制 → 粘贴 → 自动增行</h2>
            <p>选区 Ctrl+C 复制为 TSV；Excel 列与可见列一一对应，只读列占位但忽略值。末尾空行由 useSpareRow 维护。</p>
          </div>
        </div>
        <div className="sample-bar">
          <button type="button" onClick={copySample}>复制 6 行示例数据</button>
          <span className="hint">{status}</span>
        </div>
        <table className="sample-table">
          <thead><tr>{SAMPLE_HEADERS.map((header) => <th key={header}>{header}</th>)}</tr></thead>
          <tbody>
            {SAMPLE_ROWS.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, index) => <td key={index} className={index < 4 ? 'muted' : ''}>{cell || '自动计算'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel grid-panel">
        <DataGridSheet<ContractRow>
          gridId="purchase-contract"
          initialRowData={INITIAL_ROWS}
          columnDefs={columnDefs}
          createBlankRow={makeBlankRow}
          isSpareFilled={(data) => Boolean(data.product) || data.qty != null || data.price != null}
          enableSpareRow
          parsePastedValue={parsePastedValue}
          onCellValueChanged={handleCellChanged}
          onPasted={handlePasted}
          onLog={pushLog}
          onStatus={setStatus}
          onGridReady={(api) => { apiRef.current = api; refreshStats(); }}
        />
        <div className="stat-bar">
          <span>当前数据行 <strong>{stats.rows}</strong></span>
          <span>金额合计 <strong>{formatDecimal2(stats.total)}</strong></span>
        </div>
      </div>

      <div className="panel">
        <div className="log-head"><span>事件日志（最近 {logs.length} 条）</span><button type="button" onClick={() => setLogs([])}>清空</button></div>
        <div className="log-box">
          {logs.length === 0 ? <div className="log-empty">等待操作…</div> : logs.map((line, index) => <div key={`${index}-${line}`}>{line}</div>)}
        </div>
      </div>

      {picker.searchDialog}
    </section>
  );
}
