/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const process: {
  env: {
    ADMIN_PASSWORD?: string;
    ADMIN_USERNAME?: string;
    GOOGLE_WEB_CLIENT_ID?: string;
  };
};
