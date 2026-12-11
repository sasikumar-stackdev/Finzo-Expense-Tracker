import { CommonModule } from '@angular/common';
import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToggle,
  IonToolbar,
  ModalController,
  ToastController
} from '@ionic/angular/standalone';
import {
  allocateByWeightsMinor,
  allocateEqualMinor,
  allocateItemizedMinor,
  SplitExpense,
  SplitItemAssignment,
  SplitMode,
  SplitPayer,
  SplitShare,
  TransactionLineItem
} from '@fynvo/shared';
import { FinanceStore } from '../../core/finance.store';
import { createUuid } from '../../core/seed';

interface EditableSplitItem {
  itemId: string;
  title: string;
  amountText: string;
  sharedByMemberIds: string[];
}

@Component({
  selector: 'app-split-expense-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonTitle,
    IonContent,
    IonIcon,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonToggle
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-button (click)="dismiss()">
            <ion-icon slot="start" name="close"></ion-icon>
            Cancel
          </ion-button>
        </ion-buttons>
        <ion-title>{{ existing ? 'Edit Split Expense' : 'Split Expense' }}</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="save()" [disabled]="!canSave() || saving()" [strong]="true">
            <ion-icon slot="start" name="checkmark"></ion-icon>
            Save
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content class="ion-padding">
      <div class="split-form">
        <!-- Basic Details -->
        <div class="mm-card form-card">
          <div class="field-group">
            <label class="field-label">Description</label>
            <input
              type="text"
              class="mm-input"
              [ngModel]="title()"
              (ngModelChange)="title.set($event)"
              placeholder="e.g., Dinner, Goa Villa, Cab, Groceries"
            />
          </div>

          <div class="two-col">
            <div class="field-group">
              <label class="field-label">Total Amount ({{ store.settings().currencySymbol }})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                class="mm-input mm-num amount-input"
                [ngModel]="totalText()"
                (ngModelChange)="totalText.set($event === null ? '' : String($event))"
                placeholder="0.00"
              />
            </div>
            <div class="field-group">
              <label class="field-label">Date</label>
              <input
                type="date"
                class="mm-input"
                [ngModel]="dateText()"
                (ngModelChange)="dateText.set($event)"
              />
            </div>
          </div>

          <div class="two-col">
            <div class="field-group">
              <label class="field-label">Group (Optional)</label>
              <select
                class="mm-select"
                [ngModel]="groupId() ?? ''"
                (ngModelChange)="onGroupChange($event)"
              >
                <option value="">No Group (1-on-1 / Direct)</option>
                @for (grp of store.activeSplitGroups(); track grp.id) {
                  <option [value]="grp.id">{{ grp.name }}</option>
                }
              </select>
            </div>
            <div class="field-group">
              <label class="field-label">Note (Optional)</label>
              <input
                type="text"
                class="mm-input"
                [ngModel]="note()"
                (ngModelChange)="note.set($event)"
                placeholder="Optional note"
              />
            </div>
          </div>
        </div>

        <!-- Participants + Quick Add Friend -->
        <div class="mm-card form-card">
          <div class="section-head">
            <div>
              <strong>Participants ({{ selectedMemberIds().length }})</strong>
              <div class="mm-muted small-hint">Choose everyone included in this bill</div>
            </div>
          </div>

          <div class="chip-grid">
            @for (member of store.activeSplitMembers(); track member.id) {
              <button
                type="button"
                class="member-chip"
                [class.selected]="isParticipant(member.id)"
                (click)="toggleParticipant(member.id)"
              >
                <ion-icon [name]="member.isSelf ? 'person-outline' : 'people-outline'"></ion-icon>
                <span>{{ member.name }}</span>
                @if (isParticipant(member.id)) {
                  <ion-icon name="checkmark-circle-outline" class="check-ic"></ion-icon>
                }
              </button>
            }
          </div>

          <div class="quick-add-row">
            <input
              type="text"
              class="mm-input"
              [ngModel]="quickFriendName()"
              (ngModelChange)="quickFriendName.set($event)"
              (keyup.enter)="quickAddFriend()"
              placeholder="Quick add friend name..."
            />
            <ion-button
              size="small"
              fill="outline"
              (click)="quickAddFriend()"
              [disabled]="!quickFriendName().trim()"
            >
              <ion-icon slot="start" name="person-add-outline"></ion-icon>
              Add
            </ion-button>
          </div>
        </div>

        <!-- Payer Section -->
        <div class="mm-card form-card">
          <div class="section-head">
            <div>
              <strong>Paid By</strong>
              <div class="mm-muted small-hint">Who paid the merchant or landlord?</div>
            </div>
            <ion-toggle
              [checked]="multiPayer()"
              (ionChange)="onMultiPayerToggle($event.detail.checked)"
              labelPlacement="start"
            >
              Multi-payer
            </ion-toggle>
          </div>

          @if (!multiPayer()) {
            <div class="chip-grid">
              @for (member of selectedMembers(); track member.id) {
                <button
                  type="button"
                  class="member-chip"
                  [class.selected]="singlePayerId() === member.id"
                  (click)="singlePayerId.set(member.id)"
                >
                  <span>{{ member.name }} paid {{ store.formatMoney(totalMinor()) }}</span>
                </button>
              }
            </div>
          } @else {
            <div class="rows-stack">
              @for (member of selectedMembers(); track member.id) {
                <div class="split-row">
                  <span class="row-name">{{ member.name }}</span>
                  <div class="row-input-wrap">
                    <span class="unit-prefix">{{ store.settings().currencySymbol }}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      class="mm-input mm-num compact-input"
                      [ngModel]="payerAmounts()[member.id] ?? ''"
                      (ngModelChange)="setPayerAmount(member.id, $event)"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              }
            </div>
            <div class="validation-strip" [class.valid]="payersValid()" [class.invalid]="!payersValid()">
              <span>Paid sum: {{ store.formatMoney(paidSumMinor()) }} / {{ store.formatMoney(totalMinor()) }}</span>
              @if (!payersValid() && totalMinor() > 0) {
                <span>Diff: {{ store.formatMoney(totalMinor() - paidSumMinor()) }}</span>
              }
            </div>
          }
        </div>

        <!-- Split Mode Section -->
        <div class="mm-card form-card">
          <div class="section-head">
            <strong>Split Between Participants</strong>
          </div>

          <ion-segment
            [value]="splitMode()"
            (ionChange)="onModeChange($event.detail.value)"
            mode="md"
          >
            <ion-segment-button value="equal">
              <ion-label>Equally</ion-label>
            </ion-segment-button>
            <ion-segment-button value="exact">
              <ion-label>Exact</ion-label>
            </ion-segment-button>
            <ion-segment-button value="percent">
              <ion-label>%</ion-label>
            </ion-segment-button>
            <ion-segment-button value="shares">
              <ion-label>Shares</ion-label>
            </ion-segment-button>
            <ion-segment-button value="itemized">
              <ion-label>By Item</ion-label>
            </ion-segment-button>
          </ion-segment>

          <!-- Mode 1: Equal -->
          @if (splitMode() === 'equal') {
            <div class="rows-stack">
              @for (share of computedShares(); track share.memberId) {
                <div class="split-row">
                  <span class="row-name">{{ memberName(share.memberId) }}</span>
                  <strong class="mm-num share-preview">{{ store.formatMoney(share.owedMinor) }}</strong>
                </div>
              }
            </div>
          }

          <!-- Mode 2: Exact -->
          @if (splitMode() === 'exact') {
            <div class="rows-stack">
              @for (member of selectedMembers(); track member.id) {
                <div class="split-row">
                  <span class="row-name">{{ member.name }}</span>
                  <div class="row-input-wrap">
                    <span class="unit-prefix">{{ store.settings().currencySymbol }}</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      class="mm-input mm-num compact-input"
                      [ngModel]="exactTexts()[member.id] ?? ''"
                      (ngModelChange)="setExactText(member.id, $event)"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              }
            </div>
            <div class="validation-strip" [class.valid]="sharesValid()" [class.invalid]="!sharesValid()">
              <span>Assigned: {{ store.formatMoney(exactSumMinor()) }} / {{ store.formatMoney(totalMinor()) }}</span>
              @if (totalMinor() !== exactSumMinor()) {
                <button type="button" class="link-pill" (click)="fillRemainingExact()">
                  Balance diff
                </button>
              }
            </div>
          }

          <!-- Mode 3: Percent -->
          @if (splitMode() === 'percent') {
            <div class="rows-stack">
              @for (member of selectedMembers(); track member.id) {
                <div class="split-row">
                  <div class="row-name-col">
                    <span class="row-name">{{ member.name }}</span>
                    <span class="mm-muted small-hint">{{ store.formatMoney(shareFor(member.id)) }}</span>
                  </div>
                  <div class="row-input-wrap">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      class="mm-input mm-num compact-input"
                      [ngModel]="percentTexts()[member.id] ?? ''"
                      (ngModelChange)="setPercentText(member.id, $event)"
                      placeholder="0"
                    />
                    <span class="unit-suffix">%</span>
                  </div>
                </div>
              }
            </div>
            <div class="validation-strip" [class.valid]="sharesValid()" [class.invalid]="!sharesValid()">
              <span>Total: {{ percentSum() | number:'1.0-2' }}% / 100%</span>
              @if (!sharesValid()) {
                <button type="button" class="link-pill" (click)="equalizePercents()">
                  Split 100% equally
                </button>
              }
            </div>
          }

          <!-- Mode 4: Shares -->
          @if (splitMode() === 'shares') {
            <div class="rows-stack">
              @for (member of selectedMembers(); track member.id) {
                <div class="split-row">
                  <div class="row-name-col">
                    <span class="row-name">{{ member.name }}</span>
                    <span class="mm-muted small-hint">{{ store.formatMoney(shareFor(member.id)) }}</span>
                  </div>
                  <div class="stepper-wrap">
                    <button type="button" class="step-btn" (click)="stepWeight(member.id, -1)">-</button>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      class="mm-input mm-num step-input"
                      [ngModel]="shareWeightTexts()[member.id] ?? '1'"
                      (ngModelChange)="setShareWeightText(member.id, $event)"
                    />
                    <button type="button" class="step-btn" (click)="stepWeight(member.id, 1)">+</button>
                  </div>
                </div>
              }
            </div>
          }

          <!-- Mode 5: Itemized by Line Item -->
          @if (splitMode() === 'itemized') {
            <div class="items-stack">
              @for (item of editableItems(); track item.itemId; let idx = $index) {
                <div class="item-card">
                  <div class="item-top-row">
                    <input
                      type="text"
                      class="mm-input item-title-input"
                      [ngModel]="item.title"
                      (ngModelChange)="updateItem(item.itemId, { title: $event })"
                      placeholder="Item name (e.g. Pizza)"
                    />
                    <div class="row-input-wrap">
                      <span class="unit-prefix">{{ store.settings().currencySymbol }}</span>
                      <input
                        type="number"
                        step="0.01"
                        class="mm-input mm-num item-amt-input"
                        [ngModel]="item.amountText"
                        (ngModelChange)="updateItem(item.itemId, { amountText: $event === null ? '' : String($event) })"
                        placeholder="0.00"
                      />
                    </div>
                    <button type="button" class="icon-del-btn" (click)="removeItem(item.itemId)" title="Remove item">
                      <ion-icon name="trash-outline"></ion-icon>
                    </button>
                  </div>

                  <div class="item-assignees">
                    @for (member of selectedMembers(); track member.id) {
                      <button
                        type="button"
                        class="mini-chip"
                        [class.selected]="item.sharedByMemberIds.includes(member.id)"
                        (click)="toggleItemMember(item.itemId, member.id)"
                      >
                        {{ member.name }}
                      </button>
                    }
                  </div>
                </div>
              }

              <div class="item-actions-row">
                <ion-button size="small" fill="outline" (click)="addItem()">
                  <ion-icon slot="start" name="add"></ion-icon>
                  Add Item
                </ion-button>
                @if (itemRemainderMinor() !== 0) {
                  <ion-button size="small" fill="outline" color="secondary" (click)="addRemainderItem()">
                    <ion-icon slot="start" name="add-circle-outline"></ion-icon>
                    Add {{ store.formatMoney(itemRemainderMinor()) }} Tax / Fee
                  </ion-button>
                }
              </div>

              <div class="item-summary-box">
                <div class="mm-muted small-hint">
                  Items sum: {{ store.formatMoney(itemsSumMinor()) }} •
                  Any leftover difference ({{ store.formatMoney(itemRemainderMinor()) }}) is shared proportionally
                </div>
                <div class="per-person-strip">
                  @for (share of computedShares(); track share.memberId) {
                    <span class="share-pill">
                      {{ memberName(share.memberId) }}: <strong>{{ store.formatMoney(share.owedMinor) }}</strong>
                    </span>
                  }
                </div>
              </div>
            </div>
          }
        </div>

        <!-- Optional Personal Ledger Recording -->
        <div class="mm-card form-card">
          @if (linkedTransactionId) {
            <div class="linked-badge">
              <ion-icon name="checkmark-circle-outline"></ion-icon>
              <span>Linked to your personal ledger transaction</span>
            </div>
          } @else {
            <div class="section-head">
              <div>
                <strong>Also record in Personal Ledger</strong>
                <div class="mm-muted small-hint">
                  @if (selfPaidMinor() > 0) {
                    Saves {{ store.formatMoney(selfPaidMinor()) }} outflow in your Accounts & Budgets
                  } @else {
                    Applies when You paid toward this bill
                  }
                </div>
              </div>
              <ion-toggle
                [checked]="recordInLedger()"
                [disabled]="selfPaidMinor() <= 0 || !!existing"
                (ionChange)="recordInLedger.set($event.detail.checked)"
              ></ion-toggle>
            </div>

            @if (recordInLedger() && selfPaidMinor() > 0 && !existing) {
              <div class="two-col">
                <div class="field-group">
                  <label class="field-label">Account</label>
                  <select
                    class="mm-select"
                    [ngModel]="ledgerAccountId()"
                    (ngModelChange)="ledgerAccountId.set($event)"
                  >
                    @for (acc of store.activeAccounts(); track acc.id) {
                      <option [value]="acc.id">{{ acc.name }}</option>
                    }
                  </select>
                </div>
                <div class="field-group">
                  <label class="field-label">Category</label>
                  <select
                    class="mm-select"
                    [ngModel]="ledgerCategoryId() ?? ''"
                    (ngModelChange)="ledgerCategoryId.set($event || null)"
                  >
                    @for (cat of store.expenseCategories(); track cat.id) {
                      <option [value]="cat.id">{{ cat.name }}</option>
                    }
                  </select>
                </div>
              </div>
            }
          }
        </div>
      </div>
    </ion-content>
  `,
  styles: [`
    .split-form {
      max-width: 620px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-bottom: 24px;
    }
    .form-card {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .field-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .field-label {
      font-size: 12px;
      font-weight: 700;
      color: var(--mm-text-muted);
    }
    .mm-input, .mm-select {
      width: 100%;
      padding: 9px 11px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface-elevated);
      color: var(--mm-text);
      font-size: 14px;
      font-weight: 600;
      outline: none;
    }
    .mm-input:focus, .mm-select:focus {
      border-color: var(--ion-color-primary);
    }
    .amount-input {
      font-size: 17px;
      font-weight: 800;
    }
    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    @media (max-width: 520px) {
      .two-col { grid-template-columns: 1fr; }
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .small-hint {
      font-size: 12px;
    }
    .chip-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .member-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 11px;
      border-radius: 999px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface-elevated);
      color: var(--mm-text);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .member-chip.selected {
      background: color-mix(in srgb, var(--ion-color-primary) 16%, var(--mm-surface));
      border-color: var(--ion-color-primary);
      color: var(--mm-accent-readable);
    }
    .check-ic {
      font-size: 15px;
    }
    .quick-add-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .rows-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 4px;
    }
    .split-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 6px 8px;
      border-radius: 10px;
      background: var(--mm-surface-elevated);
    }
    .row-name-col {
      display: flex;
      flex-direction: column;
    }
    .row-name {
      font-size: 14px;
      font-weight: 600;
    }
    .share-preview {
      font-size: 15px;
      color: var(--mm-text);
    }
    .row-input-wrap {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .compact-input {
      width: 104px;
      text-align: right;
      padding: 6px 8px;
    }
    .unit-prefix, .unit-suffix {
      font-size: 13px;
      font-weight: 700;
      color: var(--mm-text-muted);
    }
    .validation-strip {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 10px;
      font-size: 12px;
      font-weight: 700;
    }
    .validation-strip.valid {
      background: color-mix(in srgb, var(--mm-income) 14%, var(--mm-surface));
      color: var(--mm-income);
    }
    .validation-strip.invalid {
      background: color-mix(in srgb, var(--mm-expense) 14%, var(--mm-surface));
      color: var(--mm-expense);
    }
    .link-pill {
      border: 1px solid currentColor;
      background: transparent;
      color: inherit;
      border-radius: 999px;
      padding: 3px 9px;
      font-size: 11px;
      font-weight: 700;
      cursor: pointer;
    }
    .stepper-wrap {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .step-btn {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text);
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
    }
    .step-input {
      width: 64px;
      text-align: center;
      padding: 6px;
    }
    .items-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 4px;
    }
    .item-card {
      border: 1px solid var(--mm-border);
      border-radius: 12px;
      padding: 10px;
      background: var(--mm-surface-elevated);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .item-top-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .item-title-input {
      flex: 1;
      padding: 7px 9px;
    }
    .item-amt-input {
      width: 90px;
      text-align: right;
      padding: 7px 8px;
    }
    .icon-del-btn {
      border: none;
      background: transparent;
      color: var(--mm-expense);
      padding: 6px;
      font-size: 18px;
      cursor: pointer;
    }
    .item-assignees {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .mini-chip {
      border: 1px solid var(--mm-border);
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 12px;
      font-weight: 600;
      background: var(--mm-surface);
      color: var(--mm-text-muted);
      cursor: pointer;
    }
    .mini-chip.selected {
      background: color-mix(in srgb, var(--ion-color-primary) 18%, var(--mm-surface));
      border-color: var(--ion-color-primary);
      color: var(--mm-accent-readable);
    }
    .item-actions-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .item-summary-box {
      padding: 10px;
      border-radius: 10px;
      background: var(--mm-surface-elevated);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .per-person-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .share-pill {
      font-size: 12px;
      padding: 4px 9px;
      border-radius: 999px;
      background: var(--mm-surface);
      border: 1px solid var(--mm-border);
    }
    .linked-badge {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--mm-income);
      font-size: 13px;
      font-weight: 700;
    }
  `]
})
export class SplitExpenseModalComponent implements OnInit {
  private readonly modalCtrl = inject(ModalController);
  private readonly toastCtrl = inject(ToastController);
  readonly store = inject(FinanceStore);
  protected readonly String = String;

  @Input() existing?: SplitExpense;
  @Input() presetGroupId?: string | null;
  @Input() presetTitle?: string;
  @Input() presetAmountMinor?: number;
  @Input() presetItems?: TransactionLineItem[];
  @Input() presetAccountId?: string;
  @Input() presetCategoryId?: string | null;
  @Input() linkedTransactionId?: string | null;

  readonly saving = signal(false);
  readonly title = signal('');
  readonly totalText = signal('');
  readonly dateText = signal(new Date().toISOString().slice(0, 10));
  readonly groupId = signal<string | null>(null);
  readonly note = signal('');
  readonly quickFriendName = signal('');

  readonly selectedMemberIds = signal<string[]>([]);
  readonly multiPayer = signal(false);
  readonly singlePayerId = signal<string>('');
  readonly payerAmounts = signal<Record<string, string | undefined>>({});

  readonly splitMode = signal<SplitMode>('equal');
  readonly exactTexts = signal<Record<string, string | undefined>>({});
  readonly percentTexts = signal<Record<string, string | undefined>>({});
  readonly shareWeightTexts = signal<Record<string, string | undefined>>({});
  readonly editableItems = signal<EditableSplitItem[]>([]);

  readonly recordInLedger = signal(false);
  readonly ledgerAccountId = signal<string>('');
  readonly ledgerCategoryId = signal<string | null>(null);

  private get factor(): number {
    return Math.pow(10, this.store.settings().decimalPlaces);
  }

  readonly totalMinor = computed(() => {
    const num = Number(this.totalText());
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * this.factor);
  });

  readonly selectedMembers = computed(() => {
    const chosen = new Set(this.selectedMemberIds());
    return this.store.activeSplitMembers().filter((m) => chosen.has(m.id));
  });

  readonly computedPayers = computed<SplitPayer[]>(() => {
    const ids = this.selectedMemberIds();
    const total = this.totalMinor();
    if (!this.multiPayer()) {
      const payerId = this.singlePayerId() || this.store.selfSplitMemberId();
      return payerId ? [{ memberId: payerId, paidMinor: total }] : [];
    }
    const map = this.payerAmounts();
    return ids
      .map((memberId) => {
        const val = Number(map[memberId] ?? '0');
        return {
          memberId,
          paidMinor: Number.isFinite(val) && val > 0 ? Math.round(val * this.factor) : 0
        };
      })
      .filter((p) => p.paidMinor > 0);
  });

  readonly paidSumMinor = computed(() =>
    this.computedPayers().reduce((sum, p) => sum + p.paidMinor, 0)
  );

  readonly payersValid = computed(() => {
    const total = this.totalMinor();
    return total > 0 && this.paidSumMinor() === total;
  });

  readonly computedItemAssignments = computed<SplitItemAssignment[]>(() =>
    this.editableItems()
      .map((item) => {
        const val = Number(item.amountText);
        return {
          itemId: item.itemId,
          title: item.title.trim() || 'Item',
          amountMinor: Number.isFinite(val) ? Math.round(val * this.factor) : 0,
          sharedByMemberIds: item.sharedByMemberIds
        };
      })
      .filter((item) => item.amountMinor !== 0 && item.sharedByMemberIds.length > 0)
  );

  readonly itemsSumMinor = computed(() =>
    this.computedItemAssignments().reduce((sum, i) => sum + i.amountMinor, 0)
  );

  readonly itemRemainderMinor = computed(() => this.totalMinor() - this.itemsSumMinor());

  readonly exactSumMinor = computed(() => {
    const map = this.exactTexts();
    return this.selectedMemberIds().reduce((sum, id) => {
      const n = Number(map[id] ?? '0');
      return sum + (Number.isFinite(n) && n > 0 ? Math.round(n * this.factor) : 0);
    }, 0);
  });

  readonly percentSum = computed(() => {
    const map = this.percentTexts();
    return this.selectedMemberIds().reduce((sum, id) => {
      const n = Number(map[id] ?? '0');
      return sum + (Number.isFinite(n) && n > 0 ? n : 0);
    }, 0);
  });

  readonly computedShares = computed<SplitShare[]>(() => {
    const total = this.totalMinor();
    const ids = this.selectedMemberIds();
    if (ids.length === 0) return [];

    switch (this.splitMode()) {
      case 'equal':
        return allocateEqualMinor(total, ids);
      case 'exact': {
        const map = this.exactTexts();
        return ids.map((memberId) => {
          const n = Number(map[memberId] ?? '0');
          return {
            memberId,
            owedMinor: Number.isFinite(n) && n > 0 ? Math.round(n * this.factor) : 0
          };
        });
      }
      case 'percent': {
        const map = this.percentTexts();
        const weights = ids.map((memberId) => {
          const n = Number(map[memberId] ?? '0');
          return { memberId, weight: Number.isFinite(n) && n > 0 ? n : 0 };
        });
        const allocated = allocateByWeightsMinor(total, weights);
        const byId = new Map(allocated.map((s) => [s.memberId, s]));
        return ids.map((memberId) => byId.get(memberId) ?? { memberId, owedMinor: 0, weightOrPercent: 0 });
      }
      case 'shares': {
        const map = this.shareWeightTexts();
        const weights = ids.map((memberId) => {
          const n = Number(map[memberId] ?? '1');
          return { memberId, weight: Number.isFinite(n) && n > 0 ? n : 0 };
        });
        const allocated = allocateByWeightsMinor(total, weights);
        const byId = new Map(allocated.map((s) => [s.memberId, s]));
        return ids.map((memberId) => byId.get(memberId) ?? { memberId, owedMinor: 0, weightOrPercent: 0 });
      }
      case 'itemized':
        return allocateItemizedMinor(total, this.computedItemAssignments(), ids);
    }
  });

  readonly sharesValid = computed(() => {
    const total = this.totalMinor();
    if (total <= 0 || this.selectedMemberIds().length === 0) return false;
    const sum = this.computedShares().reduce((acc, s) => acc + s.owedMinor, 0);
    if (this.splitMode() === 'exact') return this.exactSumMinor() === total;
    if (this.splitMode() === 'percent') return Math.abs(this.percentSum() - 100) <= 0.1 && sum === total;
    if (this.splitMode() === 'shares') {
      const hasWeight = this.selectedMemberIds().some((id) => Number(this.shareWeightTexts()[id] ?? '1') > 0);
      return hasWeight && sum === total;
    }
    return sum === total;
  });

  readonly selfPaidMinor = computed(() => {
    const selfId = this.store.selfSplitMemberId();
    return this.computedPayers().find((p) => p.memberId === selfId)?.paidMinor ?? 0;
  });

  readonly canSave = computed(
    () =>
      this.title().trim().length > 0 &&
      this.totalMinor() > 0 &&
      this.selectedMemberIds().length >= 1 &&
      this.payersValid() &&
      this.sharesValid()
  );

  ngOnInit(): void {
    const dec = this.store.settings().decimalPlaces;
    const toMajorText = (minor: number) => (minor / this.factor).toFixed(dec);
    const selfId = this.store.selfSplitMemberId();

    const defaultAccount = this.presetAccountId || this.store.activeAccounts()[0]?.id || '';
    const defaultCategory = this.presetCategoryId ?? this.store.expenseCategories()[0]?.id ?? null;
    this.ledgerAccountId.set(defaultAccount);
    this.ledgerCategoryId.set(defaultCategory);

    if (this.existing) {
      const exp = this.existing;
      this.title.set(exp.title);
      this.totalText.set(toMajorText(exp.totalMinor));
      this.dateText.set(exp.occurredAt.slice(0, 10));
      this.groupId.set(exp.groupId);
      this.note.set(exp.note);
      this.splitMode.set(exp.splitMode);

      const memberIds = Array.from(
        new Set([...exp.payers.map((p) => p.memberId), ...exp.shares.map((s) => s.memberId)])
      );
      this.selectedMemberIds.set(memberIds.length > 0 ? memberIds : [selfId]);

      if (exp.payers.length > 1) {
        this.multiPayer.set(true);
        const payerMap: Record<string, string> = {};
        for (const p of exp.payers) payerMap[p.memberId] = toMajorText(p.paidMinor);
        this.payerAmounts.set(payerMap);
      } else {
        this.singlePayerId.set(exp.payers[0]?.memberId ?? selfId);
      }

      const exactMap: Record<string, string> = {};
      const pctMap: Record<string, string> = {};
      const weightMap: Record<string, string> = {};
      for (const s of exp.shares) {
        exactMap[s.memberId] = toMajorText(s.owedMinor);
        pctMap[s.memberId] = String(s.weightOrPercent ?? 0);
        weightMap[s.memberId] = String(s.weightOrPercent ?? 1);
      }
      this.exactTexts.set(exactMap);
      this.percentTexts.set(pctMap);
      this.shareWeightTexts.set(weightMap);

      if (exp.itemAssignments && exp.itemAssignments.length > 0) {
        this.editableItems.set(
          exp.itemAssignments.map((item) => ({
            itemId: item.itemId,
            title: item.title,
            amountText: toMajorText(item.amountMinor),
            sharedByMemberIds: [...item.sharedByMemberIds]
          }))
        );
      }
      return;
    }

    // Fresh modal initialization
    const group = this.presetGroupId
      ? this.store.activeSplitGroups().find((g) => g.id === this.presetGroupId)
      : undefined;
    this.groupId.set(group?.id ?? null);

    const initialParticipants = group
      ? group.memberIds
      : [selfId, ...this.store.otherSplitMembers().slice(0, 1).map((m) => m.id)];
    this.selectedMemberIds.set(Array.from(new Set(initialParticipants)));
    this.singlePayerId.set(selfId);

    if (this.presetTitle) this.title.set(this.presetTitle);
    if (this.presetAmountMinor && this.presetAmountMinor > 0) {
      this.totalText.set(toMajorText(this.presetAmountMinor));
    }

    if (this.presetItems && this.presetItems.length > 0) {
      this.splitMode.set('itemized');
      this.editableItems.set(
        this.presetItems.map((item) => ({
          itemId: item.id || createUuid(),
          title: item.title,
          amountText: toMajorText(item.amountMinor),
          sharedByMemberIds: [...initialParticipants]
        }))
      );
    } else {
      this.editableItems.set([
        { itemId: createUuid(), title: '', amountText: '', sharedByMemberIds: [...initialParticipants] }
      ]);
    }

    this.initWeightsForParticipants(this.selectedMemberIds());
  }

  onGroupChange(nextGroupId: string): void {
    const clean = nextGroupId || null;
    this.groupId.set(clean);
    if (!clean) return;
    const grp = this.store.activeSplitGroups().find((g) => g.id === clean);
    if (grp && grp.memberIds.length > 0) {
      this.selectedMemberIds.set([...grp.memberIds]);
      if (!grp.memberIds.includes(this.singlePayerId())) {
        this.singlePayerId.set(this.store.selfSplitMemberId());
      }
      this.initWeightsForParticipants(grp.memberIds);
    }
  }

  isParticipant(memberId: string): boolean {
    return this.selectedMemberIds().includes(memberId);
  }

  toggleParticipant(memberId: string): void {
    const current = this.selectedMemberIds();
    if (current.includes(memberId)) {
      if (current.length <= 1) return;
      const next = current.filter((id) => id !== memberId);
      this.selectedMemberIds.set(next);
      if (this.singlePayerId() === memberId) {
        this.singlePayerId.set(next[0]!);
      }
    } else {
      const next = [...current, memberId];
      this.selectedMemberIds.set(next);
      this.initWeightsForParticipants(next);
    }
  }

  async quickAddFriend(): Promise<void> {
    const name = this.quickFriendName().trim();
    if (!name) return;
    const friend = await this.store.saveSplitMember({ name });
    this.quickFriendName.set('');
    const next = [...this.selectedMemberIds(), friend.id];
    this.selectedMemberIds.set(next);
    this.initWeightsForParticipants(next);
  }

  onMultiPayerToggle(checked: boolean): void {
    this.multiPayer.set(checked);
    if (checked && Object.keys(this.payerAmounts()).length === 0) {
      const dec = this.store.settings().decimalPlaces;
      const payerId = this.singlePayerId() || this.store.selfSplitMemberId();
      this.payerAmounts.set({ [payerId]: (this.totalMinor() / this.factor).toFixed(dec) });
    }
  }

  setPayerAmount(memberId: string, val: unknown): void {
    this.payerAmounts.update((prev) => ({
      ...prev,
      [memberId]: val === null || val === undefined ? '' : String(val)
    }));
  }

  onModeChange(val: unknown): void {
    const mode = val as SplitMode;
    if (!mode) return;
    this.splitMode.set(mode);
    this.initWeightsForParticipants(this.selectedMemberIds());
  }

  setExactText(memberId: string, val: unknown): void {
    this.exactTexts.update((prev) => ({
      ...prev,
      [memberId]: val === null || val === undefined ? '' : String(val)
    }));
  }

  fillRemainingExact(): void {
    const ids = this.selectedMemberIds();
    if (ids.length === 0) return;
    const targetId = ids.find((id) => !this.exactTexts()[id]) ?? ids[ids.length - 1]!;
    const currentTarget = Number(this.exactTexts()[targetId] ?? '0') || 0;
    const diffMajor = (this.totalMinor() - this.exactSumMinor()) / this.factor;
    const nextVal = Math.max(0, currentTarget + diffMajor);
    this.setExactText(targetId, nextVal.toFixed(this.store.settings().decimalPlaces));
  }

  setPercentText(memberId: string, val: unknown): void {
    this.percentTexts.update((prev) => ({
      ...prev,
      [memberId]: val === null || val === undefined ? '' : String(val)
    }));
  }

  equalizePercents(): void {
    const ids = this.selectedMemberIds();
    if (ids.length === 0) return;
    const base = Math.floor((10000 / ids.length)) / 100;
    const next: Record<string, string> = {};
    let running = 0;
    ids.forEach((id, idx) => {
      if (idx === ids.length - 1) {
        next[id] = (Math.round((100 - running) * 100) / 100).toString();
      } else {
        next[id] = base.toString();
        running += base;
      }
    });
    this.percentTexts.set(next);
  }

  setShareWeightText(memberId: string, val: unknown): void {
    this.shareWeightTexts.update((prev) => ({
      ...prev,
      [memberId]: val === null || val === undefined ? '0' : String(val)
    }));
  }

  stepWeight(memberId: string, delta: number): void {
    const cur = Number(this.shareWeightTexts()[memberId] ?? '1');
    const next = Math.max(0, (Number.isFinite(cur) ? cur : 1) + delta);
    this.setShareWeightText(memberId, String(next));
  }

  addItem(): void {
    this.editableItems.update((items) => [
      ...items,
      {
        itemId: createUuid(),
        title: '',
        amountText: '',
        sharedByMemberIds: [...this.selectedMemberIds()]
      }
    ]);
  }

  addRemainderItem(): void {
    const diff = this.itemRemainderMinor();
    if (diff === 0) return;
    const dec = this.store.settings().decimalPlaces;
    this.editableItems.update((items) => [
      ...items,
      {
        itemId: createUuid(),
        title: diff > 0 ? 'Tax / Fee / Misc' : 'Discount',
        amountText: (diff / this.factor).toFixed(dec),
        sharedByMemberIds: [...this.selectedMemberIds()]
      }
    ]);
  }

  updateItem(itemId: string, patch: Partial<EditableSplitItem>): void {
    this.editableItems.update((items) =>
      items.map((item) => (item.itemId === itemId ? { ...item, ...patch } : item))
    );
  }

  removeItem(itemId: string): void {
    this.editableItems.update((items) => items.filter((item) => item.itemId !== itemId));
  }

  toggleItemMember(itemId: string, memberId: string): void {
    this.editableItems.update((items) =>
      items.map((item) => {
        if (item.itemId !== itemId) return item;
        const has = item.sharedByMemberIds.includes(memberId);
        const nextIds = has
          ? item.sharedByMemberIds.filter((id) => id !== memberId)
          : [...item.sharedByMemberIds, memberId];
        return { ...item, sharedByMemberIds: nextIds };
      })
    );
  }

  memberName(id: string): string {
    return this.store.activeSplitMembers().find((m) => m.id === id)?.name ?? 'Member';
  }

  shareFor(memberId: string): number {
    return this.computedShares().find((s) => s.memberId === memberId)?.owedMinor ?? 0;
  }

  private initWeightsForParticipants(ids: string[]): void {
    const currentWeights = { ...this.shareWeightTexts() };
    const currentPercents = { ...this.percentTexts() };
    const currentExact = { ...this.exactTexts() };
    const missingPercent = ids.some((id) => currentPercents[id] === undefined);

    for (const id of ids) {
      if (currentWeights[id] === undefined) currentWeights[id] = '1';
      if (currentExact[id] === undefined) currentExact[id] = '';
    }
    this.shareWeightTexts.set(currentWeights);
    this.exactTexts.set(currentExact);

    if (missingPercent || Object.keys(currentPercents).length === 0) {
      this.equalizePercents();
    }
  }

  async save(): Promise<void> {
    if (!this.canSave() || this.saving()) return;
    this.saving.set(true);
    try {
      const isoDate = new Date(`${this.dateText()}T12:00:00`).toISOString();
      let txId = this.linkedTransactionId ?? this.existing?.linkedTransactionId ?? null;

      if (!this.existing && !txId && this.recordInLedger() && this.selfPaidMinor() > 0 && this.ledgerAccountId()) {
        const ledgerTx = await this.store.saveTransaction({
          type: 'expense',
          amountMinor: this.selfPaidMinor(),
          accountId: this.ledgerAccountId(),
          toAccountId: null,
          categoryId: this.ledgerCategoryId(),
          note: `Split: ${this.title().trim()}`,
          occurredAt: isoDate
        });
        txId = ledgerTx.id;
      }

      const saved = await this.store.saveSplitExpense({
        id: this.existing?.id,
        groupId: this.groupId(),
        title: this.title().trim(),
        totalMinor: this.totalMinor(),
        splitMode: this.splitMode(),
        payers: this.computedPayers(),
        shares: this.computedShares(),
        itemAssignments: this.splitMode() === 'itemized' ? this.computedItemAssignments() : undefined,
        occurredAt: isoDate,
        note: this.note(),
        linkedTransactionId: txId
      });

      const toast = await this.toastCtrl.create({
        message: this.existing ? 'Split expense updated' : 'Split expense added',
        duration: 1600,
        position: 'bottom'
      });
      await toast.present();
      await this.modalCtrl.dismiss(saved, 'saved');
    } finally {
      this.saving.set(false);
    }
  }

  async dismiss(): Promise<void> {
    await this.modalCtrl.dismiss(null, 'cancel');
  }
}
