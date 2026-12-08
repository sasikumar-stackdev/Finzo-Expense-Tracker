import { CommonModule } from '@angular/common';
import { Component, EventEmitter, inject, Input, Output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonButton, IonCheckbox, IonIcon } from '@ionic/angular/standalone';
import {
  computeLineItemsTotalMinor,
  minorToMajor,
  parseMajorToMinor,
  TransactionLineItem
} from '@fynvo/shared';
import { FinanceStore } from '../core/finance.store';
import { createUuid } from '../core/seed';

@Component({
  selector: 'app-item-breakdown-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, IonButton, IonIcon, IonCheckbox],
  template: `
    <div class="breakdown-card" [class.compact]="compact">
      <div class="breakdown-head">
        <div class="head-left">
          <ion-icon name="list-outline"></ion-icon>
          <strong>Itemized Details</strong>
          <span class="count-pill">{{ items.length }}</span>
        </div>

        <label class="sync-toggle" (click)="$event.stopPropagation()">
          <ion-checkbox
            [checked]="autoSyncTotal"
            (ionChange)="onAutoSyncToggle($event.detail.checked)"
          ></ion-checkbox>
          <span>Auto-sum total</span>
        </label>
      </div>

      @if (items.length > 0) {
        <div class="reconcile-bar">
          <span>
            Items Sum: <strong class="mm-num">{{ store.formatMoney(itemsTotalMinor()) }}</strong>
          </span>

          @if (autoSyncTotal || remainingMinor() === 0) {
            <span class="status-pill matched">
              <ion-icon name="checkmark-circle-outline"></ion-icon>
              Matched
            </span>
          } @else {
            <div class="diff-group">
              <span class="status-pill diff">
                {{ remainingMinor() > 0 ? 'Unassigned: ' + store.formatMoney(remainingMinor()) : 'Over: ' + store.formatMoney(-remainingMinor()) }}
              </span>
              <button type="button" class="apply-sum-btn" (click)="syncTotalRequested.emit(itemsTotalMinor())">
                Use Sum
              </button>
            </div>
          }
        </div>

        <div class="items-list">
          @for (item of items; track item.id) {
            <div class="item-row" [class.editing]="editingId() === item.id">
              <div class="item-main">
                <div class="item-title-line">
                  <span class="item-title">{{ item.title }}</span>
                  @if ((item.quantity ?? 1) !== 1) {
                    <span class="qty-pill">×{{ item.quantity }}</span>
                  }
                </div>
                @if (item.note) {
                  <div class="item-note mm-muted">{{ item.note }}</div>
                }
              </div>

              <span class="item-amount mm-num">{{ store.formatMoney(item.amountMinor) }}</span>

              <div class="item-actions">
                <ion-button
                  fill="clear"
                  size="small"
                  (click)="startEdit(item)"
                  aria-label="Edit item"
                >
                  <ion-icon slot="icon-only" name="create-outline"></ion-icon>
                </ion-button>
                <ion-button
                  fill="clear"
                  size="small"
                  color="danger"
                  (click)="removeItem(item.id)"
                  aria-label="Delete item"
                >
                  <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
                </ion-button>
              </div>
            </div>
          }
        </div>
      } @else {
        <p class="empty-hint mm-muted">
          Split this payment into individual items (e.g. Vegetables, Milk, Delivery fee).
        </p>
      }

      <div class="item-form">
        <div class="form-row-top">
          <input
            type="text"
            class="mm-input title-input"
            placeholder="Item name (e.g. Milk, Petrol)"
            [ngModel]="titleInput()"
            (ngModelChange)="titleInput.set($event)"
            (keydown.enter)="submitItem($event)"
          />
          <input
            type="number"
            min="0.01"
            step="1"
            class="mm-input qty-input"
            placeholder="Qty"
            aria-label="Quantity"
            [ngModel]="qtyInput()"
            (ngModelChange)="qtyInput.set($event)"
            (keydown.enter)="submitItem($event)"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            class="mm-input amt-input"
            [placeholder]="'Amount (' + store.settings().currencySymbol + ')'"
            aria-label="Item amount"
            [ngModel]="amountInput()"
            (ngModelChange)="amountInput.set($event)"
            (keydown.enter)="submitItem($event)"
          />
        </div>

        <div class="form-row-bottom">
          <input
            type="text"
            class="mm-input note-input"
            placeholder="Optional detail (brand, unit...)"
            [ngModel]="noteInput()"
            (ngModelChange)="noteInput.set($event)"
            (keydown.enter)="submitItem($event)"
          />

          @if (editingId()) {
            <ion-button fill="outline" size="small" (click)="resetForm()">
              Cancel
            </ion-button>
          }

          <ion-button size="small" [disabled]="!canSubmit()" (click)="submitItem()">
            <ion-icon slot="start" [name]="editingId() ? 'checkmark' : 'add'"></ion-icon>
            {{ editingId() ? 'Update' : 'Add Item' }}
          </ion-button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .breakdown-card {
      background: var(--mm-surface-elevated);
      border: 1px solid var(--mm-border);
      border-radius: 14px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .breakdown-card.compact {
      padding: 10px;
      gap: 8px;
    }
    .breakdown-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .head-left {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
    }
    .head-left ion-icon {
      color: var(--ion-color-primary);
      font-size: 16px;
    }
    .count-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 7px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
      color: var(--mm-accent-readable);
    }
    .sync-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--mm-text-muted);
      cursor: pointer;
    }
    .sync-toggle ion-checkbox {
      --size: 16px;
      --checkbox-background-checked: var(--ion-color-primary);
      --border-color-checked: var(--ion-color-primary);
    }
    .reconcile-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 10px;
      background: var(--mm-surface);
      border: 1px solid var(--mm-border);
      font-size: 12px;
    }
    .diff-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .status-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
    }
    .status-pill.matched {
      background: color-mix(in srgb, var(--mm-income) 14%, transparent);
      color: var(--mm-income);
    }
    .status-pill.diff {
      background: color-mix(in srgb, var(--ion-color-warning) 16%, transparent);
      color: var(--ion-color-warning);
    }
    .apply-sum-btn {
      padding: 2px 8px;
      border-radius: 8px;
      border: 1px solid var(--ion-color-primary);
      background: transparent;
      color: var(--mm-accent-readable);
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .items-list {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--mm-border);
      border-radius: 10px;
      background: var(--mm-surface);
      overflow: hidden;
    }
    .item-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--mm-border);
      min-width: 0;
    }
    .item-row:last-child {
      border-bottom: none;
    }
    .item-row.editing {
      background: color-mix(in srgb, var(--ion-color-primary) 10%, transparent);
    }
    .item-main {
      flex: 1 1 0;
      min-width: 0;
    }
    .item-title-line {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .item-title {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .qty-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 6px;
      background: var(--mm-surface-elevated);
      border: 1px solid var(--mm-border);
      color: var(--mm-text-muted);
      flex-shrink: 0;
    }
    .item-note {
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .item-amount {
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .item-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .item-actions ion-button {
      margin: 0;
      width: 26px;
      height: 26px;
      min-width: 26px;
      min-height: 26px;
      --padding-start: 0;
      --padding-end: 0;
      font-size: 14px;
    }
    .empty-hint {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
    }
    .item-form {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
      border-top: 1px dashed var(--mm-border);
    }
    .form-row-top {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 64px 96px;
      gap: 6px;
    }
    .form-row-bottom {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .form-row-bottom .note-input {
      flex: 1 1 140px;
      min-width: 0;
    }
    .form-row-bottom ion-button {
      margin: 0;
      flex-shrink: 0;
    }
    .mm-input {
      width: 100%;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 9px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text);
      font-size: 13px;
    }
    @media (max-width: 420px) {
      .form-row-top {
        grid-template-columns: minmax(0, 1fr) 56px 86px;
      }
    }
  `]
})
export class ItemBreakdownEditorComponent {
  readonly store = inject(FinanceStore);

