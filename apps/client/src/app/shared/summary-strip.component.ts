import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FinanceStore } from '../core/finance.store';

@Component({
  selector: 'app-summary-strip',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="summary-strip">
      <div class="summary-cell">
        <span class="label">EXPENSE</span>
        <span class="value mm-amount-expense">{{ store.formatMoney(store.periodTotals().expenseMinor) }}</span>
      </div>
      <div class="divider"></div>
      <div class="summary-cell">
        <span class="label">INCOME</span>
        <span class="value mm-amount-income">{{ store.formatMoney(store.periodTotals().incomeMinor) }}</span>
      </div>
      <div class="divider"></div>
      <div class="summary-cell">
        <span class="label">TOTAL</span>
        <span
          class="value"
          [class.mm-amount-income]="store.periodTotals().netMinor >= 0"
          [class.mm-amount-expense]="store.periodTotals().netMinor < 0"
        >
          {{ store.formatMoney(store.periodTotals().netMinor, true) }}
        </span>
      </div>
    </div>
  `,
  styles: [`
    .summary-strip {
      display: grid;
      grid-template-columns: 1fr 1px 1fr 1px 1fr;
      align-items: center;
      background: var(--mm-surface);
      border-bottom: 1px solid var(--mm-border);
      padding: 11px 10px;
    }
    .summary-cell {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      text-align: center;
    }
    .label {
      font-size: 10px;
      letter-spacing: 0.08em;
      font-weight: 800;
      color: var(--mm-text-muted);
    }
    .value {
      font-size: 15px;
      font-weight: 700;
      transition: color 0.2s var(--mm-ease);
    }
    .divider {
      height: 28px;
      width: 1px;
      background: var(--mm-border);
    }
  `]
})
export class SummaryStripComponent {
  readonly store = inject(FinanceStore);
}
