import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.finzo.tracker',
  appName: 'Finzo',
  webDir: 'dist/finzo-client',
  server: {
    androidScheme: 'https'
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#1B5E20'
    }
  }
};

export default config;
