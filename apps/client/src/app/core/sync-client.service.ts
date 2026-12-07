import { inject, Injectable, signal } from '@angular/core';
import { AuthResponse, AuthUserDto, SyncPullResponse, SyncPushRequest, SyncPushResponse } from '@finzo/shared';
import { FinanceStore } from './finance.store';

const AUTH_STORAGE_KEY = 'finzo_sync_session';
const DEVICE_ID_KEY = 'finzo_device_id';
const SERVER_URL_KEY = 'finzo_server_url';

interface StoredSession {
  accessToken: string;
  refreshToken: string;
  user: AuthUserDto;
}

@Injectable({ providedIn: 'root' })
export class SyncClientService {
  private readonly store = inject(FinanceStore);

  readonly serverUrl = signal<string>(localStorage.getItem(SERVER_URL_KEY) ?? 'http://localhost:4000');
  readonly session = signal<StoredSession | null>(this.readSession());
  readonly syncing = signal(false);
  readonly lastError = signal<string | null>(null);
  readonly captureKey = signal<string | null>(null);

  setServerUrl(url: string): void {
    const cleaned = url.trim().replace(/\/+$/, '');
    this.serverUrl.set(cleaned);
    localStorage.setItem(SERVER_URL_KEY, cleaned);
  }

  async register(name: string, email: string, password: string): Promise<void> {
    const res = await this.postJson<AuthResponse>('/api/auth/register', { name, email, password });
    this.saveSession(res);
  }

  async login(email: string, password: string): Promise<void> {
    const res = await this.postJson<AuthResponse>('/api/auth/login', { email, password });
    this.saveSession(res);
  }

  logout(): void {
    this.session.set(null);
    this.captureKey.set(null);
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  async createCaptureWebhookKey(): Promise<string> {
    const current = this.session();
    if (!current) {
      throw new Error('Sign in first to generate a webhook capture key.');
    }
    const res = await this.postJson<{ captureKey: string }>('/api/capture/key', {}, current.accessToken);
    this.captureKey.set(res.captureKey);
    return res.captureKey;
  }

  async syncNow(): Promise<void> {
    const current = this.session();
    if (!current) {
      throw new Error('Sign in first to sync with the cloud server.');
    }

    this.syncing.set(true);
    this.lastError.set(null);

    try {
      const since = this.store.settings().lastSyncAt;
      const pushBody: SyncPushRequest = {
        deviceId: this.getDeviceId(),
        changes: this.store.collectChangesSince(since)
      };

      await this.postJson<SyncPushResponse>('/api/sync/push', pushBody, current.accessToken);
      const pullQuery = since ? `?since=${encodeURIComponent(since)}` : '';
      const pulled = await this.getJson<SyncPullResponse>(`/api/sync/pull${pullQuery}`, current.accessToken);
      await this.store.applyServerChanges(pulled.changes, pulled.serverTime);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      this.lastError.set(msg);
      throw err;
    } finally {
      this.syncing.set(false);
    }
  }

  private getDeviceId(): string {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `dev-${Date.now()}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  }

  private saveSession(auth: AuthResponse): void {
    const session: StoredSession = {
      accessToken: auth.accessToken,
      refreshToken: auth.refreshToken,
      user: auth.user
    };
    this.session.set(session);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  }

  private readSession(): StoredSession | null {
    try {
      const raw = localStorage.getItem(AUTH_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredSession) : null;
    } catch {
      return null;
    }
  }

  private async postJson<T>(path: string, body: unknown, token?: string): Promise<T> {
    const response = await fetch(`${this.serverUrl()}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((data as { message?: string }).message ?? `Request failed (${response.status})`);
    }
    return data as T;
  }

  private async getJson<T>(path: string, token: string): Promise<T> {
    const response = await fetch(`${this.serverUrl()}${path}`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error((data as { message?: string }).message ?? `Request failed (${response.status})`);
    }
    return data as T;
  }
}
