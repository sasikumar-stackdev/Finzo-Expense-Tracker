import { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '@fynvo/shared';
import {
  AccountRepository,
  BudgetRepository,
  CategoryRepository,
  TransactionRepository
} from '../repositories/domain.repositories.js';

export class SyncService {
  constructor(
    private readonly accountRepo: AccountRepository,
    private readonly categoryRepo: CategoryRepository,
    private readonly transactionRepo: TransactionRepository,
    private readonly budgetRepo: BudgetRepository
  ) { }

  public async pushChanges(userId: string, payload: SyncPushRequest): Promise<SyncPushResponse> {
    const [accounts, categories, transactions, budgets] = await Promise.all([
      this.accountRepo.upsertBatch(userId, payload.deviceId, payload.changes.accounts),
      this.categoryRepo.upsertBatch(userId, payload.deviceId, payload.changes.categories),
      this.transactionRepo.upsertBatch(userId, payload.deviceId, payload.changes.transactions),
      this.budgetRepo.upsertBatch(userId, payload.deviceId, payload.changes.budgets)
    ]);

    return {
      serverTime: new Date().toISOString(),
      appliedCounts: {
        accounts,
        categories,
        transactions,
        budgets
      }
    };
  }

  public async pullChanges(userId: string, sinceIso: string | null): Promise<SyncPullResponse> {
    const serverTime = new Date().toISOString();
    const [accounts, categories, transactions, budgets] = await Promise.all([
      this.accountRepo.findModifiedSince(userId, sinceIso),
      this.categoryRepo.findModifiedSince(userId, sinceIso),
      this.transactionRepo.findModifiedSince(userId, sinceIso),
      this.budgetRepo.findModifiedSince(userId, sinceIso)
    ]);

    return {
      serverTime,
      changes: {
        accounts,
        categories,
        transactions,
        budgets
      }
    };
  }
}
