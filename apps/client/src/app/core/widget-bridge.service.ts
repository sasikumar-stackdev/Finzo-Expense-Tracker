import { effect, inject, Injectable, Injector } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { AutoCaptureNative } from './auto-capture.service';
import { FinanceStore } from './finance.store';

@Injectable({ providedIn: 'root' })
export class WidgetBridgeService {
  private readonly store = inject(FinanceStore);
  private readonly injector = inject(Injector);
  private initialized = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  init(): void {
    if (!this.isAndroid || this.initialized) return;
    this.initialized = true;

    effect(
      () => {
        if (!this.store.initialized()) return;
        this.store.activeTransactions();
        this.store.pendingDrafts();
        this.store.settings();
        this.scheduleSync();
      },
      { injector: this.injector }
    );
  }

  private scheduleSync(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.pushSnapshot();
    }, 150);
  }

  async pushSnapshot(): Promise<void> {
    if (!this.isAndroid || !this.store.initialized()) return;

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const monthKey = todayKey.slice(0, 7);

    let todayExpenseMinor = 0;
    let monthExpenseMinor = 0;
    let monthIncomeMinor = 0;

    for (const tx of this.store.activeTransactions()) {
      const localDate = new Date(tx.occurredAt);
      const txDay = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
      const txMonth = txDay.slice(0, 7);

      if (tx.type === 'expense') {
        if (txDay === todayKey) todayExpenseMinor += tx.amountMinor;
        if (txMonth === monthKey) monthExpenseMinor += tx.amountMinor;
      } else if (tx.type === 'income' && txMonth === monthKey) {
        monthIncomeMinor += tx.amountMinor;
      }
    }

    const settings = this.store.settings();
    const monthLabel = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    try {
      await AutoCaptureNative.updateWidgetData({
        todayExpenseFormatted: this.store.formatMoney(todayExpenseMinor),
        monthExpenseFormatted: this.store.formatMoney(monthExpenseMinor),
        monthIncomeFormatted: this.store.formatMoney(monthIncomeMinor),
        netWorthFormatted: this.store.formatMoney(this.store.totalNetWorthMinor()),
        monthLabel,
        pendingCount: this.store.pendingDrafts().length,
        currencySymbol: settings.currencySymbol,
        decimalPlaces: settings.decimalPlaces,
        todayExpenseMinor,
        monthExpenseMinor,
        monthIncomeMinor
      });
    } catch {
      // Ignore outside Android native runtime
    }
  }
}
