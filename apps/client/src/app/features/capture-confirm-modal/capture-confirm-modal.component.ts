import { CommonModule } from '@angular/common';
import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CapturedDraft, matchMerchantRule, TransactionType } from '@fynvo/shared';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonHeader,
  IonIcon,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToolbar,
  ModalController
} from '@ionic/angular/standalone';
import { FinanceStore } from '../../core/finance.store';

@Component({
  selector: 'app-capture-confirm-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonSegment,
    IonSegmentButton,
    IonCheckbox
  ],
  template: `
    <div class="confirm-shell">
      <ion-header>
        <ion-toolbar>
          <ion-buttons slot="start">
            <ion-button (click)="defer()" aria-label="Keep in Pending Review">
              <ion-icon slot="icon-only" name="close"></ion-icon>
            </ion-button>
          </ion-buttons>
          <ion-title>Confirm Alert</ion-title>
          <ion-buttons slot="end">
            <span class="source-pill">{{ sourceLabel() }}</span>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>

      <div class="confirm-body">
        <div class="hero-card">
          <div class="hero-top">
            <ion-segment [value]="txType()" (ionChange)="onTypeChange($event.detail.value)">
              <ion-segment-button value="expense">Expense</ion-segment-button>
              <ion-segment-button value="income">Income</ion-segment-button>
            </ion-segment>
          </div>

          <div class="hero-amount-row">
            <span
              class="hero-amount mm-num"
              [class.mm-amount-expense]="txType() === 'expense'"
              [class.mm-amount-income]="txType() === 'income'"
            >
              {{ store.formatMoney(draft.amountMinor) }}
            </span>
            <span class="conf-badge">{{ draft.confidence | titlecase }}</span>
          </div>

          @if (draft.rawText && draft.rawText !== note()) {
            <div class="raw-quote">“{{ draft.rawText }}”</div>
          }
        </div>

        <label class="field-box">
          Merchant / Note
          <input
            type="text"
            class="mm-input"
            [ngModel]="note()"
            (ngModelChange)="note.set($event)"
            placeholder="Merchant or description"
          />
        </label>

        <div class="field-grid">
          <label class="field-box">
            Account
            <select class="mm-input" [ngModel]="accountId()" (ngModelChange)="accountId.set($event)">
              @for (acc of store.activeAccounts(); track acc.id) {
                <option [value]="acc.id">{{ acc.name }}</option>
              }
            </select>
          </label>

          <label class="field-box">
            Category
            <select class="mm-input" [ngModel]="categoryId()" (ngModelChange)="categoryId.set($event)">
              @for (cat of availableCategories(); track cat.id) {
                <option [value]="cat.id">{{ cat.name }}</option>
              }
            </select>
          </label>
        </div>

        <label class="remember-row">
          <ion-checkbox
            [checked]="rememberRule()"
            (ionChange)="rememberRule.set($event.detail.checked)"
          ></ion-checkbox>
          <span>Remember payee &amp; category rule for future alerts</span>
        </label>

        <div class="action-row">
          <ion-button fill="outline" color="danger" (click)="dismiss()">
            Dismiss
          </ion-button>
          <ion-button fill="outline" (click)="editMore()">
            Edit
          </ion-button>
          <ion-button class="save-btn" (click)="save()">
            <ion-icon slot="start" name="checkmark-circle-outline"></ion-icon>
            Save
          </ion-button>
        </div>

        <p class="defer-hint mm-muted">Close (✕) keeps this alert in Pending Review.</p>
      </div>
    </div>
  `,
  styles: [`
    .confirm-shell {
      display: flex;
      flex-direction: column;
      background: var(--mm-surface);
      color: var(--mm-text);
      width: 100%;
    }
    .source-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 4px 8px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.2);
      color: #ffffff;
      margin-right: 4px;
    }
    .confirm-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: calc(88vh - 54px);
      overflow-y: auto;
    }
    .hero-card {
      padding: 12px;
      border-radius: 14px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface-elevated);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .hero-amount-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .hero-amount {
      font-size: 28px;
      font-weight: 800;
      line-height: 1.1;
    }
    .conf-badge {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text-muted);
    }
    .raw-quote {
      font-size: 12px;
      line-height: 1.35;
      color: var(--mm-text-muted);
      padding: 7px 9px;
      border-radius: 9px;
      background: var(--mm-surface);
      border: 1px dashed var(--mm-border);
      word-break: break-word;
    }
    .field-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .field-box {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--mm-text-muted);
    }
    .mm-input {
      width: 100%;
      padding: 9px 11px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-bg);
      color: var(--mm-text);
      font-size: 14px;
    }
    .action-row {
      display: grid;
      grid-template-columns: 0.9fr 0.9fr 1.2fr;
      gap: 8px;
      margin-top: 2px;
    }
    .action-row ion-button {
      margin: 0;
      --border-radius: 10px;
      font-weight: 700;
    }
    .defer-hint {
      margin: 0;
      font-size: 11px;
      text-align: center;
    }
    .remember-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-weight: 600;
      color: var(--mm-text-muted);
    }
  `]
})
export class CaptureConfirmModalComponent implements OnInit {
  private readonly modalCtrl = inject(ModalController);
  readonly store = inject(FinanceStore);

