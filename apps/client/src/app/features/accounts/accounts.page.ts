import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonModal,
  IonTitle,
  IonToolbar,
  ModalController
} from '@ionic/angular/standalone';
import { minorToMajor, parseMajorToMinor } from '@fynvo/shared';
import { AccountWithBalance, FinanceStore } from '../../core/finance.store';
import { ACCOUNT_ICON_CHOICES } from '../../core/icons';
import { TransactionModalComponent } from '../transaction-modal/transaction-modal.component';

const ACCOUNT_COLORS = ['#2e7d32', '#1976d2', '#6a1b9a', '#ef6c00', '#00897b', '#c62828', '#455a64'];

@Component({
  selector: 'app-accounts-page',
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
    IonCheckbox
  ],
  template: `
    <ion-header>
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-menu-button class="mm-mobile-only"></ion-menu-button>
        </ion-buttons>
        <ion-title>Accounts</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="openTransfer()">
            <ion-icon slot="start" name="swap-horizontal-outline"></ion-icon>
            Transfer
          </ion-button>
          <ion-button (click)="openForm()">
            <ion-icon slot="start" name="add"></ion-icon>
            Add
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="page-wrap">
        <div class="networth-banner mm-card">
          <div>
            <span class="mm-muted">Total Net Balance</span>
            <h2>{{ store.formatMoney(store.totalNetWorthMinor()) }}</h2>
          </div>
          <ion-button fill="outline" (click)="openTransfer()">
            <ion-icon slot="start" name="swap-horizontal-outline"></ion-icon>
            New Transfer
          </ion-button>
        </div>

        <div class="accounts-grid">
          @for (acc of store.accountsWithBalances(); track acc.id) {
            <div class="account-card mm-card mm-card-interactive">
              <div class="acc-top">
                <div class="acc-icon" [style.background]="acc.color">
                  <ion-icon [name]="acc.icon"></ion-icon>
                </div>
                <div class="acc-info">
                  <h3>{{ acc.name }}</h3>
                  <span class="mm-muted">{{ acc.transactionCount }} records</span>
                </div>
                <div class="acc-actions">
                  <ion-button fill="clear" size="small" (click)="openForm(acc)" aria-label="Edit account">
                    <ion-icon slot="icon-only" name="create-outline"></ion-icon>
                  </ion-button>
                  @if (store.activeAccounts().length > 1) {
                    <ion-button fill="clear" size="small" color="danger" (click)="removeAccount(acc)" aria-label="Delete account">
                      <ion-icon slot="icon-only" name="trash-outline"></ion-icon>
                    </ion-button>
                  }
                </div>
              </div>

              <div class="acc-balance-row">
                <span class="mm-muted">Current Balance</span>
                <span
                  class="acc-balance"
                  [class.mm-amount-income]="acc.balanceMinor >= 0"
                  [class.mm-amount-expense]="acc.balanceMinor < 0"
                >
                  {{ store.formatMoney(acc.balanceMinor) }}
                </span>
              </div>

              <div class="acc-footer">
                <span class="mm-muted">Initial: {{ store.formatMoney(acc.initialBalanceMinor) }}</span>
                <ion-button fill="clear" size="small" (click)="filterRecordsByAccount(acc)">
                  View Records
                </ion-button>
              </div>
            </div>
          }
        </div>
      </div>

      <ion-modal [isOpen]="formOpen()" (didDismiss)="formOpen.set(false)">
        <ng-template>
          <ion-header>
            <ion-toolbar>
              <ion-buttons slot="start">
                <ion-button (click)="formOpen.set(false)">Cancel</ion-button>
              </ion-buttons>
              <ion-title>{{ editingId() ? 'Edit Account' : 'New Account' }}</ion-title>
              <ion-buttons slot="end">
                <ion-button strong="true" (click)="saveForm()" [disabled]="!nameInput().trim()">Save</ion-button>
              </ion-buttons>
            </ion-toolbar>
          </ion-header>
          <ion-content class="ion-padding">
            <div class="form-stack">
              <label>Account Name
                <input type="text" class="mm-input" [ngModel]="nameInput()" (ngModelChange)="nameInput.set($event)" placeholder="e.g. HDFC Bank, UPI Wallet" />
              </label>
              <label>Initial Balance ({{ store.settings().currencySymbol }})
                <input type="number" step="0.01" class="mm-input" [ngModel]="initialBalanceInput()" (ngModelChange)="initialBalanceInput.set($event)" />
              </label>
              <div class="check-row">
                <ion-checkbox [checked]="includeInTotalInput()" (ionChange)="includeInTotalInput.set($event.detail.checked)">
                  Include in Total Net Balance
                </ion-checkbox>
              </div>

              <div>
                <span class="field-label">Icon</span>
                <div class="icon-picker">
                  @for (ic of iconChoices; track ic) {
                    <button type="button" class="icon-choice" [class.selected]="iconInput() === ic" (click)="iconInput.set(ic)">
                      <ion-icon [name]="ic"></ion-icon>
                    </button>
                  }
                </div>
              </div>

              <div>
                <span class="field-label">Color</span>
                <div class="picker-row">
                  @for (col of colorChoices; track col) {
                    <button
                      type="button"
                      class="color-choice"
                      [style.background]="col"
                      [class.selected]="colorInput() === col"
                      (click)="colorInput.set(col)"
                    ></button>
                  }
                </div>
              </div>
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
      gap: 14px;
    }
    .networth-banner {
      padding: 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      background: var(--mm-surface-elevated);
    }
    .networth-banner h2 {
      margin: 4px 0 0;
      font-size: 26px;
      font-weight: 800;
    }
    .accounts-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
      gap: 12px;
    }
    .account-card {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .acc-top {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .acc-icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
    }
    .acc-info {
      flex: 1;
    }
    .acc-info h3 {
      margin: 0;
      font-size: 16px;
    }
    .acc-info span {
      font-size: 12px;
    }
    .acc-balance-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 8px 0;
      border-top: 1px solid var(--mm-border);
      border-bottom: 1px solid var(--mm-border);
    }
    .acc-balance {
      font-size: 20px;
      font-weight: 700;
    }
    .acc-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
    }
    .form-stack {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .form-stack label, .field-label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
      font-weight: 600;
      color: var(--mm-text-muted);
    }
    .mm-input {
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text);
      font-size: 15px;
    }
    .icon-picker {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 6px;
      max-height: 200px;
      overflow-y: auto;
      padding: 8px;
      border-radius: 12px;
      border: 1px solid var(--mm-border);
      background: var(--mm-bg);
    }
    .picker-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 6px;
    }
    .icon-choice {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid var(--mm-border);
      background: var(--mm-surface);
      color: var(--mm-text);
      font-size: 20px;
      cursor: pointer;
    }
    .icon-choice.selected {
      border-color: var(--ion-color-primary);
      background: color-mix(in srgb, var(--ion-color-primary) 16%, transparent);
      color: var(--ion-color-primary);
    }
    .color-choice {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 3px solid transparent;
      cursor: pointer;
    }
    .color-choice.selected {
      border-color: var(--mm-text);
    }
  `]
})
export class AccountsPage {
  private readonly modalCtrl = inject(ModalController);
  private readonly router = inject(Router);
  readonly store = inject(FinanceStore);

