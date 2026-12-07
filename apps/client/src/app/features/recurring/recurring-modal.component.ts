import { CommonModule } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
  ModalController
} from '@ionic/angular/standalone';
import { parseMajorToMinor, RecurringFrequency, TransactionType } from '@finzo/shared';
import { FinanceStore } from '../../core/finance.store';

@Component({
  selector: 'app-recurring-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonCheckbox
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="close()">Close</ion-button>
        </ion-buttons>
        <ion-title>Recurring Rules</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="showForm.set(!showForm())">
            <ion-icon slot="start" name="add"></ion-icon>
            {{ showForm() ? 'Hide' : 'New Rule' }}
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div class="rec-wrap">
        @if (showForm()) {
          <div class="mm-card form-card">
            <ion-segment [value]="txType()" (ionChange)="onTypeChange($event.detail.value)">
              <ion-segment-button value="expense">Expense</ion-segment-button>
              <ion-segment-button value="income">Income</ion-segment-button>
              <ion-segment-button value="transfer">Transfer</ion-segment-button>
            </ion-segment>

            <div class="form-grid">
              <label>Amount ({{ store.settings().currencySymbol }})
                <input type="number" min="0" step="0.01" class="mm-input" [ngModel]="amountInput()" (ngModelChange)="amountInput.set($event)" />
              </label>
              <label>Frequency
                <select class="mm-input" [ngModel]="frequency()" (ngModelChange)="frequency.set($event)">
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
              </label>
              <label>Account
                <select class="mm-input" [ngModel]="accountId()" (ngModelChange)="accountId.set($event)">
                  @for (acc of store.activeAccounts(); track acc.id) {
                    <option [value]="acc.id">{{ acc.name }}</option>
                  }
                </select>
              </label>

              @if (txType() === 'transfer') {
                <label>To Account
                  <select class="mm-input" [ngModel]="toAccountId()" (ngModelChange)="toAccountId.set($event)">
                    @for (acc of store.activeAccounts(); track acc.id) {
                      <option [value]="acc.id" [disabled]="acc.id === accountId()">{{ acc.name }}</option>
                    }
                  </select>
                </label>
              } @else {
                <label>Category
                  <select class="mm-input" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
                    @for (cat of availableCategories(); track cat.id) {
                      <option [value]="cat.id">{{ cat.name }}</option>
                    }
                  </select>
                </label>
              }

              <label>Next Run Date
                <input type="date" class="mm-input" [ngModel]="nextDate()" (ngModelChange)="nextDate.set($event)" />
              </label>
              <label>Note (e.g. Rent, Salary, EMI)
                <input type="text" class="mm-input" [ngModel]="note()" (ngModelChange)="note.set($event)" />
              </label>
            </div>

            <div class="check-row" (click)="autoCreate.set(!autoCreate())">
              <ion-checkbox
                aria-label="Auto-post directly (uncheck to send to Pending Review)"
                [checked]="autoCreate()"
                (ionChange)="autoCreate.set($event.detail.checked)"
                (click)="$event.stopPropagation()"
              ></ion-checkbox>
              <div class="check-copy">
                <div class="check-title">Auto-post directly</div>
                <div class="mm-muted check-sub">Uncheck to send to Pending Review</div>
              </div>
            </div>

            <ion-button expand="block" [disabled]="!canSave()" (click)="saveRule()">
              Save Recurring Rule
            </ion-button>
          </div>
        }

        <div class="rules-list">
          @if (store.activeRecurringRules().length === 0) {
            <div class="mm-card empty-box mm-muted">
              No recurring rules yet. Add fixed items like Salary, Rent, Loan EMI, or Chit Fund.
            </div>
          } @else {
            @for (rule of store.activeRecurringRules(); track rule.id) {
              <div class="mm-card rule-row">
                <div class="rule-meta">
                  <strong>{{ rule.note || getCategoryName(rule.categoryId) }}</strong>
                  <span class="mm-muted">
                    {{ rule.frequency | titlecase }} • Next: {{ rule.nextRunAt | date:'mediumDate' }} • {{ rule.autoCreate ? 'Auto-post' : 'Review' }}
                  </span>
                </div>
                <strong
                  [class.mm-amount-income]="rule.type === 'income'"
                  [class.mm-amount-expense]="rule.type === 'expense'"
                  [class.mm-amount-transfer]="rule.type === 'transfer'"
                >
                  {{ store.formatMoney(rule.amountMinor) }}
                </strong>
                <ion-button fill="clear" color="danger" size="small" (click)="store.deleteRecurringRule(rule.id)" aria-label="Delete rule">
                  <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
                </ion-button>
              </div>
            }
          }
        </div>
      </div>
    </ion-content>
  `,
  styles: [`
    .rec-wrap {
      max-width: 620px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .form-card {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .form-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 10px;
    }
    label {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--mm-text-muted);
    }
    .mm-input {
      padding: 9px 11px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-bg);
      color: var(--mm-text);
      font-size: 14px;
    }
    .check-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-bg);
      cursor: pointer;
    }
    .check-row ion-checkbox {
      flex: 0 0 auto;
      --size: 18px;
      --checkbox-background-checked: var(--ion-color-primary);
      --border-color-checked: var(--ion-color-primary);
    }
    .check-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1;
    }
    .check-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--mm-text);
      line-height: 1.35;
    }
    .check-sub {
      font-size: 12px;
      line-height: 1.35;
    }
    .rules-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .rule-row {
      padding: 12px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .rule-meta {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 14px;
    }
    .rule-meta span {
      font-size: 12px;
    }
    .empty-box {
      padding: 20px;
      text-align: center;
    }
  `]
})
export class RecurringModalComponent implements OnInit {
  private readonly modalCtrl = inject(ModalController);
  readonly store = inject(FinanceStore);

  readonly showForm = signal(true);
  readonly txType = signal<TransactionType>('expense');
  readonly amountInput = signal<number>(0);
  readonly frequency = signal<RecurringFrequency>('monthly');
  readonly accountId = signal('');
  readonly toAccountId = signal('');
  readonly categoryId = signal('');
  readonly nextDate = signal(new Date().toISOString().slice(0, 10));
  readonly note = signal('');
  readonly autoCreate = signal(true);

  readonly availableCategories = computed(() =>
    this.txType() === 'income' ? this.store.incomeCategories() : this.store.expenseCategories()
  );

  readonly canSave = computed(() => {
    const minor = parseMajorToMinor(this.amountInput(), this.store.settings().decimalPlaces);
    if (minor <= 0 || !this.accountId()) return false;
    if (this.txType() === 'transfer') {
      return Boolean(this.toAccountId() && this.toAccountId() !== this.accountId());
    }
    return Boolean(this.categoryId());
  });

  ngOnInit(): void {
    const accs = this.store.activeAccounts();
    this.accountId.set(accs[0]?.id ?? '');
    this.toAccountId.set(accs[1]?.id ?? '');
    this.categoryId.set(this.availableCategories()[0]?.id ?? '');
  }

  onTypeChange(val: unknown): void {
    if (val === 'income' || val === 'expense' || val === 'transfer') {
      this.txType.set(val);
      if (val !== 'transfer') {
        this.categoryId.set(this.availableCategories()[0]?.id ?? '');
      }
    }
  }

  getCategoryName(id: string | null): string {
    if (!id) return 'Transfer';
    return this.store.activeCategories().find((c) => c.id === id)?.name ?? 'Recurring';
  }

  async saveRule(): Promise<void> {
    if (!this.canSave()) return;
    await this.store.saveRecurringRule({
      type: this.txType(),
      amountMinor: parseMajorToMinor(this.amountInput(), this.store.settings().decimalPlaces),
      accountId: this.accountId(),
      toAccountId: this.txType() === 'transfer' ? this.toAccountId() : null,
      categoryId: this.txType() === 'transfer' ? null : this.categoryId(),
      note: this.note(),
      frequency: this.frequency(),
      nextRunAt: new Date(`${this.nextDate()}T09:00:00`).toISOString(),
      autoCreate: this.autoCreate(),
      isActive: true
    });
    this.amountInput.set(0);
    this.note.set('');
    this.showForm.set(false);
  }

  async close(): Promise<void> {
    await this.modalCtrl.dismiss();
  }
}
