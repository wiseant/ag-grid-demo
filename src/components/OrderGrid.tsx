import { useCallback, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { AgGridReact } from 'ag-grid-react';
import {
  themeQuartz,
  type CellValueChangedEvent,
  type ColDef,
  type Column,
  type GetRowIdParams,
  type GridApi,
  type IRowNode,
} from 'ag-grid-community';
import { PRODUCTS, type OrderRow } from '../types';
import AutoCompleteEditor from './AutoCompleteEditor';
import { CheckboxEditor, CheckboxRenderer } from './CheckboxCell';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });
const numberParser = (params: { newValue: string | null | undefined }) => {
  const value = Number(String(params.newValue ?? '').replace(/,/g, ''));
  return Number.isFinite(value) ? value : 0;
};
const enabledParser = (params: { newValue: string | boolean | null | undefined }) => {
  const value = String(params.newValue ?? '').trim().toLowerCase();
  return value === 'true' || value === '1' || value === '启用' || value === '是';
};

/** 解析 Excel / TSV 文本：处理引号包裹、双引号转义、CRLF，并去掉尾随空行。 */
function parseTsv(text: string): string[][] {
  const source = text.replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"' && field === '') {
      inQuotes = true;
    } else if (char === '\t') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field);
  rows.push(row);

  // Excel for Windows 常在最后多带一个换行，去掉由此产生的空行
  while (rows.length > 1) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0].trim() === '') rows.pop();
    else break;
  }
  return rows;
}

/** 按字段类型转换粘贴进来的原始文本，与列上的 valueParser 保持一致的语义。 */
function parsePastedValue(field: string | undefined, raw: string): string | number | boolean {
  if (field === 'qty' || field === 'price') return numberParser({ newValue: raw });
  if (field === 'enabled') return enabledParser({ newValue: raw });
  return raw;
}

const INITIAL_ROWS: OrderRow[] = [
  { id: 'seed-1', product: '苹果 iPhone 16 Pro', qty: 2, price: 8999, amount: 17998, enabled: true },
  { id: 'seed-2', product: '联想 ThinkPad X1', qty: 1, price: 12999, amount: 12999, enabled: true },
  { id: 'seed-3', product: '机械键盘 87键', qty: 3, price: 499, amount: 1497, enabled: false },
];

const SAMPLE_ROWS: string[][] = [
  ['小米 15 Ultra', '2', '6499'],
  ['索尼 WH-1000XM6', '1', '2999'],
  ['显示器 27寸 4K', '4', '1899'],
  ['MacBook Air M4', '1', '8999'],
  ['罗技 MX Master 4', '2', '899'],
  ['华为 Mate 70', '3', '5999'],
];
const SAMPLE_TSV = ['商品名称', '数量', '单价', '金额(自动算)', ...SAMPLE_ROWS.map((row) => row.join('\t'))].join('\n');

const gridTheme = themeQuartz.withParams({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 13,
  headerFontSize: 13,
});

