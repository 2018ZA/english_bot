import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './i18n';
import './index.css';

const tg = (
  window as unknown as {
    Telegram?: { WebApp?: { initData: string; ready(): void; expand(): void } };
  }
).Telegram?.WebApp;
if (tg?.initData) {
  tg.ready();
  tg.expand();
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
