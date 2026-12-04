import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tndigitalpass.app',
  appName: 'TN Digital Pass',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    allowNavigation: [
      'tn-digital-pass.ai.studio',
      'tnbusverify-9114.ai.studio',
      'tn-digital-pass-688398324995.asia-southeast1.run.app',
      'lateral-course-t9v0l.firebaseapp.com',
      'accounts.google.com',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: '#0B1F3A',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#0B1F3A',
    },
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
    },
  },
};

export default config;