export default function OrderGrid() {
  const [pasteInfo, setPasteInfo] = useState('尚未粘贴，初始 3 行');
  const [logs, setLogs] = useState<string[]>([]);
  const [stats, setStats] = useState({ rows: INITIAL_ROWS.length, total: 0 });
  const apiRef = useRef<GridApi<OrderRow> | null>(null);

  const pushLog = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((previous) => [`[${time}] ${message}`, ...previous].slice(0, 40));
  }, []);

  const refreshStats = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    let rows = 0;
    let total = 0;
    api.forEachNode((node) => {
      rows += 1;
      total += Number(node.data?.amount) || 0;
    });
    setStats({ rows, total });
  }, []);

  const recalculateAmount = useCallback((node: IRowNode<OrderRow>) => {
    const row = node.data;
    if (!row) return;
    const amount = round2((Number(row.qty) || 0) * (Number(row.price) || 0));
    if (row.amount !== amount) node.setDataValue('amount', amount, 'amountRecalc');
  }, []);

  // 需求 3：监听单元格值变更。数量/单价变化时重算金额；金额自身变化不再触发重算，避免递归。
  const onCellValueChanged = useCallback(
    (event: CellValueChangedEvent<OrderRow>) => {
      const field = event.colDef.field;
      pushLog(`cellValueChanged：第 ${(event.rowIndex ?? 0) + 1} 行 · ${field} → ${JSON.stringify(event.newValue)} [${event.source}]`);
      if (field === 'qty' || field === 'price') {
        recalculateAmount(event.node);
        const row = event.node.data;
        if (row) pushLog(`  └ 联动重算金额 = ${money.format(row.amount)}`);
      }
      refreshStats();
    },
    [pushLog, recalculateAmount, refreshStats],
  );

  // 需求 1：Community 版没有 ClipboardModule，自己监听 paste、解析 TSV、按需增行、写入数据。
  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
      // 焦点在自定义 editor 的输入框时，交回浏览器默认粘贴行为
      if ((event.target as HTMLElement).closest('input, textarea')) return;

      const api = apiRef.current;
      if (!api) return;
      const text = event.clipboardData.getData('text/plain');
      if (!text) return;

      event.preventDefault();
      const data = parseTsv(text);
      if (data.length === 0) return;

      const focused = api.getFocusedCell();
      if (!focused) {
        setPasteInfo('请先点选表格中的某个单元格再粘贴');
        return;
      }

      const startRow = focused.rowIndex;
      const columns: Column<OrderRow>[] = [];
      let column: Column<OrderRow> | null = focused.column as Column<OrderRow>;
      for (let index = 0; index < data[0].length && column; index += 1) {
        columns.push(column);
        column = api.getDisplayedColAfter(column);
      }

      const existingRows = api.getDisplayedRowCount();
      const rowsToAddCount = startRow + data.length - 1 - (existingRows - 1);

      if (rowsToAddCount > 0) {
        const addedRows: OrderRow[] = [];
        for (let index = 0; index < rowsToAddCount; index += 1) {
          const clipboardRow = data[data.length - rowsToAddCount + index] ?? data[0];
          const row: Record<string, unknown> = { enabled: true };
          columns.forEach((currentColumn, columnIndex) => {
            const field = currentColumn.getColDef().field;
            if (field) row[field] = clipboardRow[columnIndex] ?? '';
          });
          const qty = Number(row.qty) || 0;
          const price = Number(row.price) || 0;
          row.id = crypto.randomUUID();
          row.qty = qty;
          row.price = price;
          row.amount = round2(qty * price);
          row.enabled = true;
          addedRows.push(row as unknown as OrderRow);
        }
        api.applyTransaction({ add: addedRows });
        const message = `自行解析粘贴 ${data.length} 行 × ${data[0].length} 列，自动增行 ${rowsToAddCount} 行`;
        setPasteInfo(message);
        pushLog(message);
      } else {
        setPasteInfo(`自行解析粘贴 ${data.length} 行到已有区域（无需增行）`);
      }

      // 逐列逐行写入；金额列不可编辑，跳过由联动逻辑计算；setDataValue 会触发 cellValueChanged
      columns.forEach((currentColumn, columnIndex) => {
        const colDef = currentColumn.getColDef();
        const field = colDef.field;
        if (!field || field === 'amount' || colDef.editable === false) return;
        data.forEach((clipboardRow, rowIndex) => {
          const node = api.getDisplayedRowAtIndex(startRow + rowIndex);
          if (!node?.data) return;
          const value = parsePastedValue(field, clipboardRow[columnIndex] ?? '');
          if ((node.data as unknown as Record<string, unknown>)[field] !== value) {
            node.setDataValue(field, value, 'paste');
          }
        });
      });

      pushLog('paste 完成，数据已写入');
      refreshStats();
    },
    [pushLog, refreshStats],
  );

  const columnDefs = useMemo<ColDef<OrderRow>[]>(
    () => [
      {
        headerName: '商品名称',
        field: 'product',
        flex: 2,
        minWidth: 190,
        editable: true,
        // 需求 2：React 自定义 AutoComplete 编辑器
        cellEditor: AutoCompleteEditor,
        cellEditorPopup: true,
        cellEditorParams: { options: PRODUCTS },
      },
      {
        headerName: '数量',
        field: 'qty',
        flex: 1,
        minWidth: 100,
        editable: true,
        cellEditor: 'agNumberCellEditor',
        valueParser: numberParser,
      },
      {
        headerName: '单价',
        field: 'price',
        flex: 1,
        minWidth: 130,
        editable: true,
        cellEditor: 'agNumberCellEditor',
        valueParser: numberParser,
        valueFormatter: (params) => money.format(Number(params.value) || 0),
      },
      {
        headerName: '金额（自动计算）',
        field: 'amount',
        flex: 1,
        minWidth: 160,
        editable: false,
        cellClass: 'amount-cell',
        valueFormatter: (params) => money.format(Number(params.value) || 0),
      },
      {
        headerName: '启用',
        field: 'enabled',
        width: 110,
        editable: true,
        // 需求 2：React 自定义 Checkbox 渲染器 + 编辑器
        cellRenderer: CheckboxRenderer,
        cellEditor: CheckboxEditor,
        cellEditorPopup: true,
        valueParser: enabledParser,
      },
    ],
    [],
  );

  const defaultColDef = useMemo(
    () => ({ sortable: true, resizable: true, filter: true }),
    [],
  );
  const getRowId = useCallback((params: GetRowIdParams<OrderRow>) => params.data.id, []);

  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_TSV);
      setPasteInfo('示例数据已复制，点击网格最后一个单元格后按 Ctrl+V');
      pushLog('已复制 6 行 TSV 示例数据到系统剪贴板');
    } catch {
      setPasteInfo('自动复制失败，请手动选中下方表格后复制');
    }
  };

  return (
    <>
      <section className="panel" id="paste">
        <div className="panel-head">
          <span className="badge">1</span>
          <div>
            <h2>Excel 区域复制 → 粘贴 → 自动增行</h2>
            <p>Community 版无 ClipboardModule，粘贴由应用自己解析。点按钮复制示例数据（或直接从 Excel 复制一个区域），选中表格最后一个单元格按 Ctrl+V。</p>
          </div>
        </div>
        <div className="sample-bar">
          <button type="button" onClick={copySample}>复制 6 行示例数据</button>
          <span className="hint">{pasteInfo}</span>
        </div>
        <table className="sample-table">
          <thead>
            <tr><th>商品名称</th><th>数量</th><th>单价</th><th>金额（不用复制）</th></tr>
          </thead>
          <tbody>
            {SAMPLE_ROWS.map((row) => (
              <tr key={row[0]}>
                <td>{row[0]}</td><td>{row[1]}</td><td>{row[2]}</td><td className="muted">自动计算</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel grid-panel">
        <div className="grid-wrap" onPaste={handlePaste}>
          <AgGridReact<OrderRow>
            theme={gridTheme}
            rowData={INITIAL_ROWS}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            getRowId={getRowId}
            onGridReady={(params) => {
              apiRef.current = params.api;
              refreshStats();
              pushLog('表格就绪：3 行初始数据（Community / MIT）');
            }}
            onCellValueChanged={onCellValueChanged}
            animateRows
            stopEditingWhenCellsLoseFocus
          />
        </div>
        <div className="stat-bar">
          <span>当前行数 <strong>{stats.rows}</strong></span>
          <span>金额合计 <strong>{money.format(stats.total)}</strong></span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="badge">2 · 3</span>
          <div>
            <h2>内嵌组件 &amp; 值变更监听</h2>
            <p>双击「商品名称」弹出 AutoComplete；「启用」列点击/双击切换 Checkbox。改数量或单价，金额自动重算，下方实时记录事件。</p>
          </div>
        </div>
        <div className="log-head"><span>事件日志（最近 {logs.length} 条）</span><button type="button" onClick={() => setLogs([])}>清空</button></div>
        <div className="log-box">
          {logs.length === 0 ? <div className="log-empty">等待操作…</div> : logs.map((line, index) => <div key={`${index}-${line}`}>{line}</div>)}
        </div>
      </section>
    </>
  );
}
