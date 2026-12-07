import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular/standalone';
import { PinService } from '../core/pin.service';

@Component({
  selector: 'app-pin-lock',
  standalone: true,
  imports: [CommonModule, IonIcon],
  template: `
    <div class="pin-overlay">
      <div class="pin-card">
        <div class="pin-icon">
          <ion-icon name="lock-closed-outline"></ion-icon>
        </div>
        <h2>Enter Passcode</h2>
        <p class="mm-muted">Unlock Finzo</p>

        <div class="dots">
          @for (i of [0, 1, 2, 3]; track i) {
            <span class="dot" [class.filled]="pin().length > i"></span>
          }
        </div>

        @if (error()) {
          <p class="error-text">{{ error() }}</p>
        }

        <div class="keypad">
          @for (digit of ['1', '2', '3', '4', '5', '6', '7', '8', '9']; track digit) {
            <button type="button" class="key-btn" (click)="pressDigit(digit)">{{ digit }}</button>
          }
          <button type="button" class="key-btn secondary" (click)="clear()">Clear</button>
          <button type="button" class="key-btn" (click)="pressDigit('0')">0</button>
          <button type="button" class="key-btn secondary" (click)="backspace()">
            <ion-icon name="backspace-outline"></ion-icon>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .pin-overlay {
      position: fixed;
      inset: 0;
      z-index: 99999;
      background: var(--mm-bg);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .pin-card {
      width: 100%;
      max-width: 340px;
      background: var(--mm-surface);
      border: 1px solid var(--mm-border);
      border-radius: 20px;
      padding: 28px 20px;
      text-align: center;
      box-shadow: 0 18px 42px rgba(0, 0, 0, 0.14);
    }
    .pin-icon {
      width: 56px;
      height: 56px;
      margin: 0 auto 12px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--ion-color-primary) 14%, transparent);
      color: var(--ion-color-primary);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
    }
    h2 {
      margin: 0 0 4px;
      font-size: 20px;
      font-weight: 700;
    }
    .dots {
      display: flex;
      justify-content: center;
      gap: 14px;
      margin: 20px 0 12px;
    }
    .dot {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid var(--mm-border);
      transition: all 0.15s ease;
    }
    .dot.filled {
      background: var(--ion-color-primary);
      border-color: var(--ion-color-primary);
    }
    .error-text {
      color: var(--mm-expense);
      font-size: 13px;
      margin: 4px 0 8px;
    }
    .keypad {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 16px;
    }
    .key-btn {
      height: 54px;
      border-radius: 12px;
      border: 1px solid var(--mm-border);
      background: var(--mm-bg);
      color: var(--mm-text);
      font-size: 20px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .key-btn:active {
      transform: scale(0.97);
    }
    .key-btn.secondary {
      font-size: 14px;
      color: var(--mm-text-muted);
    }
  `]
})
export class PinLockComponent {
  private readonly pinService = inject(PinService);
  readonly pin = signal('');
  readonly error = signal<string | null>(null);

  async pressDigit(digit: string): Promise<void> {
    if (this.pin().length >= 4) return;
    this.error.set(null);
    const next = this.pin() + digit;
    this.pin.set(next);

    if (next.length === 4) {
      const ok = await this.pinService.verifyPin(next);
      if (!ok) {
        this.error.set('Incorrect passcode. Try again.');
        this.pin.set('');
      }
    }
  }

  backspace(): void {
    this.pin.update((p) => p.slice(0, -1));
  }

  clear(): void {
    this.pin.set('');
    this.error.set(null);
  }
}
