import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gear95.pdfeditor',
  appName: 'Gear95',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
