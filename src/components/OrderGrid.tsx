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
  type PostSortRowsParams,
  type RowClassParams,
} from 'ag-grid-community';
import { PRODUCTS, type OrderRow, type ProductOption } from '../types';
import AutoCompleteEditor from './AutoCompleteEditor';
import { CheckboxEditor, CheckboxRenderer } from './CheckboxCell';
import ProductNameRenderer from './ProductNameRenderer';
import ProductSearchDialog from './ProductSearchDialog';
import RowActionsRenderer from './RowActionsRenderer';
import SortableHeader, { setSnapshotSort } from './SortableHeader';

/** 四舍五入（负数按远离 0 舍入），避免 Math.round 对负数的半入行为不对称。 */
const roundTo = (value: number, digits: number) => {
  const factor = 10 ** digits;
  const scaled = Math.abs(value) * factor;
  const rounded = Math.sign(value) * Math.round(scaled + Number.EPSILON * Math.max(1, scaled));
  const result = rounded / factor;
  return Object.is(result, -0) ? 0 : result;
};
const round2 = (value: number) => roundTo(value, 2);
const round3 = (value: number) => roundTo(value, 3);

// 币种由单据表头声明，表格内只显示数字，不写死货币符号。
const decimal2 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatDecimal2 = (value: number | null | undefined) => (value == null ? '' : decimal2.format(value));

// 只有用户编辑和粘贴算“输入”；派生更新使用独立 source，避免回灌造成死循环。
const SOURCE_AMOUNT = 'amountRecalc';
const SOURCE_QTY_FROM_AMOUNT = 'qtyFromAmount';
const SOURCE_PRICE_FROM_AMOUNT = 'priceFromAmount';
const SOURCE_PRODUCT_SELECT = 'productSelect';
const MANUAL_SOURCES = new Set(['edit', 'paste']);
const isManualSource = (source?: string | null) => Boolean(source && MANUAL_SOURCES.has(source));
const isFiniteNumber = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);
const isPositiveDivisor = (value: number | null | undefined): value is number =>
  isFiniteNumber(value) && value > 0;

/** 空值保持 null：空串/非数字都返回 null，不用 0 冒充未输入。 */
const numberParser = (params: { newValue: string | null | undefined }): number | null => {
  const raw = String(params.newValue ?? '').trim().replace(/,/g, '');
  if (raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};
const enabledParser = (params: { newValue: string | boolean | null | undefined }): boolean => {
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

  while (rows.length > 1) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0].trim() === '') rows.pop();
    else break;
  }
  return rows;
}

function parsePastedValue(field: string | undefined, raw: string): string | number | boolean | null {
  if (field === 'qty' || field === 'price' || field === 'amount') return numberParser({ newValue: raw });
  if (field === 'enabled') return enabledParser({ newValue: raw });
  return raw;
}

const INITIAL_ROWS: OrderRow[] = [
  {
    id: 'seed-1', productId: 'P001', productCode: 'IP16P-256',
    product: '苹果 iPhone 16 Pro', spec: '256GB / 钛金属', qty: 2, stock: 128,
    price: 8999, amount: 17998, enabled: true,
  },
  {
    id: 'seed-2', productId: 'P004', productCode: 'TX1-G7-32',
    product: '联想 ThinkPad X1', spec: '14" / i7 / 32GB', qty: 1, stock: 45,
    price: 12999, amount: 12999, enabled: true,
  },
  {
    id: 'seed-3', productId: 'P010', productCode: 'KB87-R',
    product: '机械键盘 87键', spec: '87键 / 红轴 / RGB', qty: 3, stock: 260,
    price: 499, amount: 1497, enabled: false,
  },
];

