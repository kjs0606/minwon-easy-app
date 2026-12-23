import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { loadServerKeys } from './services/serverStatus';

// 서버에 키가 있는지 확인한 뒤 화면을 그립니다.
void loadServerKeys().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
