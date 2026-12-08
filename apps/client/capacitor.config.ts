import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fynvo.tracker',
  appName: 'Fynvo',
  webDir: 'dist/fynvo-client',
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