  @Input({ required: true }) draft!: CapturedDraft;

  readonly txType = signal<'expense' | 'income'>('expense');
  readonly note = signal('');
  readonly accountId = signal('');
  readonly categoryId = signal('');
  readonly rememberRule = signal(true);

  readonly availableCategories = computed(() =>
    this.txType() === 'income' ? this.store.incomeCategories() : this.store.expenseCategories()
  );

  readonly sourceLabel = computed(() => {
    switch (this.draft?.source) {
      case 'notification':
        return 'Notification';
      case 'webhook':
        return 'Webhook';
      case 'recurring':
        return 'Recurring';
      default:
        return 'Auto';
    }
  });

  ngOnInit(): void {
    this.txType.set(this.draft.type === 'income' ? 'income' : 'expense');
    this.note.set(this.draft.note || this.draft.merchant || '');
    this.accountId.set(this.draft.accountId || this.store.activeAccounts()[0]?.id || '');

    const cats = this.availableCategories();
    const matched = cats.find((c) => c.id === this.draft.categoryId);
    this.categoryId.set(matched?.id ?? cats[0]?.id ?? '');
  }

  onTypeChange(value: unknown): void {
    if (value !== 'expense' && value !== 'income') return;
    this.txType.set(value);
    const cats = this.availableCategories();
    if (!cats.some((c) => c.id === this.categoryId())) {
      this.categoryId.set(cats[0]?.id ?? '');
    }
  }

  async defer(): Promise<void> {
    await this.modalCtrl.dismiss(null, 'defer');
  }

  async dismiss(): Promise<void> {
    await this.store.dismissDraft(this.draft.id);
    await this.modalCtrl.dismiss(null, 'dismiss');
  }

  async editMore(): Promise<void> {
    const editedDraft: CapturedDraft = {
      ...this.draft,
      type: this.txType() as TransactionType,
      accountId: this.accountId(),
      categoryId: this.categoryId() || null,
      note: this.note().trim() || this.draft.note
    };
    await this.modalCtrl.dismiss(editedDraft, 'edit');
  }

  async save(): Promise<void> {
    const cleanNote = this.note().trim() || this.draft.note || this.draft.merchant;
    const catId = this.categoryId() || null;
    const accId = this.accountId();
    const saved = await this.store.saveTransaction({
      type: this.txType(),
      amountMinor: this.draft.amountMinor,
      accountId: accId,
      toAccountId: null,
      categoryId: catId,
      note: cleanNote,
      occurredAt: this.draft.occurredAt
    });

    const haystack = `${this.draft.rawText} ${this.draft.merchant} ${this.draft.note}`;
    const existingRule = matchMerchantRule(haystack, this.store.activeMerchantRules());
    const userEdited =
      cleanNote !== this.draft.note ||
      catId !== (this.draft.categoryId ?? null) ||
      accId !== this.draft.accountId;

    let activeRule = existingRule;
    if (this.rememberRule() && userEdited) {
      activeRule = await this.store.learnMerchantRuleFromCorrection({
        rawSource: this.draft.rawText || this.draft.merchant || this.draft.note,
        cleanName: cleanNote,
        categoryId: catId,
        accountId: accId
      });
    }
    if (activeRule) {
      await this.store.recordRuleMatchAndAutoSplit(saved, activeRule);
    }

    await this.store.dismissDraft(this.draft.id);
    await this.modalCtrl.dismiss(saved, 'saved');
  }
}
