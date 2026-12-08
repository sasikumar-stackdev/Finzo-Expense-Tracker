import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonModal,
  IonTitle,
  IonToolbar
} from '@ionic/angular/standalone';
import { minorToMajor, parseMajorToMinor } from '@fynvo/shared';
import { BudgetProgressItem, FinanceStore } from '../../core/finance.store';
import { PeriodHeaderComponent } from '../../shared/period-header.component';

@Component({
  selector: 'app-budgets-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonButton,
    IonIcon,
    IonContent,
    IonModal,
    PeriodHeaderComponent
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-menu-button class="mm-mobile-only"></ion-menu-button>
        </ion-buttons>
        <ion-title>Budgets ({{ store.activeMonthKey() }})</ion-title>
      </ion-toolbar>
      <app-period-header></app-period-header>
    </ion-header>

    <ion-content>
      <div class="page-wrap">
        <div class="budget-summary mm-card">
          <div>
            <span class="mm-muted">Total Budgeted</span>
            <h3>{{ store.formatMoney(totalBudgetedMinor()) }}</h3>
          </div>
          <div>
            <span class="mm-muted">Total Spent (Budgeted)</span>
            <h3 class="mm-amount-expense">{{ store.formatMoney(totalSpentOnBudgetedMinor()) }}</h3>
          </div>
          <div>
            <span class="mm-muted">Remaining</span>
            <h3
              [class.mm-amount-income]="totalRemainingMinor() >= 0"
              [class.mm-amount-expense]="totalRemainingMinor() < 0"
            >
              {{ store.formatMoney(totalRemainingMinor()) }}
            </h3>
          </div>
        </div>

        <section>
          <h4 class="section-heading">Budgeted Categories ({{ budgetedItems().length }})</h4>
          @if (budgetedItems().length === 0) {
            <div class="empty-box mm-card mm-muted">No monthly budgets set for {{ store.activeMonthKey() }} yet. Pick a category below to set a limit.</div>
          } @else {
            <div class="budget-grid">
              @for (item of budgetedItems(); track item.category.id) {
                <div class="budget-card mm-card mm-card-interactive">
                  <div class="budget-top">
                    <div class="cat-dot" [style.background]="item.category.color">
                      <ion-icon [name]="item.category.icon"></ion-icon>
                    </div>
                    <div class="budget-meta">
                      <strong>{{ item.category.name }}</strong>
                      <span class="mm-muted">
                        Spent {{ store.formatMoney(item.spentMinor) }} of {{ store.formatMoney(item.limitMinor) }}
                      </span>
                    </div>
                    <ion-button fill="clear" size="small" (click)="openBudgetModal(item)">Edit</ion-button>
                  </div>

                  <div class="progress-track">
                    <div
                      class="progress-fill"
                      [style.width.%]="Math.min(item.ratio * 100, 100)"
                      [class.warn]="item.ratio >= 0.8 && item.ratio <= 1"
                      [class.over]="item.ratio > 1"
                    ></div>
                  </div>

                  <div class="budget-foot">
                    <span>{{ (item.ratio * 100).toFixed(0) }}% used</span>
                    <span
                      [class.mm-amount-income]="item.remainingMinor >= 0"
                      [class.mm-amount-expense]="item.remainingMinor < 0"
                    >
                      {{ item.remainingMinor >= 0 ? 'Remaining: ' : 'Overspent: ' }}{{ store.formatMoney(Math.abs(item.remainingMinor)) }}
                    </span>
                  </div>
                </div>
              }
            </div>
          }
        </section>

        <section>
          <h4 class="section-heading">Not Budgeted Yet ({{ unbudgetedItems().length }})</h4>
          <div class="unbudgeted-list">
            @for (item of unbudgetedItems(); track item.category.id) {
              <div class="unbudgeted-row mm-card">
                <div class="cat-dot" [style.background]="item.category.color">
                  <ion-icon [name]="item.category.icon"></ion-icon>
                </div>
                <div class="budget-meta">
                  <strong>{{ item.category.name }}</strong>
                  <span class="mm-muted">Spent this month: {{ store.formatMoney(item.spentMinor) }}</span>
                </div>
                <ion-button size="small" fill="outline" (click)="openBudgetModal(item)">Set Budget</ion-button>
              </div>
            }
          </div>
        </section>
      </div>

      <ion-modal [isOpen]="modalOpen()" (didDismiss)="modalOpen.set(false)">
        <ng-template>
          <ion-header>
            <ion-toolbar>
              <ion-buttons slot="start">
                <ion-button (click)="modalOpen.set(false)">Cancel</ion-button>
              </ion-buttons>
              <ion-title>{{ selectedItem()?.category?.name }} Budget</ion-title>
              <ion-buttons slot="end">
                <ion-button strong="true" (click)="saveBudget()">Save</ion-button>
              </ion-buttons>
            </ion-toolbar>
          </ion-header>
          <ion-content class="ion-padding">
            <div class="form-stack">
              <label>Monthly Limit for {{ store.activeMonthKey() }} ({{ store.settings().currencySymbol }})
                <input type="number" min="0" step="0.01" class="mm-input" [ngModel]="limitInput()" (ngModelChange)="limitInput.set($event)" />
              </label>
              <p class="mm-muted">Set to 0 to remove the budget limit for this category.</p>
              @if (selectedItem()?.limitMinor) {
                <ion-button fill="outline" color="danger" (click)="removeBudget()">Remove Budget</ion-button>
              }
            </div>
          </ion-content>
        </ng-template>
      </ion-modal>
    </ion-content>
  `,
  styles: [`
    .page-wrap {
      max-width: 1080px;
      margin: 0 auto;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .budget-summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
      padding: 16px;
      background: var(--mm-surface-elevated);
    }
    .budget-summary h3 {
      margin: 4px 0 0;
      font-size: 20px;
      font-weight: 800;
    }
    .section-heading {
      margin: 0 0 10px;
      font-size: 14px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--mm-text-muted);
    }
    .empty-box {
      padding: 18px;
      text-align: center;
    }
    .budget-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 12px;
    }
    .budget-card {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .budget-top, .unbudgeted-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .unbudgeted-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
      gap: 10px;
    }
    .unbudgeted-row {
      padding: 12px 14px;
    }
    .cat-dot {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 18px;
      flex-shrink: 0;
    }
    .budget-meta {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 14px;
    }
    .budget-meta span {
      font-size: 12px;
    }
    .progress-track {
      height: 8px;
      border-radius: 6px;
      background: var(--mm-bg);
      overflow: hidden;
    }
    .progress-fill {
      height: 100%;
      background: var(--mm-income);
      border-radius: 6px;
      transition: width 0.45s var(--mm-ease);
    }
    .progress-fill.warn {
      background: var(--ion-color-warning);
    }
    .progress-fill.over {
      background: var(--mm-expense);
    }
    .budget-foot {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
    }
    .form-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .form-stack label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 14px;
      font-weight: 600;
    }
    .mm-input {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text);
      font-size: 16px;
    }
  `]
})
export class BudgetsPage {
  readonly store = inject(FinanceStore);
  readonly Math = Math;

  readonly modalOpen = signal(false);
  readonly selectedItem = signal<BudgetProgressItem | null>(null);
  readonly limitInput = signal<number>(0);

  readonly budgetedItems = computed(() => this.store.budgetProgress().filter((b) => b.limitMinor > 0));
  readonly unbudgetedItems = computed(() => this.store.budgetProgress().filter((b) => b.limitMinor <= 0));

  readonly totalBudgetedMinor = computed(() =>
    this.budgetedItems().reduce((sum, item) => sum + item.limitMinor, 0)
  );
  readonly totalSpentOnBudgetedMinor = computed(() =>
    this.budgetedItems().reduce((sum, item) => sum + item.spentMinor, 0)
  );
  readonly totalRemainingMinor = computed(() => this.totalBudgetedMinor() - this.totalSpentOnBudgetedMinor());

  openBudgetModal(item: BudgetProgressItem): void {
    this.selectedItem.set(item);
    this.limitInput.set(
      item.limitMinor > 0 ? minorToMajor(item.limitMinor, this.store.settings().decimalPlaces) : 0
    );
    this.modalOpen.set(true);
  }

  async saveBudget(): Promise<void> {
    const item = this.selectedItem();
    if (!item) return;
    const limitMinor = parseMajorToMinor(this.limitInput(), this.store.settings().decimalPlaces);
    await this.store.setBudget(item.category.id, this.store.activeMonthKey(), limitMinor);
    this.modalOpen.set(false);
  }

  async removeBudget(): Promise<void> {
    const item = this.selectedItem();
    if (!item) return;
    await this.store.setBudget(item.category.id, this.store.activeMonthKey(), 0);
    this.modalOpen.set(false);
  }
}
