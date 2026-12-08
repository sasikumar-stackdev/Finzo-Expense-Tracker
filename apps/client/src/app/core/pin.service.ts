import { computed, inject, Injectable, signal } from '@angular/core';
import { FinanceStore } from './finance.store';

@Injectable({ providedIn: 'root' })
export class PinService {
  private readonly store = inject(FinanceStore);
  private readonly _unlocked = signal(true);

  readonly hasPasscode = computed(() => Boolean(this.store.settings().passcodeHash));
  readonly isLocked = computed(() => this.hasPasscode() && !this._unlocked());

  evaluateStartupLock(): void {
    if (this.hasPasscode()) {
      this._unlocked.set(false);
    }
  }

  lockNow(): void {
    if (this.hasPasscode()) {
      this._unlocked.set(false);
    }
  }

  async setPasscode(pin: string): Promise<void> {
    const hash = await this.hashPin(pin);
    await this.store.updateSettings({ passcodeHash: hash });
    this._unlocked.set(true);
  }

  async clearPasscode(): Promise<void> {
    await this.store.updateSettings({ passcodeHash: null });
    this._unlocked.set(true);
  }

  async verifyPin(pin: string): Promise<boolean> {
    const expected = this.store.settings().passcodeHash;
    if (!expected) {
      this._unlocked.set(true);
      return true;
    }
    const hash = await this.hashPin(pin);
    const valid = hash === expected;
    if (valid) {
      this._unlocked.set(true);
    }
    return valid;
  }

  private async hashPin(pin: string): Promise<string> {
    const data = new TextEncoder().encode(`fynvo-pin:${pin}`);
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return btoa(`fynvo-pin:${pin}`);
  }
}
