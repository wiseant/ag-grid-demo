import { useCallback, useMemo, useRef, useState } from 'react';
import type { ColDef, GridApi } from 'ag-grid-community';
import { PRODUCTS } from '../../types';
import { DataGridSheet, type GridRowBase } from '../../grid-kit';

interface ArchiveRow extends GridRowBase {
  productId: string;
  code: string;
  name: string;
  alias: string;
  spec: string;
  unit: string;
  category: string;
  remark: string;
}

const UNIT_BY_ID: Record<string, string> = {
  P001: '台', P002: '台', P003: '台', P004: '台', P005: '台',
  P006: '台', P007: '副', P008: '个', P009: '台', P010: '个',
};
const CATEGORY_BY_ID: Record<string, string> = {
  P001: '手机', P002: '手机', P003: '手机', P004: '电脑', P005: '电脑',
  P006: '电脑', P007: '音频', P008: '外设', P009: '显示器', P010: '外设',
};

const INITIAL_ROWS: ArchiveRow[] = PRODUCTS.map((product) => ({
  id: product.id,
  productId: product.id,
  code: product.code,
  name: product.name,
  alias: product.name.split(' ')[0],
  spec: product.spec,
  unit: UNIT_BY_ID[product.id] ?? '个',
  category: CATEGORY_BY_ID[product.id] ?? '其他',
  remark: '',
}));

const makeBlankRow = (): ArchiveRow => ({
  id: crypto.randomUUID(), productId: '', code: '', name: '', alias: '',
  spec: '', unit: '', category: '', remark: '',
});

/** 商品档案：验证 kit 在无哨兵行、无商品能力、有过滤分页场景下的通用性。 */
export default function ProductArchive() {
  const [status, setStatus] = useState('列头菜单可过滤；底部分页每页 5 条');
  const apiRef = useRef<GridApi<ArchiveRow> | null>(null);

  const columnDefs = useMemo<ColDef<ArchiveRow>[]>(() => [
    { headerName: '商品ID', field: 'productId', width: 110, editable: false, cellClass: 'readonly-cell' },
    { headerName: '商品编码', field: 'code', minWidth: 140, editable: true },
    { headerName: '商品名称', field: 'name', minWidth: 190, editable: true },
    { headerName: '别名', field: 'alias', minWidth: 120, editable: true },
    { headerName: '规格', field: 'spec', minWidth: 180, editable: true },
    { headerName: '计量单位', field: 'unit', width: 110, editable: true },
    { headerName: '类别', field: 'category', width: 110, editable: true },
    { headerName: '备注', field: 'remark', minWidth: 180, editable: true },
  ], []);

  const addProduct = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    api.applyTransaction({ add: [makeBlankRow()], addIndex: 0 });
    setStatus('已在首行插入一条空档案，可直接编辑');
  }, []);

  return (
    <section className="module">
      <div className="master-bar">
        <button type="button" className="primary-action" onClick={addProduct}>＋ 新增商品</button>
        <span className="hint">商品ID 为主键，只读；可修改编码 / 名称 / 规格等字段</span>
      </div>

      <div className="panel">
        <div className="panel-head">
          <span className="badge">档</span>
          <div>
            <h2>商品档案 · 过滤 + 分页</h2>
            <p>这一模块刻意不使用哨兵行、不使用商品选择能力、没有数值联动，用来验证通用表格壳没有把单据逻辑硬编码进去。</p>
          </div>
        </div>
        <p className="hint">{status}</p>
      </div>

      <div className="panel grid-panel">
        <DataGridSheet<ArchiveRow>
          gridId="product-archive"
          initialRowData={INITIAL_ROWS}
          columnDefs={columnDefs}
          createBlankRow={makeBlankRow}
          enableSpareRow={false}
          pagination
          paginationPageSize={5}
          paginationPageSizes={[5, 10, 20]}
          height={460}
          onStatus={setStatus}
          onGridReady={(api) => { apiRef.current = api; }}
        />
      </div>
    </section>
  );
}
