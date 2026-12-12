import { useState } from 'react';
import ProductArchive from './modules/product-archive/ProductArchive';
import PurchaseContract from './modules/purchase-contract/PurchaseContract';
import SalesOrder from './modules/sales-order/SalesOrder';

type TabKey = 'archive' | 'purchase' | 'sales';

const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: 'archive', label: '商品档案维护', hint: '过滤 / 分页 / 无哨兵行' },
  { key: 'purchase', label: '采购合同明细', hint: '与基线 OrderGrid 等价' },
  { key: 'sales', label: '销售订单明细', hint: '联动 + 库存超限标红' },
];

export default function App() {
  const [active, setActive] = useState<TabKey>('purchase');

  return (
    <main className="page">
      <header className="hero">
        <h1>AG Grid 组件封装演进版</h1>
        <p className="subtitle">grid-kit 泛型表格壳 + hooks · 三个业务模块共用同一套横切能力</p>
        <nav className="tabs" aria-label="业务模块">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={active === tab.key ? 'is-active' : ''}
              onClick={() => setActive(tab.key)}
            >
              <strong>{tab.label}</strong>
              <small>{tab.hint}</small>
            </button>
          ))}
        </nav>
      </header>

      {active === 'archive' && <ProductArchive />}
      {active === 'purchase' && <PurchaseContract />}
      {active === 'sales' && <SalesOrder />}

      <footer className="footer">AG Grid 37 Community (MIT) · Vite · React 19 · 粘贴 / 复制 / 快照排序均由应用自行实现</footer>
    </main>
  );
}
