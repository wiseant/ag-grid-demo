import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AllCommunityModule } from 'ag-grid-community';
import { AgGridProvider } from 'ag-grid-react';
import App from './App.tsx';
import './index.css';

// MIT 版（Community）：无 license、无水印、无 console 授权提示。
// 粘贴能力由 src/components/OrderGrid.tsx 自行实现，不依赖 Enterprise ClipboardModule。
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AgGridProvider modules={[AllCommunityModule]}>
      <App />
    </AgGridProvider>
  </StrictMode>,
);