// Excel 示例与表格可见列一一对应：编码 / 名称(只读) / 规格(只读) / 库存(只读) / 数量 / 单价 / 金额 / 启用
const SAMPLE_HEADERS = ['商品编码', '商品名称(只读)', '规格(只读)', '可用库存(只读)', '数量', '单价', '金额(可输入)', '启用'];
const SAMPLE_ROWS: string[][] = [
  ['MI15U-16', '小米 15 Ultra', '16GB+512GB / 黑色', '64', '2', '6499', '', '是'],
  ['WH1000XM6', '索尼 WH-1000XM6', '头戴降噪 / 黑色', '76', '1', '2999', '', '是'],
  ['MON-27-4K', '显示器 27寸 4K', '27" / 3840×2160 / IPS', '31', '4', '1899', '', '是'],
  ['MBA-M4-16', 'MacBook Air M4', '13" / M4 / 16GB', '52', '1', '8999', '', '是'],
  ['MXM4-石墨', '罗技 MX Master 4', '无线鼠标 / 石墨黑', '140', '2', '899', '', '是'],
  ['HW-M70-512', '华为 Mate 70', '512GB / 曜石黑', '88', '3', '5999', '', '是'],
];
// 剪贴板只放数据行；表头仅用于页面预览，不应被当作数据粘贴进表格。
const SAMPLE_TSV = SAMPLE_ROWS.map((row) => row.join('\t')).join('\n');

const gridTheme = themeQuartz.withParams({
  fontFamily: 'system-ui, "Microsoft YaHei", sans-serif',
  fontSize: 13,
  headerFontSize: 13,
});

const makeBlankRow = (): OrderRow => ({
  id: crypto.randomUUID(),
  productId: '',
  productCode: '',
  product: '',
  spec: '',
  qty: null,
  stock: null,
  price: null,
  amount: null,
  enabled: true,
  spare: true,
});

