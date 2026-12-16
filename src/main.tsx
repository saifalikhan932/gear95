import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { NativeAuthBridgeView, isNativeAuthBridgeRequest } from './components/NativeAuthBridgeView';
import { AuthProvider } from './contexts/AuthContext';
import { isNativeApp } from './utils/nativeFile';

const isNativeAuthBridge = isNativeAuthBridgeRequest();

if (
  !isNativeApp() &&
  !isNativeAuthBridge &&
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator
) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isNativeAuthBridge ? (
      <NativeAuthBridgeView />
    ) : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </StrictMode>
);
