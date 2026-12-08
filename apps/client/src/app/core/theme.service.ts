import { Injectable, signal } from '@angular/core';
import { ThemeMode } from '@fynvo/shared';

export interface AccentPreset {
  name: string;
  hex: string;
  shade: string;
  darkHeader: string;
  darkPrimary: string;
}

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  { name: 'Emerald', hex: '#1b6b46', shade: '#145235', darkHeader: '#13241c', darkPrimary: '#34d399' },
  { name: 'Indigo', hex: '#364fc7', shade: '#2b3fa3', darkHeader: '#171e38', darkPrimary: '#748ffc' },
  { name: 'Cobalt', hex: '#1565c0', shade: '#0d47a1', darkHeader: '#122238', darkPrimary: '#4dabf7' },
  { name: 'Terracotta', hex: '#c84b31', shade: '#a33923', darkHeader: '#2c1915', darkPrimary: '#ff876b' },
  { name: 'Plum', hex: '#6a1b9a', shade: '#4e1373', darkHeader: '#241430', darkPrimary: '#c084fc' },
  { name: 'Graphite', hex: '#263238', shade: '#1b2429', darkHeader: '#181e22', darkPrimary: '#94a3b8' }
];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly isDark = signal(false);
  private mediaQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  private currentMode: ThemeMode = 'system';
  private currentAccent = ACCENT_PRESETS[0].hex;

  constructor() {
    this.mediaQuery?.addEventListener('change', () => {
      if (this.currentMode === 'system') {
        this.applyMode('system', this.currentAccent);
      }
    });
  }

  applyMode(mode: ThemeMode, accentColor?: string): void {
    this.currentMode = mode;
    if (accentColor) {
      this.currentAccent = accentColor;
    }

    const prefersDark = this.mediaQuery?.matches ?? false;
    const shouldUseDark = mode === 'dark' || (mode === 'system' && prefersDark);

    this.isDark.set(shouldUseDark);
    document.documentElement.classList.toggle('ion-palette-dark', shouldUseDark);

    const preset = ACCENT_PRESETS.find((p) => p.hex.toLowerCase() === this.currentAccent.toLowerCase());
    const primary = preset?.hex ?? this.currentAccent;
    const shade = preset?.shade ?? primary;
    const darkHeader = preset?.darkHeader ?? '#181e22';
    const darkPrimary = preset?.darkPrimary ?? '#34d399';

    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--ion-color-primary', primary);
    rootStyle.setProperty('--ion-color-primary-shade', shade);
    rootStyle.setProperty('--ion-color-primary-tint', primary);
    rootStyle.setProperty('--mm-header-bg', shouldUseDark ? darkHeader : primary);
    rootStyle.setProperty('--mm-accent-readable', shouldUseDark ? darkPrimary : primary);
  }
}