export default function OrderGrid() {
  const [rowData, setRowData] = useState<OrderRow[]>(INITIAL_ROWS);
  const [pasteInfo, setPasteInfo] = useState('尚未粘贴，初始 3 行 + 1 空行');
  const [logs, setLogs] = useState<string[]>([]);
  const [stats, setStats] = useState({ rows: INITIAL_ROWS.length, total: 0 });
  const [productSearchNode, setProductSearchNode] = useState<IRowNode<OrderRow> | null>(null);
  const apiRef = useRef<GridApi<OrderRow> | null>(null);
  const freezingRef = useRef(false);
  const pasteSyncRef = useRef(false);

  const pushLog = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setLogs((previous) => [`[${time}] ${message}`, ...previous].slice(0, 40));
  }, []);

  /** 选择商品后一次性回写 5 列；独立 source 不触发金额联动或重复补哨兵行。 */
  const applyProductSelection = useCallback(
    (node: IRowNode<OrderRow>, product: ProductOption) => {
      const write = <K extends keyof OrderRow>(field: K, value: OrderRow[K]) => {
        if (node.data && node.data[field] !== value) node.setDataValue(field, value, SOURCE_PRODUCT_SELECT);
      };
      write('productId', product.id);
      write('productCode', product.code);
      write('product', product.name);
      write('spec', product.spec);
      write('stock', product.stock);
      pushLog(`选择商品 ${product.code}：已回写商品ID / 编码 / 名称 / 规格 / 可用库存`);
    },
    [pushLog],
  );

  const openProductSearch = useCallback((node: IRowNode<OrderRow>) => setProductSearchNode(node), []);
  const cancelProductSearch = useCallback(() => setProductSearchNode(null), []);
  const confirmProductSearch = useCallback(
    (product: ProductOption) => {
      if (productSearchNode) applyProductSelection(productSearchNode, product);
      setProductSearchNode(null);
    },
    [productSearchNode, applyProductSelection],
  );

  /** 统计时跳过哨兵空行，行数与金额合计都只算真实数据行。 */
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

  /** 末尾空行：任一业务字段填了值就转正，并在末尾补一个新的哨兵行。 */
  const ensureTrailingBlankRow = useCallback(
    (api: GridApi<OrderRow>) => {
      let spareNode: IRowNode<OrderRow> | undefined;
      api.forEachNode((node) => {
        if (node.data?.spare) spareNode = node;
      });
      if (spareNode) {
        const data = spareNode.data!;
        const filled = Boolean(data.product) || data.qty != null || data.price != null;
        if (!filled) return; // 仍是空行，不用补
        // 转正：直接改标记 + redrawRows 让 getRowClass 重新计算（applyTransaction update 不会重算 row class）
        data.spare = false;
        api.redrawRows({ rowNodes: [spareNode] });
      }
      api.applyTransaction({ add: [makeBlankRow()] });
      refreshStats();
    },
    [refreshStats],
  );

  /** 统一更新数据：React state 与 grid 内部保持一致。 */
  const setGridData = useCallback((rows: OrderRow[]) => {
    setRowData(rows);
    apiRef.current?.setGridOption('rowData', rows);
  }, []);

  /**
   * 严格快照排序：排序完成后立即把视觉顺序固化到数据模型，并清除 sortModel。
   * 这样后续新增/修改/删除都不再触发重排——Handsontable 早期版本的语义。
   * 清除 sortModel 会再次触发 onSortChanged，用 freezingRef 防递归。
   */
  const onSortChanged = useCallback(() => {
    const api = apiRef.current;
    if (!api || freezingRef.current) return;
    const hasSort = api.getColumnState().some((column) => Boolean(column.sort));
    if (!hasSort) {
      // 固化排序后会主动清空 sortModel，这里不能反过来清箭头，
      // 否则清 sortModel 的二次 sortChanged 会抹掉刚画好的快照标记。
      // 用户取消排序时由 SortableHeader.cycleSort 同步 setSnapshotSort(null)。
      return;
    }

    freezingRef.current = true;
    // 记录快照排序状态，供自定义列头绘制箭头（清除 sortModel 后原生箭头会消失）
    const sortedColumn = api.getColumnState().find((column) => Boolean(column.sort));
    if (sortedColumn?.sort) {
      setSnapshotSort({ colId: sortedColumn.colId!, direction: sortedColumn.sort === 'asc' ? 'asc' : 'desc' });
    }
    const ordered: OrderRow[] = [];
    // 用视觉顺序（过滤+排序后）收集，哨兵行由 postSortRows 固定在末尾，一并保留
    api.forEachNodeAfterFilterAndSort((node) => {
      if (node.data) ordered.push({ ...node.data });
    });
    setGridData(ordered);
    api.applyColumnState({ state: api.getColumnState().map((column) => ({ colId: column.colId, sort: null })) });
    pushLog(`排序已固化为快照（${ordered.length} 行），后续增删改不再重排`);
    queueMicrotask(() => { freezingRef.current = false; });
  }, [pushLog, setGridData]);

  /** 需求 1：排序后把哨兵空行强制挪到末尾（Handsontable minSpareRows 的效果）。 */
  const postSortRows = useCallback((params: PostSortRowsParams<OrderRow>) => {
    const nodes = params.nodes;
    const spare: IRowNode<OrderRow>[] = [];
    const normal: IRowNode<OrderRow>[] = [];
    nodes.forEach((node) => (node.data?.spare ? spare : normal).push(node));
    if (spare.length === 0) return;
    params.nodes.length = 0;
    normal.forEach((node) => params.nodes.push(node));
    spare.forEach((node) => params.nodes.push(node));
  }, []);

  /**
   * 行操作：插入/删除。
   * 排序说明（实测 v37）：修改单元格、删除行不会触发重排（快照语义）；新增行会触发一次全局重排。
   * addIndex 用数据模型索引（forEachNode 的序号），不是视觉 rowIndex——排序时两者不同。
   */
  const insertRowAbove = useCallback((node: IRowNode<OrderRow>) => {
    const api = apiRef.current;
    if (!api) return;
    let dataIndex = -1;
    api.forEachNode((n, index) => {
      if (n === node) dataIndex = index;
    });
    const newRow: OrderRow = { ...makeBlankRow(), spare: false };
    api.applyTransaction({ add: [newRow], addIndex: dataIndex >= 0 ? dataIndex : null });
    refreshStats();
    pushLog(`在row-index=${node.rowIndex} 行上方插入新行（数据索引 ${dataIndex}）`);
  }, [pushLog, refreshStats]);

  const deleteRow = useCallback((node: IRowNode<OrderRow>) => {
    const api = apiRef.current;
    if (!api || !node.data || node.data.spare) return;
    const product = node.data.product || '(空行)';
    api.applyTransaction({ remove: [node.data] });
    refreshStats();
    pushLog(`删除行：${product}`);
  }, [pushLog, refreshStats]);

  /** 派生字段统一写入：永远使用独立 source，保证不会被当成用户输入再次触发联动。 */
  const setDerivedValue = useCallback(
    (node: IRowNode<OrderRow>, field: 'qty' | 'price' | 'amount', value: number | null, source: string) => {
      const row = node.data;
      if (!row || row[field] === value) return;
      node.setDataValue(field, value, source);
      const label = field === 'qty' ? '数量' : field === 'price' ? '单价' : '金额';
      pushLog(`  └ 联动更新${label} = ${value == null ? '空' : value} [${source}]`);
    },
    [pushLog],
  );

  /** 单字段手动编辑后的联动。只有 edit/paste 会调用到这里。 */
  const applyLinkage = useCallback(
    (node: IRowNode<OrderRow>, changedField: 'qty' | 'price' | 'amount') => {
      const row = node.data;
      if (!row) return;
      const { qty, price, amount } = row;

      if (changedField === 'qty') {
        // 数量 + 单价都在：金额以乘法为准（规则 1 优先）。
        if (isFiniteNumber(qty) && isFiniteNumber(price)) {
          setDerivedValue(node, 'amount', round2(qty * price), SOURCE_AMOUNT);
          return;
        }
        // 数量非空、单价为空、金额非空：反推单价。
        if (isFiniteNumber(qty) && !isFiniteNumber(price) && isFiniteNumber(amount) && isPositiveDivisor(qty)) {
          setDerivedValue(node, 'price', round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
          return;
        }
        // 用户清空数量：金额清空，不做反推。
        if (!isFiniteNumber(qty)) setDerivedValue(node, 'amount', null, SOURCE_AMOUNT);
        return;
      }

      if (changedField === 'price') {
        if (isFiniteNumber(price) && isFiniteNumber(qty)) {
          setDerivedValue(node, 'amount', round2(qty * price), SOURCE_AMOUNT);
          return;
        }
        if (isFiniteNumber(price) && !isFiniteNumber(qty) && isFiniteNumber(amount) && isPositiveDivisor(price)) {
          setDerivedValue(node, 'qty', round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
          return;
        }
        if (!isFiniteNumber(price)) setDerivedValue(node, 'amount', null, SOURCE_AMOUNT);
        return;
      }

      // 手动输入金额：单价优先反推数量；单价为 0/空时再按数量反推单价；两因子都空不处理。
      if (!isFiniteNumber(amount)) return;
      if (isPositiveDivisor(price)) {
        setDerivedValue(node, 'qty', round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
        return;
      }
      if (isPositiveDivisor(qty)) {
        setDerivedValue(node, 'price', round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
      }
    },
    [setDerivedValue],
  );

  /** 粘贴后的整行协调：qty+price 优先算金额；否则用金额补齐缺失因子。 */
  const reconcilePastedRow = useCallback(
    (node: IRowNode<OrderRow>) => {
      const row = node.data;
      if (!row) return;
      const { qty, price, amount } = row;
      if (isFiniteNumber(qty) && isFiniteNumber(price)) {
        setDerivedValue(node, 'amount', round2(qty * price), SOURCE_AMOUNT);
        return;
      }
      if (isFiniteNumber(qty) && isFiniteNumber(amount) && isPositiveDivisor(qty)) {
        setDerivedValue(node, 'price', round3(amount / qty), SOURCE_PRICE_FROM_AMOUNT);
        return;
      }
      if (isFiniteNumber(price) && isFiniteNumber(amount) && isPositiveDivisor(price)) {
        setDerivedValue(node, 'qty', round3(amount / price), SOURCE_QTY_FROM_AMOUNT);
      }
    },
    [setDerivedValue],
  );

  // 监听单元格值变更：只有用户编辑/粘贴触发联动，派生 source 直接跳过，避免死循环。
  const onCellValueChanged = useCallback(
    (event: CellValueChangedEvent<OrderRow>) => {
      const field = event.colDef.field;
      pushLog(`cellValueChanged：第 ${(event.rowIndex ?? 0) + 1} 行 · ${field} → ${JSON.stringify(event.newValue)} [${event.source}]`);
      // 商品编码手动编辑（含下拉选择）命中候选时，统一回写 5 列。
      // 放在网格事件里而不是编辑器回调里，避免回车提交时编辑器已卸载导致回写丢失。
      if (field === 'productCode' && event.source === 'edit' && !pasteSyncRef.current) {
        const raw = String(event.newValue ?? '').trim();
        const product = PRODUCTS.find((item) => item.code === raw || item.id === raw || item.name === raw);
        if (product) applyProductSelection(event.node, product);
      }
      if (
        isManualSource(event.source) &&
        !pasteSyncRef.current &&
        (field === 'qty' || field === 'price' || field === 'amount')
      ) {
        applyLinkage(event.node, field);
      }
      // 编辑了哨兵行 → 转正并自动补下一行空行（粘贴场景由 handlePaste 统一补，避免逐格重复）
      if (event.node.data?.spare && isManualSource(event.source) && !pasteSyncRef.current) {
        ensureTrailingBlankRow(event.api);
      }
      refreshStats();
    },
    [pushLog, applyLinkage, applyProductSelection, ensureTrailingBlankRow, refreshStats],
  );

  // 需求 1：Community 版没有 ClipboardModule，自己监听 paste、解析 TSV、按需增行、写入数据。
  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLDivElement>) => {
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
      // Excel 列与表格列一一对应：从聚焦列开始连续取 N 列，只读列也占位但跳过写入
      const columns: Column<OrderRow>[] = [];
      let column: Column<OrderRow> | null = focused.column as Column<OrderRow>;
      for (let index = 0; index < data[0].length && column; index += 1) {
        columns.push(column);
        column = api.getDisplayedColAfter(column);
      }

      // 先锁定已经存在的目标行，并把命中的哨兵行转正。
      // 必须在增行前做：增行后 postSortRows 会把哨兵行挪到末尾，
      // 再按显示位置找行就会把 Excel 行序对错。
      const existingTargets: IRowNode<OrderRow>[] = [];
      for (let rowIndex = 0; rowIndex < data.length; rowIndex += 1) {
        const node = api.getDisplayedRowAtIndex(startRow + rowIndex);
        if (!node?.data) continue;
        if (node.data.spare) {
          node.data.spare = false;
          api.redrawRows({ rowNodes: [node] });
        }
        existingTargets.push(node);
      }

      // 缺几行就加几行空行；数据统一在写入阶段按 Excel 行序灌入，不在增行时预填。
      const rowsToAddCount = data.length - existingTargets.length;
      let addedNodes: IRowNode<OrderRow>[] = [];
      if (rowsToAddCount > 0) {
        const addedRows: OrderRow[] = Array.from({ length: rowsToAddCount }, () => ({
          ...makeBlankRow(),
          spare: false,
        }));
        const transaction = api.applyTransaction({ add: addedRows });
        addedNodes = transaction?.add ?? [];
        const message = `自行解析粘贴 ${data.length} 行 × ${data[0].length} 列，自动增行 ${rowsToAddCount} 行`;
        setPasteInfo(message);
        pushLog(message);
      } else {
        setPasteInfo(`自行解析粘贴 ${data.length} 行到已有区域（无需增行）`);
      }

      // 按 Excel 行序锁定节点：已有行在前，新增行在后，与增行后的显示顺序无关。
      const targetNodes: IRowNode<OrderRow>[] = [...existingTargets, ...addedNodes];

      // 整批写入期间挂起逐格联动，避免列顺序影响结果。
      const skipped: string[] = [];
      pasteSyncRef.current = true;
      try {
        columns.forEach((currentColumn, columnIndex) => {
          const colDef = currentColumn.getColDef();
          const field = colDef.field;
          if (!field || colDef.editable === false) {
            if (field) skipped.push(String(colDef.headerName ?? field));
            return;
          }
          data.forEach((clipboardRow, rowIndex) => {
            const node = targetNodes[rowIndex];
            if (!node?.data) return;
            const value = parsePastedValue(field, clipboardRow[columnIndex] ?? '');
            if ((node.data as unknown as Record<string, unknown>)[field] !== value) {
              node.setDataValue(field, value, 'paste');
            }
          });
        });
      } finally {
        pasteSyncRef.current = false;
      }

      // 每行只协调一次：qty+price 优先算金额，否则用金额补齐缺失因子。
      targetNodes.forEach((node) => reconcilePastedRow(node));
      if (skipped.length) pushLog(`只读列已忽略粘贴值：${skipped.join('、')}`);

      ensureTrailingBlankRow(api);
      pushLog('paste 完成，数据已写入并按行统一协调联动');
      refreshStats();
    },
    [pushLog, ensureTrailingBlankRow, reconcilePastedRow, refreshStats],
  );

  const columnDefs = useMemo<ColDef<OrderRow>[]>(
    () => [
      {
        headerName: '商品ID',
        field: 'productId',
        hide: true,
        editable: false,
        sortable: false,
        filter: false,
      },
      {
        headerName: '商品编码',
        field: 'productCode',
        flex: 1,
        minWidth: 150,
        editable: true,
        headerComponent: SortableHeader,
        cellEditor: AutoCompleteEditor,
        cellEditorPopup: true,
        cellEditorParams: { options: PRODUCTS },
      },
      {
        headerName: '商品名称（只读）',
        field: 'product',
        flex: 2,
        minWidth: 190,
        editable: false,
        headerComponent: SortableHeader,
        cellClass: 'readonly-cell',
        cellRenderer: ProductNameRenderer,
        cellRendererParams: { onSearch: openProductSearch },
      },
      {
        headerName: '规格（只读）',
        field: 'spec',
        flex: 1,
        minWidth: 160,
        editable: false,
        headerComponent: SortableHeader,
        cellClass: 'readonly-cell',
      },
      {
        headerName: '可用库存（只读）',
        field: 'stock',
        flex: 1,
        minWidth: 130,
        editable: false, // 只读：粘贴时占位但忽略值
        headerComponent: SortableHeader,
        cellClass: 'readonly-cell',
        valueFormatter: (params) => (params.value == null ? '' : String(params.value)),
      },
      {
        headerName: '数量',
        field: 'qty',
        flex: 1,
        minWidth: 100,
        editable: true,
        headerComponent: SortableHeader,
        cellEditor: 'agNumberCellEditor',
        valueParser: numberParser,
      },
      {
        headerName: '单价',
        field: 'price',
        flex: 1,
        minWidth: 130,
        editable: true,
        headerComponent: SortableHeader,
        cellEditor: 'agNumberCellEditor',
        valueParser: numberParser,
        valueFormatter: (params) => formatDecimal2(params.value),
      },
      {
        headerName: '金额（可输入）',
        field: 'amount',
        flex: 1,
        minWidth: 160,
        editable: true,
        headerComponent: SortableHeader,
        cellEditor: 'agNumberCellEditor',
        cellClass: 'amount-cell',
        valueParser: numberParser,
        valueFormatter: (params) => formatDecimal2(params.value),
      },
      {
        headerName: '启用',
        field: 'enabled',
        width: 110,
        editable: true,
        headerComponent: SortableHeader,
        cellRenderer: CheckboxRenderer,
        cellEditor: CheckboxEditor,
        cellEditorPopup: true,
        valueParser: enabledParser,
      },
      {
        colId: 'actions',
        headerName: '操作',
        pinned: 'right',
        width: 84,
        sortable: false,
        filter: false,
        resizable: false,
        editable: false,
        cellRenderer: RowActionsRenderer,
        cellRendererParams: {
          onInsertAbove: (node: IRowNode<OrderRow>) => insertRowAbove(node),
          onDelete: (node: IRowNode<OrderRow>) => deleteRow(node),
        },
      },
    ],
    [insertRowAbove, deleteRow, openProductSearch],
  );

  const defaultColDef = useMemo(() => ({ sortable: true, resizable: true, filter: true }), []);
  const getRowId = useCallback((params: GetRowIdParams<OrderRow>) => params.data.id, []);
  const getRowClass = useCallback((params: RowClassParams<OrderRow>) => (params.data?.spare ? 'spare-row' : ''), []);

  const copySample = async () => {
    try {
      await navigator.clipboard.writeText(SAMPLE_TSV);
      setPasteInfo('示例数据已复制，点击网格最后一个单元格后按 Ctrl+V');
      pushLog('已复制 6 行 × 8 列 TSV（隐藏商品ID不参与 Excel 映射）到系统剪贴板');
    } catch {
      setPasteInfo('自动复制失败，请手动选中下方表格后复制');
    }
  };

  const searchProductId = productSearchNode?.data?.productId;
  const currentSearchProduct = searchProductId
    ? PRODUCTS.find((product) => product.id === searchProductId) ?? null
    : null;

  return (
    <>
      <section className="panel" id="paste">
        <div className="panel-head">
          <span className="badge">1</span>
          <div>
            <h2>Excel 区域复制 → 粘贴 → 自动增行</h2>
            <p>Community 版无 ClipboardModule，粘贴由应用自己解析。Excel 列与表格可见列一一对应（隐藏的商品ID不参与）；只读列有值也会被忽略。末尾始终保留一个空行，排序时也排最后。</p>
          </div>
        </div>
        <div className="sample-bar">
          <button type="button" onClick={copySample}>复制 6 行示例数据</button>
          <span className="hint">{pasteInfo}</span>
        </div>
        <table className="sample-table">
          <thead>
            <tr>{SAMPLE_HEADERS.map((header) => <th key={header}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {SAMPLE_ROWS.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, index) => (
                  <td key={index} className={index === 1 || index === 2 || index === 3 ? 'muted' : ''}>{cell || '自动计算'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel grid-panel">
        <div className="grid-wrap" onPaste={handlePaste}>
          <AgGridReact<OrderRow>
            theme={gridTheme}
            rowData={rowData}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            getRowId={getRowId}
            getRowClass={getRowClass}
            postSortRows={postSortRows}
            onGridReady={(params) => {
              apiRef.current = params.api;
              ensureTrailingBlankRow(params.api);
              pushLog('表格就绪：3 行数据 + 1 空行（Community / MIT）');
            }}
            onCellValueChanged={onCellValueChanged}
            onSortChanged={onSortChanged}
            animateRows
            stopEditingWhenCellsLoseFocus
          />
        </div>
        <div className="stat-bar">
          <span>当前数据行 <strong>{stats.rows}</strong></span>
          <span>金额合计 <strong>{formatDecimal2(stats.total)}</strong></span>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <span className="badge">2 · 3</span>
          <div>
            <h2>内嵌组件 &amp; 值变更监听</h2>
            <p>双击「商品编码」弹出 5 列 AutoComplete，或点击「商品名称」右侧搜索图标打开条件查询弹窗；两种方式都回写商品ID（隐藏只读）/编码/名称/规格/库存。「启用」列点击切换 Checkbox。数量/单价/金额三向联动：数量×单价算金额（2 位），金额÷单价算数量、金额÷数量算单价（3 位）；手动输入金额时单价优先反推数量。联动结果使用独立事件源，不会回灌死循环。</p>
          </div>
        </div>
        <div className="log-head"><span>事件日志（最近 {logs.length} 条）</span><button type="button" onClick={() => setLogs([])}>清空</button></div>
        <div className="log-box">
          {logs.length === 0 ? <div className="log-empty">等待操作…</div> : logs.map((line, index) => <div key={`${index}-${line}`}>{line}</div>)}
        </div>
      </section>

      {productSearchNode && (
        <ProductSearchDialog
          currentProduct={currentSearchProduct}
          onConfirm={confirmProductSearch}
          onCancel={cancelProductSearch}
        />
      )}
    </>
  );
}
