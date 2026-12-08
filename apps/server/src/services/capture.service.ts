import {
  CaptureIngestRequest,
  CaptureIngestResponse,
  computeDedupeHash,
  matchAccountForText,
  matchCategoryForText,
  parseMajorToMinor,
  parseTransactionText,
  Transaction
} from '@fynvo/shared';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { UnauthorizedError } from '../errors/http-error.js';
import {
  AccountRepository,
  CaptureKeyRepository,
  CategoryRepository,
  TransactionRepository
} from '../repositories/domain.repositories.js';

export class CaptureService {
  constructor(
    private readonly captureKeyRepo: CaptureKeyRepository,
    private readonly accountRepo: AccountRepository,
    private readonly categoryRepo: CategoryRepository,
    private readonly transactionRepo: TransactionRepository
  ) {}

  public async createOrRotateKey(userId: string): Promise<string> {
    const plainKey = `fv_${randomBytes(24).toString('hex')}`;
    const keyHash = this.hashKey(plainKey);
    await this.captureKeyRepo.upsertUserKey(userId, randomUUID(), keyHash);
    return plainKey;
  }

  public async ingest(plainKey: string, payload: CaptureIngestRequest): Promise<CaptureIngestResponse> {
    const keyDoc = await this.captureKeyRepo.findByKeyHash(this.hashKey(plainKey));
    if (!keyDoc) {
      throw new UnauthorizedError('Invalid Fynvo capture webhook key.');
    }

    const userId = keyDoc.userId;
    const occurredAt = payload.occurredAt ? new Date(payload.occurredAt).toISOString() : new Date().toISOString();
    const rawText = [payload.text, payload.merchant, payload.note].filter(Boolean).join(' ').trim();

    let txType = payload.type;
    let amountMinor = typeof payload.amount === 'number' && payload.amount > 0 ? parseMajorToMinor(payload.amount, 2) : 0;
    let merchant = payload.merchant?.trim() ?? '';
    let note = payload.note?.trim() ?? '';

    if (amountMinor <= 0 && payload.text) {
      const parsed = parseTransactionText(payload.text, { decimalPlaces: 2, occurredAtIso: occurredAt });
      if (!parsed) {
        return { captured: false, duplicate: false, reason: 'Ignored non-transaction or unparseable alert.' };
      }
      txType = txType ?? parsed.type;
      amountMinor = parsed.amountMinor;
      merchant = merchant || parsed.merchant;
      note = note || parsed.note;
    }

    if (amountMinor <= 0) {
      return { captured: false, duplicate: false, reason: 'No positive transaction amount provided.' };
    }

    const resolvedType = txType ?? 'expense';
    const resolvedNote = note || (merchant ? `${merchant} (Webhook)` : 'Captured via webhook');
    const dedupeHash = computeDedupeHash(resolvedType, amountMinor, resolvedNote, occurredAt);

    const [accounts, categories, recent] = await Promise.all([
      this.accountRepo.findActiveByUser(userId),
      this.categoryRepo.findActiveByUser(userId),
      this.transactionRepo.findRecentByUser(userId, 100)
    ]);

    const isDup = recent.some(
      (t) => computeDedupeHash(t.type, t.amountMinor, t.note, t.occurredAt) === dedupeHash
    );
    if (isDup) {
      return { captured: false, duplicate: true, reason: 'Duplicate transaction skipped.' };
    }

    const account = matchAccountForText(payload.accountName || rawText, accounts);
    if (!account) {
      return { captured: false, duplicate: false, reason: 'No active accounts found for user.' };
    }

    const category =
      resolvedType === 'transfer'
        ? null
        : matchCategoryForText(`${payload.categoryName ?? ''} ${merchant} ${rawText}`, resolvedType, categories);

    const nowIso = new Date().toISOString();
    const tx: Transaction = {
      id: randomUUID(),
      type: resolvedType,
      amountMinor,
      accountId: account.id,
      toAccountId: null,
      categoryId: category?.id ?? null,
      note: resolvedNote,
      occurredAt,
      updatedAt: nowIso,
      deletedAt: null
    };

    await this.transactionRepo.upsertBatch(userId, `webhook-${payload.source ?? 'api'}`, [tx]);
    return { captured: true, duplicate: false, transaction: tx };
  }

  private hashKey(plainKey: string): string {
    return createHash('sha256').update(plainKey.trim()).digest('hex');
  }
}
