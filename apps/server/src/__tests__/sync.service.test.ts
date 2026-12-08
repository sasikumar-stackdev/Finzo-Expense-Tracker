import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Account, Budget, Category, Transaction } from '@fynvo/shared';
import { SyncService } from '../services/sync.service.js';
import { CaptureService } from '../services/capture.service.js';
import {
  AccountRepository,
  BudgetRepository,
  CaptureKeyRepository,
  CategoryRepository,
  TransactionRepository
} from '../repositories/domain.repositories.js';

class StubSyncRepo<T> {
  public lastUserId: string | null = null;
  public lastItems: readonly T[] = [];
  constructor(private readonly toReturn: T[] = []) {}

  async upsertBatch(userId: string, _deviceId: string, items: readonly T[]): Promise<number> {
    this.lastUserId = userId;
    this.lastItems = items;
    return items.length;
  }

  async findModifiedSince(userId: string, _sinceIso: string | null): Promise<T[]> {
    this.lastUserId = userId;
    return this.toReturn;
  }

  async findActiveByUser(_userId: string): Promise<T[]> {
    return this.toReturn;
  }

  async findRecentByUser(_userId: string): Promise<T[]> {
    return this.toReturn;
  }
}

describe('SyncService OOP orchestration', () => {
  it('pushes and pulls strongly typed changes per user', async () => {
    const sampleAccount: Account = {
      id: 'acc-1',
      name: 'Cash',
      icon: 'cash-outline',
      color: '#2e7d32',
      initialBalanceMinor: 50000,
      includeInTotal: true,
      sortOrder: 1,
      updatedAt: '2026-12-01T10:00:00.000Z',
      deletedAt: null
    };

    const accRepo = new StubSyncRepo<Account>([sampleAccount]);
    const catRepo = new StubSyncRepo<Category>([]);
    const txRepo = new StubSyncRepo<Transaction>([]);
    const budgetRepo = new StubSyncRepo<Budget>([]);

    const service = new SyncService(
      accRepo as unknown as AccountRepository,
      catRepo as unknown as CategoryRepository,
      txRepo as unknown as TransactionRepository,
      budgetRepo as unknown as BudgetRepository
    );

    const pushRes = await service.pushChanges('user-123', {
      deviceId: 'win-desktop-1',
      changes: {
        accounts: [sampleAccount],
        categories: [],
        transactions: [],
        budgets: []
      }
    });

    assert.equal(pushRes.appliedCounts.accounts, 1);
    assert.equal(accRepo.lastUserId, 'user-123');

    const pullRes = await service.pullChanges('user-123', null);
    assert.equal(pullRes.changes.accounts.length, 1);
    assert.equal(pullRes.changes.accounts[0]?.name, 'Cash');
  });
});

describe('CaptureService webhook ingestion', () => {
  it('generates hashed webhook key and ingests parsed alerts', async () => {
    const savedKeys = new Map<string, { userId: string; keyHash: string }>();
    const stubKeyRepo = {
      async upsertUserKey(userId: string, _id: string, keyHash: string) {
        savedKeys.set(keyHash, { userId, keyHash });
      },
      async findByKeyHash(keyHash: string) {
        return savedKeys.get(keyHash) ?? null;
      }
    };

    const accRepo = new StubSyncRepo<Account>([
      {
        id: 'acc-salary',
        name: 'Salary_Acc',
        icon: 'briefcase-outline',
        color: '#1b6b46',
        initialBalanceMinor: 0,
        includeInTotal: true,
        sortOrder: 1,
        updatedAt: '2026-12-01T10:00:00.000Z',
        deletedAt: null
      }
    ]);
    const catRepo = new StubSyncRepo<Category>([
      {
        id: 'cat-food',
        name: 'Food',
        type: 'expense',
        icon: 'restaurant-outline',
        color: '#e53935',
        sortOrder: 1,
        updatedAt: '2026-12-01T10:00:00.000Z',
        deletedAt: null
      }
    ]);
    const txRepo = new StubSyncRepo<Transaction>([]);

    const captureService = new CaptureService(
      stubKeyRepo as unknown as CaptureKeyRepository,
      accRepo as unknown as AccountRepository,
      catRepo as unknown as CategoryRepository,
      txRepo as unknown as TransactionRepository
    );

    const key = await captureService.createOrRotateKey('user-1');
    assert.ok(key.startsWith('fv_'));

    const res = await captureService.ingest(key, {
      text: 'Paid ₹320.00 to Swiggy via GPay',
      source: 'webhook'
    });

    assert.equal(res.captured, true);
    assert.equal(res.transaction?.amountMinor, 32000);
    assert.equal(res.transaction?.categoryId, 'cat-food');
    assert.equal(txRepo.lastItems.length, 1);
  });
});
