import { Account, Budget, Category, Transaction } from '@finzo/shared';
import { Collection, OptionalUnlessRequiredId, WithId } from 'mongodb';
import { COLLECTION_NAMES, MongoDatabase } from '../database/mongo-database.js';
import {
  AccountDocument,
  BudgetDocument,
  CaptureKeyDocument,
  CategoryDocument,
  TransactionDocument,
  UserDocument
} from '../models/documents.js';
import { BaseSyncRepository } from './base.repository.js';

export class UserRepository {
  constructor(private readonly database: MongoDatabase) { }

  private get collection(): Collection<UserDocument> {
    return this.database.getCollection<UserDocument>(COLLECTION_NAMES.users);
  }

  public async findByEmail(email: string): Promise<WithId<UserDocument> | null> {
    return this.collection.findOne({ email: email.toLowerCase().trim() });
  }

  public async findById(id: string): Promise<WithId<UserDocument> | null> {
    return this.collection.findOne({ id });
  }

  public async create(user: Omit<UserDocument, '_id'>): Promise<UserDocument> {
    const doc: OptionalUnlessRequiredId<UserDocument> = {
      ...user,
      email: user.email.toLowerCase().trim()
    };
    await this.collection.insertOne(doc);
    return doc;
  }
}

export class AccountRepository extends BaseSyncRepository<Account, AccountDocument> {
  constructor(database: MongoDatabase) {
    super(database, COLLECTION_NAMES.accounts);
  }

  protected override toDomain(doc: WithId<AccountDocument>): Account {
    return {
      id: doc.id,
      name: doc.name,
      icon: doc.icon,
      color: doc.color,
      initialBalanceMinor: doc.initialBalanceMinor,
      includeInTotal: doc.includeInTotal,
      sortOrder: doc.sortOrder,
      updatedAt: doc.updatedAt,
      deletedAt: doc.deletedAt
    };
  }

  public async findActiveByUser(userId: string): Promise<Account[]> {
    const docs = await this.collection.find({ userId, deletedAt: null }).toArray();
    return docs.map((d) => this.toDomain(d));
  }
}

export class CategoryRepository extends BaseSyncRepository<Category, CategoryDocument> {
  constructor(database: MongoDatabase) {
    super(database, COLLECTION_NAMES.categories);
  }

  protected override toDomain(doc: WithId<CategoryDocument>): Category {
    return {
      id: doc.id,
      name: doc.name,
      type: doc.type,
      icon: doc.icon,
      color: doc.color,
      sortOrder: doc.sortOrder,
      updatedAt: doc.updatedAt,
      deletedAt: doc.deletedAt
    };
  }

  public async findActiveByUser(userId: string): Promise<Category[]> {
    const docs = await this.collection.find({ userId, deletedAt: null }).toArray();
    return docs.map((d) => this.toDomain(d));
  }
}

export class TransactionRepository extends BaseSyncRepository<Transaction, TransactionDocument> {
  constructor(database: MongoDatabase) {
    super(database, COLLECTION_NAMES.transactions);
  }

  protected override toDomain(doc: WithId<TransactionDocument>): Transaction {
    return {
      id: doc.id,
      type: doc.type,
      amountMinor: doc.amountMinor,
      accountId: doc.accountId,
      toAccountId: doc.toAccountId,
      categoryId: doc.categoryId,
      note: doc.note,
      occurredAt: doc.occurredAt,
      updatedAt: doc.updatedAt,
      deletedAt: doc.deletedAt
    };
  }

  public async findRecentByUser(userId: string, limit = 100): Promise<Transaction[]> {
    const docs = await this.collection
      .find({ userId, deletedAt: null })
      .sort({ occurredAt: -1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => this.toDomain(d));
  }
}

export class BudgetRepository extends BaseSyncRepository<Budget, BudgetDocument> {
  constructor(database: MongoDatabase) {
    super(database, COLLECTION_NAMES.budgets);
  }

  protected override toDomain(doc: WithId<BudgetDocument>): Budget {
    return {
      id: doc.id,
      categoryId: doc.categoryId,
      monthKey: doc.monthKey,
      limitMinor: doc.limitMinor,
      updatedAt: doc.updatedAt,
      deletedAt: doc.deletedAt
    };
  }
}

export class CaptureKeyRepository {
  constructor(private readonly database: MongoDatabase) {}

  private get collection(): Collection<CaptureKeyDocument> {
    return this.database.getCollection<CaptureKeyDocument>(COLLECTION_NAMES.captureKeys);
  }

  public async upsertUserKey(userId: string, id: string, keyHash: string): Promise<void> {
    const nowIso = new Date().toISOString();
    await this.collection.updateOne(
      { userId },
      {
        $set: { keyHash, updatedAt: nowIso },
        $setOnInsert: { id, userId, createdAt: nowIso }
      },
      { upsert: true }
    );
  }

  public async findByKeyHash(keyHash: string): Promise<WithId<CaptureKeyDocument> | null> {
    return this.collection.findOne({ keyHash });
  }
}
