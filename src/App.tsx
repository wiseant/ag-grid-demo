import OrderGrid from './components/OrderGrid.tsx';

export default function App() {
  return (
    <main className="page">
      <header className="hero">
        <h1>AG Grid 能力验证 Demo</h1>
        <p className="subtitle">React + TypeScript + AG Grid 37 Community (MIT) · 三项能力开箱验证</p>
        <div className="feature-row">
          <div><span>01</span> Excel 区域粘贴 · 自动增行</div>
          <div><span>02</span> AutoComplete / Checkbox 内嵌</div>
          <div><span>03</span> 值变更监听 · 金额联动</div>
        </div>
      </header>
      <OrderGrid />
      <footer className="footer">AG Grid 37 Community (MIT) · Vite · React 19 · 粘贴能力由应用自行实现</footer>
    </main>
  );
}
