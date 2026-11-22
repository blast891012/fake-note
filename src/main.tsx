import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store';
import { OverlayProvider } from './components/Overlay';
import './styles.css';
import { DEV } from './lib/edition';

// /dev added to the home screen should open /dev again, not the root.
if (DEV) document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.setAttribute('href', '/manifest-dev.webmanifest');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <OverlayProvider>
        <App />
      </OverlayProvider>
    </StoreProvider>
  </StrictMode>,
);
