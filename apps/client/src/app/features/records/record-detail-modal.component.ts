import { CommonModule } from '@angular/common';
import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
  ModalController
} from '@ionic/angular/standalone';
import { computeLineItemsTotalMinor, shouldAutoSyncLineItems, Transaction, TransactionLineItem } from '@fynvo/shared';
import { FinanceStore } from '../../core/finance.store';
import { ItemBreakdownEditorComponent } from '../../shared/item-breakdown-editor.component';
import { SplitExpenseModalComponent } from '../splits/split-expense-modal.component';

@Component({
  selector: 'app-record-detail-modal',
  standalone: true,
  imports: [
    CommonModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    ItemBreakdownEditorComponent
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="close()">
            <ion-icon slot="start" name="close"></ion-icon>
            Close
          </ion-button>
        </ion-buttons>
        <ion-title>Record Details</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="editParent()">
            <ion-icon slot="start" name="create-outline"></ion-icon>
            Edit Record
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      @if (liveTx(); as tx) {
        <div class="detail-wrap">
          <div class="summary-card mm-card">
            <div class="summary-top">
              <div class="tx-icon" [style.background]="txColor(tx)">
                <ion-icon [name]="txIcon(tx)"></ion-icon>
              </div>
              <div class="summary-meta">
                <h3>{{ txTitle(tx) }}</h3>
                <div class="mm-muted summary-sub">
                  {{ accountName(tx.accountId) }}
                  @if (tx.type === 'transfer' && tx.toAccountId) {
                    <span> → {{ accountName(tx.toAccountId) }}</span>
                  }
                  • {{ tx.occurredAt | date:'medium' }}
                </div>
                @if (tx.note) {
                  <div class="summary-note">{{ tx.note }}</div>
                }
              </div>
            </div>

            <div class="overall-strip">
              <span class="mm-muted">Overall Payment</span>
              <strong
                class="overall-amount mm-num"
                [class.mm-amount-income]="tx.type === 'income'"
                [class.mm-amount-expense]="tx.type === 'expense'"
                [class.mm-amount-transfer]="tx.type === 'transfer'"
              >
                {{ formatSigned(tx) }}
              </strong>
            </div>

            @if (tx.type === 'expense') {
              <div class="split-cta-strip">
                <ion-button size="small" fill="outline" expand="block" (click)="openSplitWithFriends(tx)">
                  <ion-icon slot="start" name="people-outline"></ion-icon>
                  Split with Friends
                </ion-button>
              </div>
            }
          </div>

          <app-item-breakdown-editor
            [items]="tx.items ?? []"
            [overallAmountMinor]="tx.amountMinor"
            [autoSyncTotal]="autoSyncTotal()"
            (itemsChange)="onItemsChange(tx, $event)"
            (autoSyncTotalChange)="autoSyncTotal.set($event)"
            (syncTotalRequested)="onSyncTotal(tx, $event)"
          ></app-item-breakdown-editor>
        </div>
      }
    </ion-content>
  `,
  styles: [`
    .detail-wrap {
      max-width: 580px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .summary-card {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .summary-top {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .tx-icon {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      flex-shrink: 0;
    }
    .summary-meta {
      flex: 1;
      min-width: 0;
    }
    .summary-meta h3 {
      margin: 0;
      font-size: 17px;
      font-weight: 700;
    }
    .summary-sub {
      font-size: 12px;
      margin-top: 2px;
    }
    .summary-note {
      font-size: 13px;
      margin-top: 4px;
    }
    .overall-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 10px;
      border-top: 1px solid var(--mm-border);
      font-size: 13px;
    }
    .overall-amount {
      font-size: 22px;
      font-weight: 800;
    }
    .split-cta-strip {
      margin-top: 10px;
    }
  `]
})
export class RecordDetailModalComponent implements OnInit {
  private readonly modalCtrl = inject(ModalController);
  readonly store = inject(FinanceStore);

  @Input({ required: true }) transactionId!: string;

  readonly autoSyncTotal = signal(false);
  readonly liveTx = computed(() =>
    this.store.activeTransactions().find((t) => t.id === this.transactionId) ?? null
  );

  ngOnInit(): void {
    const tx = this.liveTx();
    if (tx) {
      this.autoSyncTotal.set(shouldAutoSyncLineItems(tx.amountMinor, tx.items));
    }
  }

  txTitle(tx: Transaction): string {
    if (tx.type === 'transfer') return 'Transfer';
    return this.store.activeCategories().find((c) => c.id === tx.categoryId)?.name ?? 'Uncategorized';
  }

  txIcon(tx: Transaction): string {
    if (tx.type === 'transfer') return 'swap-horizontal-outline';
    return this.store.activeCategories().find((c) => c.id === tx.categoryId)?.icon ?? 'pricetag-outline';
  }

  txColor(tx: Transaction): string {
    if (tx.type === 'transfer') return '#1976d2';
    return this.store.activeCategories().find((c) => c.id === tx.categoryId)?.color ?? '#607d8b';
  }

  accountName(id: string): string {
    return this.store.activeAccounts().find((a) => a.id === id)?.name ?? 'Account';
  }

  formatSigned(tx: Transaction): string {
    if (tx.type === 'income') return `+${this.store.formatMoney(tx.amountMinor)}`;
    if (tx.type === 'expense') return `-${this.store.formatMoney(tx.amountMinor)}`;
    return this.store.formatMoney(tx.amountMinor);
  }

  async onItemsChange(tx: Transaction, nextItems: TransactionLineItem[]): Promise<void> {
    const itemsSum = computeLineItemsTotalMinor(nextItems);
    const nextAmountMinor =
      this.autoSyncTotal() && nextItems.length > 0 && itemsSum > 0 ? itemsSum : tx.amountMinor;

    await this.store.saveTransaction({
      id: tx.id,
      type: tx.type,
      amountMinor: nextAmountMinor,
      accountId: tx.accountId,
      toAccountId: tx.toAccountId,
      categoryId: tx.categoryId,
      note: tx.note,
      occurredAt: tx.occurredAt,
      items: nextItems
    });
  }

  async onSyncTotal(tx: Transaction, totalMinor: number): Promise<void> {
    if (totalMinor <= 0) return;
    await this.store.saveTransaction({
      id: tx.id,
      type: tx.type,
      amountMinor: totalMinor,
      accountId: tx.accountId,
      toAccountId: tx.toAccountId,
      categoryId: tx.categoryId,
      note: tx.note,
      occurredAt: tx.occurredAt,
      items: tx.items ?? []
    });
  }

  async editParent(): Promise<void> {
    await this.modalCtrl.dismiss({ transaction: this.liveTx() }, 'edit');
  }

  async openSplitWithFriends(tx: Transaction): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: SplitExpenseModalComponent,
      componentProps: {
        presetTitle: tx.note || this.txTitle(tx),
        presetAmountMinor: tx.amountMinor,
        presetItems: tx.items ?? [],
        presetAccountId: tx.accountId,
        presetCategoryId: tx.categoryId,
        linkedTransactionId: tx.id
      }
    });
    await modal.present();
  }

  async close(): Promise<void> {
    await this.modalCtrl.dismiss(this.liveTx(), 'close');
  }
}
