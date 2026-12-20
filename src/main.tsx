import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { NativeAuthBridgeView, isNativeAuthBridgeRequest } from './components/NativeAuthBridgeView';
import { GlobalErrorBoundary } from './components/GlobalErrorBoundary';
import { AuthProvider } from './contexts/AuthContext';
import { isNativeApp } from './utils/nativeFile';
import { installGlobalErrorHandlers } from './utils/systemErrorTracker';

const isNativeAuthBridge = isNativeAuthBridgeRequest();
installGlobalErrorHandlers();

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
    <GlobalErrorBoundary activeToolName="Gear95 Root">
      {isNativeAuthBridge ? (
        <NativeAuthBridgeView />
      ) : (
        <AuthProvider>
          <App />
        </AuthProvider>
      )}
    </GlobalErrorBoundary>
  </StrictMode>
);
