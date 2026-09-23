import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store';
import { OverlayProvider } from './components/Overlay';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <OverlayProvider>
        <App />
      </OverlayProvider>
    </StoreProvider>
  </StrictMode>,
);
