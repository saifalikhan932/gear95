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

function deduplicateWasmBundlePlugin() {
  return {
    name: 'gear95-deduplicate-wasm-assets',
    generateBundle(_options: unknown, bundle: Record<string, { type?: string; fileName?: string }>) {
      for (const key of Object.keys(bundle)) {
        if (/^assets\/(?:mupdf-wasm|harfbuzz)(?:-[^/]+)?\.wasm$/i.test(key)) {
          delete bundle[key];
        }
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const googleServicesWebClientId = readGoogleServicesWebClientId();

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      deduplicateWasmBundlePlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: false,
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,mjs,ttf,webmanifest}'],
          globIgnores: ['**/wasm/**'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/[?&]native_auth=1\b/i, /^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /\/wasm\/.*\.wasm$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-wasm-engines',
                expiration: {
                  maxEntries: 8,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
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
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/storage\.googleapis\.com\/mediapipe-models\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gear95-mediapipe-models',
                expiration: {
                  maxEntries: 20,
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
      exclude: ['pdfjs-dist', 'mupdf', 'harfbuzzjs'],
    },
    build: {
      target: 'es2022',
    },
  };
});