  @Input() items: TransactionLineItem[] = [];
  @Input() overallAmountMinor = 0;
  @Input() autoSyncTotal = true;
  @Input() compact = false;

  @Output() readonly itemsChange = new EventEmitter<TransactionLineItem[]>();
  @Output() readonly autoSyncTotalChange = new EventEmitter<boolean>();
  @Output() readonly syncTotalRequested = new EventEmitter<number>();

  readonly editingId = signal<string | null>(null);
  readonly titleInput = signal('');
  readonly qtyInput = signal<number | string>(1);
  readonly amountInput = signal<number | string>('');
  readonly noteInput = signal('');

  itemsTotalMinor(): number {
    return computeLineItemsTotalMinor(this.items);
  }

  remainingMinor(): number {
    return this.overallAmountMinor - this.itemsTotalMinor();
  }

  canSubmit(): boolean {
    const title = this.titleInput().trim();
    const amountMinor = parseMajorToMinor(this.amountInput(), this.store.settings().decimalPlaces);
    return title.length > 0 && amountMinor > 0;
  }

  onAutoSyncToggle(checked: boolean): void {
    this.autoSyncTotalChange.emit(checked);
    const total = this.itemsTotalMinor();
    if (checked && total > 0) {
      this.syncTotalRequested.emit(total);
    }
  }

  startEdit(item: TransactionLineItem): void {
    this.editingId.set(item.id);
    this.titleInput.set(item.title);
    this.qtyInput.set(item.quantity ?? 1);
    this.amountInput.set(minorToMajor(item.amountMinor, this.store.settings().decimalPlaces));
    this.noteInput.set(item.note ?? '');
  }

  resetForm(): void {
    this.editingId.set(null);
    this.titleInput.set('');
    this.qtyInput.set(1);
    this.amountInput.set('');
    this.noteInput.set('');
  }

  submitItem(event?: Event): void {
    event?.preventDefault();
    if (!this.canSubmit()) return;

    const cleanTitle = this.titleInput().trim();
    const amountMinor = parseMajorToMinor(this.amountInput(), this.store.settings().decimalPlaces);
    const parsedQty = Number.parseFloat(String(this.qtyInput()));
    const quantity =
      Number.isFinite(parsedQty) && parsedQty > 0 ? Math.round(parsedQty * 100) / 100 : 1;
    const note = this.noteInput().trim();

    const entry: TransactionLineItem = {
      id: this.editingId() ?? createUuid(),
      title: cleanTitle,
      amountMinor,
      quantity,
      ...(note ? { note } : {})
    };

    const currentId = this.editingId();
    const next = currentId
      ? this.items.map((x) => (x.id === currentId ? entry : x))
      : [...this.items, entry];

    this.itemsChange.emit(next);
    if (this.autoSyncTotal) {
      this.syncTotalRequested.emit(computeLineItemsTotalMinor(next));
    }
    this.resetForm();
  }

  removeItem(id: string): void {
    const next = this.items.filter((x) => x.id !== id);
    if (this.editingId() === id) {
      this.resetForm();
    }
    this.itemsChange.emit(next);
    const total = computeLineItemsTotalMinor(next);
    if (this.autoSyncTotal && next.length > 0 && total > 0) {
      this.syncTotalRequested.emit(total);
    }
  }
}
