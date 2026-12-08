import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, computed, effect, ElementRef, inject, OnDestroy, signal, ViewChild } from '@angular/core';
import {
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar
} from '@ionic/angular/standalone';
import { Chart } from 'chart.js/auto';
import { FinanceStore } from '../../core/finance.store';
import { PeriodHeaderComponent } from '../../shared/period-header.component';
import { SummaryStripComponent } from '../../shared/summary-strip.component';

type AnalysisMode = 'expense_overview' | 'income_overview' | 'cash_flow' | 'account_analysis';

@Component({
  selector: 'app-analysis-page',
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonIcon,
    PeriodHeaderComponent,
    SummaryStripComponent
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-menu-button class="mm-mobile-only"></ion-menu-button>
        </ion-buttons>
        <ion-title>Analysis</ion-title>
      </ion-toolbar>
      <app-period-header></app-period-header>
      <app-summary-strip></app-summary-strip>
    </ion-header>

    <ion-content>
      <div class="page-wrap">
        <ion-segment [value]="mode()" (ionChange)="onModeChange($event.detail.value)">
          <ion-segment-button value="expense_overview">Expense</ion-segment-button>
          <ion-segment-button value="income_overview">Income</ion-segment-button>
          <ion-segment-button value="cash_flow">Flow</ion-segment-button>
          <ion-segment-button value="account_analysis">Accounts</ion-segment-button>
        </ion-segment>

        <div class="analysis-grid">
          <div class="chart-card mm-card">
            <h3>{{ chartTitle() }}</h3>
            <div class="canvas-box">
              <canvas #chartCanvas></canvas>
            </div>
          </div>

          <div class="breakdown-card mm-card">
            <h3>Breakdown</h3>

            @if (mode() === 'expense_overview' || mode() === 'income_overview') {
              @if (activeBreakdown().length === 0) {
                <p class="mm-muted empty-msg">No {{ mode() === 'expense_overview' ? 'expense' : 'income' }} records in this period.</p>
              } @else {
                <div class="breakdown-list">
                  @for (row of activeBreakdown(); track row.category.id) {
                    <div class="breakdown-row">
                      <div class="row-top">
                        <span class="cat-dot" [style.background]="row.category.color">
                          <ion-icon [name]="row.category.icon"></ion-icon>
                        </span>
                        <span class="row-name">{{ row.category.name }}</span>
                        <span class="row-pct mm-muted">{{ row.percentage.toFixed(1) }}%</span>
                        <strong class="row-amt">{{ store.formatMoney(row.totalMinor) }}</strong>
                      </div>
                      <div class="bar-track">
                        <div class="bar-fill" [style.width.%]="row.percentage" [style.background]="row.category.color"></div>
                      </div>
                    </div>
                  }
                </div>
              }
            } @else if (mode() === 'account_analysis') {
              <div class="breakdown-list">
                @for (acc of store.accountsWithBalances(); track acc.id) {
                  <div class="breakdown-row account-row">
                    <span class="cat-dot" [style.background]="acc.color">
                      <ion-icon [name]="acc.icon"></ion-icon>
                    </span>
                    <span class="row-name">{{ acc.name }}</span>
                    <strong
                      [class.mm-amount-income]="acc.balanceMinor >= 0"
                      [class.mm-amount-expense]="acc.balanceMinor < 0"
                    >
                      {{ store.formatMoney(acc.balanceMinor) }}
                    </strong>
                  </div>
                }
              </div>
            } @else {
              <div class="flow-stats">
                <div class="flow-stat">
                  <span class="mm-muted">Total Income</span>
                  <strong class="mm-amount-income">{{ store.formatMoney(store.periodTotals().incomeMinor) }}</strong>
                </div>
                <div class="flow-stat">
                  <span class="mm-muted">Total Expense</span>
                  <strong class="mm-amount-expense">{{ store.formatMoney(store.periodTotals().expenseMinor) }}</strong>
                </div>
                <div class="flow-stat">
                  <span class="mm-muted">Net Cash Flow</span>
                  <strong
                    [class.mm-amount-income]="store.periodTotals().netMinor >= 0"
                    [class.mm-amount-expense]="store.periodTotals().netMinor < 0"
                  >
                    {{ store.formatMoney(store.periodTotals().netMinor, true) }}
                  </strong>
                </div>
              </div>
            }
          </div>
        </div>
      </div>
    </ion-content>
  `,
  styles: [`
    .page-wrap {
      max-width: 1120px;
      margin: 0 auto;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .analysis-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
    }
    @media (min-width: 900px) {
      .analysis-grid {
        grid-template-columns: 1fr 1fr;
      }
    }
    .chart-card, .breakdown-card {
      padding: 16px;
    }
    .chart-card h3, .breakdown-card h3 {
      margin: 0 0 12px;
      font-size: 16px;
      font-weight: 700;
    }
    .canvas-box {
      position: relative;
      height: 290px;
    }
    .breakdown-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .breakdown-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .breakdown-row.account-row {
      flex-direction: row;
      align-items: center;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--mm-border);
    }
    .row-top {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    .cat-dot {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      color: #fff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 15px;
      flex-shrink: 0;
    }
    .row-name {
      flex: 1;
      font-weight: 600;
    }
    .row-pct {
      font-size: 12px;
    }
    .bar-track {
      height: 7px;
      border-radius: 4px;
      background: var(--mm-bg);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.45s var(--mm-ease);
    }
    .flow-stats {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .flow-stat {
      display: flex;
      justify-content: space-between;
      padding: 10px 0;
      border-bottom: 1px solid var(--mm-border);
      font-size: 15px;
    }
    .empty-msg {
      padding: 20px 0;
      text-align: center;
    }
  `]
})
export class AnalysisPage implements AfterViewInit, OnDestroy {
  readonly store = inject(FinanceStore);
  readonly mode = signal<AnalysisMode>('expense_overview');

  @ViewChild('chartCanvas') chartCanvas?: ElementRef<HTMLCanvasElement>;
  private chartInstance: Chart | null = null;
  private readonly viewReady = signal(false);

  readonly activeBreakdown = computed(() =>
    this.mode() === 'income_overview'
      ? this.store.getCategoryBreakdown('income')
      : this.store.getCategoryBreakdown('expense')
  );

  readonly chartTitle = computed(() => {
    switch (this.mode()) {
      case 'expense_overview':
        return 'Expense by Category';
      case 'income_overview':
        return 'Income by Category';
      case 'cash_flow':
        return 'Income vs Expense Flow';
      case 'account_analysis':
        return 'Account Balances';
    }
  });

  constructor() {
    effect(() => {
      if (!this.viewReady()) return;
      // Track dependencies reactively
      this.mode();
      this.store.periodTransactions();
      this.store.accountsWithBalances();
      this.store.settings();
      this.renderChart();
    });
  }

  ngAfterViewInit(): void {
    this.viewReady.set(true);
    this.renderChart();
  }

  ngOnDestroy(): void {
    this.chartInstance?.destroy();
  }

  onModeChange(val: unknown): void {
    if (
      val === 'expense_overview' ||
      val === 'income_overview' ||
      val === 'cash_flow' ||
      val === 'account_analysis'
    ) {
      this.mode.set(val);
    }
  }

  private renderChart(): void {
    const canvas = this.chartCanvas?.nativeElement;
    if (!canvas) return;
    this.chartInstance?.destroy();

    const factor = Math.pow(10, this.store.settings().decimalPlaces);
    const currentMode = this.mode();

    if (currentMode === 'expense_overview' || currentMode === 'income_overview') {
      const items = this.activeBreakdown();
      this.chartInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
          labels: items.length ? items.map((i) => i.category.name) : ['No Data'],
          datasets: [
            {
              data: items.length ? items.map((i) => i.totalMinor / factor) : [1],
              backgroundColor: items.length ? items.map((i) => i.category.color) : ['#cfd8dc'],
              borderWidth: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom' } }
        }
      });
      return;
    }

    if (currentMode === 'account_analysis') {
      const accounts = this.store.accountsWithBalances();
      this.chartInstance = new Chart(canvas, {
        type: 'bar',
        data: {
          labels: accounts.map((a) => a.name),
          datasets: [
            {
              label: `Balance (${this.store.settings().currencySymbol})`,
              data: accounts.map((a) => a.balanceMinor / factor),
              backgroundColor: accounts.map((a) => a.color),
              borderRadius: 8
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } }
        }
      });
      return;
    }

    // Cash flow grouped by date/month bucket
    const bucketMap = new Map<string, { income: number; expense: number }>();
    for (const tx of this.store.periodTransactions()) {
      const d = new Date(tx.occurredAt);
      const label =
        this.store.periodGranularity() === 'yearly' || this.store.periodGranularity() === 'all'
          ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
          : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const bucket = bucketMap.get(label) ?? { income: 0, expense: 0 };
      if (tx.type === 'income') bucket.income += tx.amountMinor / factor;
      else if (tx.type === 'expense') bucket.expense += tx.amountMinor / factor;
      bucketMap.set(label, bucket);
    }

    const labels = Array.from(bucketMap.keys()).reverse();
    const values = Array.from(bucketMap.values()).reverse();

    this.chartInstance = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Income', data: values.map((v) => v.income), backgroundColor: '#2e7d32', borderRadius: 6 },
          { label: 'Expense', data: values.map((v) => v.expense), backgroundColor: '#d32f2f', borderRadius: 6 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'bottom' } }
      }
    });
  }
}