  readonly iconChoices = ACCOUNT_ICON_CHOICES;
  readonly colorChoices = ACCOUNT_COLORS;

  readonly formOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly nameInput = signal('');
  readonly initialBalanceInput = signal<number>(0);
  readonly includeInTotalInput = signal(true);
  readonly iconInput = signal(ACCOUNT_ICON_CHOICES[0]);
  readonly colorInput = signal(ACCOUNT_COLORS[0]);

  openForm(acc?: AccountWithBalance): void {
    if (acc) {
      this.editingId.set(acc.id);
      this.nameInput.set(acc.name);
      this.initialBalanceInput.set(minorToMajor(acc.initialBalanceMinor, this.store.settings().decimalPlaces));
      this.includeInTotalInput.set(acc.includeInTotal);
      this.iconInput.set(acc.icon);
      this.colorInput.set(acc.color);
    } else {
      this.editingId.set(null);
      this.nameInput.set('');
      this.initialBalanceInput.set(0);
      this.includeInTotalInput.set(true);
      this.iconInput.set(ACCOUNT_ICON_CHOICES[0]);
      this.colorInput.set(ACCOUNT_COLORS[0]);
    }
    this.formOpen.set(true);
  }

  async saveForm(): Promise<void> {
    if (!this.nameInput().trim()) return;
    await this.store.saveAccount({
      id: this.editingId() ?? undefined,
      name: this.nameInput(),
      icon: this.iconInput(),
      color: this.colorInput(),
      initialBalanceMinor: parseMajorToMinor(this.initialBalanceInput(), this.store.settings().decimalPlaces),
      includeInTotal: this.includeInTotalInput()
    });
    this.formOpen.set(false);
  }

  async removeAccount(acc: AccountWithBalance): Promise<void> {
    await this.store.deleteAccount(acc.id);
  }

  async openTransfer(): Promise<void> {
    const modal = await this.modalCtrl.create({
      component: TransactionModalComponent,
      componentProps: { presetType: 'transfer' }
    });
    await modal.present();
  }

  filterRecordsByAccount(acc: AccountWithBalance): void {
    this.store.filterAccountId.set(acc.id);
    void this.router.navigateByUrl('/tabs/records');
  }
}
