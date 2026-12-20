import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function readGoogleServicesWebClientId(): string {
  try {
    const gsPath = path.resolve(process.cwd(), 'android/app/google-services.json');
    if (!fs.existsSync(gsPath)) return '';
    const raw = JSON.parse(fs.readFileSync(gsPath, 'utf8')) as {
      client?: Array<{
        oauth_client?: Array<{ client_id?: string; client_type?: number }>;
        services?: {
          appinvite_service?: {
            other_platform_oauth_client?: Array<{
              client_id?: string;
              client_type?: number;
            }>;
          };
        };
      }>;
    };
    for (const c of raw.client || []) {
      const direct = c.oauth_client?.find((o) => o.client_type === 3 && o.client_id);
      if (direct?.client_id) return direct.client_id.trim();
      const other = c.services?.appinvite_service?.other_platform_oauth_client?.find(
        (o) => o.client_type === 3 && o.client_id
      );
      if (other?.client_id) return other.client_id.trim();
    }
  } catch {
    // ignore malformed google-services.json
  }
  return '';
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const googleServicesWebClientId = readGoogleServicesWebClientId();

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,mjs,wasm,webmanifest}'],
          globIgnores: ['**/ort-wasm-*.wasm'],
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/[?&]native_auth=1\b/i, /^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'gear95-google-fonts',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
            {
              urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-ocr-assets',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
              },
            },
            {
              urlPattern: /\/assets\/ort-.*\.wasm$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-ai-runtime',
                expiration: {
                  maxEntries: 12,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/(?:staticimgly\.com|.*\.staticimgly\.com)\/@imgly\/background-removal-data\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-ai-models',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/(?:unpkg\.com|cdn\.jsdelivr\.net\/npm)\/(?:@imgly|onnxruntime-web)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-ai-runtime',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 180,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    define: {
      'process.env.ADMIN_PASSWORD': JSON.stringify(
        env.ADMIN_PASSWORD || env.VITE_ADMIN_PASSWORD || ''
      ),
      'process.env.ADMIN_USERNAME': JSON.stringify(
        env.ADMIN_USERNAME || env.VITE_ADMIN_USERNAME || ''
      ),
      'process.env.GOOGLE_WEB_CLIENT_ID': JSON.stringify(
        env.VITE_GOOGLE_WEB_CLIENT_ID ||
          env.GOOGLE_WEB_CLIENT_ID ||
          googleServicesWebClientId ||
          '297885056394-7v1m9cjueaa0fj55dlfhm8p4oef9dib5.apps.googleusercontent.com'
      ),
    },
    optimizeDeps: {
      exclude: ['pdfjs-dist'],
    },
    build: {
      target: 'es2022',
    },
  };
});
