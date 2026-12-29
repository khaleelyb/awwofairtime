import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Telegram Mini App setup. In a normal browser this does nothing harmful.
const tg = (window as unknown as { Telegram?: { WebApp?: any } }).Telegram?.WebApp;
if (tg?.initData) {
  const theme = () => {
    document.documentElement.dataset.theme = tg.colorScheme;
    const bg = tg.colorScheme === "dark" ? "#140f21" : "#f3f1f8";
    tg.setHeaderColor?.(bg);
    tg.setBackgroundColor?.(bg);
  };
  theme();
  tg.onEvent("themeChanged", theme);
  tg.ready();
  tg.expand();
  document.addEventListener("click", (event) => {
    if ((event.target as Element).closest("button")) tg.HapticFeedback?.selectionChanged();
  });
}
