import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.gear95.pdfeditor',
  appName: 'Gear95',
  webDir: 'dist',
  server: {
    allowNavigation: [
      'accounts.google.com',
      '*.google.com',
      '*.googleusercontent.com',
      'gear95.firebaseapp.com',
      '*.firebaseapp.com',
      'checkout.razorpay.com',
      'api.razorpay.com',
    ],
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#2563EB',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: '#2563EB',
      style: 'DARK',
    },
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
      },
      google: {
        webClientId:
          '297885056394-7v1m9cjueaa0fj55dlfhm8p4oef9dib5.apps.googleusercontent.com',
      },
      logLevel: 1,
    },
  },
};

export default config;
