import { Collection, Db, Document, MongoClient } from 'mongodb';

export const COLLECTION_NAMES = {
  users: 'users',
  accounts: 'accounts',
  categories: 'categories',
  transactions: 'transactions',
  budgets: 'budgets',
  captureKeys: 'capture_keys'
} as const;

export class MongoDatabase {
  private readonly client: MongoClient;
  private dbInstance: Db | null = null;

  constructor(
    private readonly uri: string,
    private readonly dbName: string
  ) {
    this.client = new MongoClient(this.uri, {
      maxPoolSize: 20,
      minPoolSize: 2
    });
  }

  public async connect(): Promise<Db> {
    if (this.dbInstance) {
      return this.dbInstance;
    }
    await this.client.connect();
    this.dbInstance = this.client.db(this.dbName);
    await this.ensureIndexes();
    return this.dbInstance;
  }

  public getDb(): Db {
    if (!this.dbInstance) {
      throw new Error('MongoDatabase is not connected. Call connect() first.');
    }
    return this.dbInstance;
  }

  public getCollection<T extends Document>(name: string): Collection<T> {
    return this.getDb().collection<T>(name);
  }

  public async disconnect(): Promise<void> {
    await this.client.close();
    this.dbInstance = null;
  }

  private async ensureIndexes(): Promise<void> {
    const db = this.getDb();

    await db.collection(COLLECTION_NAMES.users).createIndex({ email: 1 }, { unique: true });
    await db.collection(COLLECTION_NAMES.users).createIndex({ id: 1 }, { unique: true });

    const syncCollections = [
      COLLECTION_NAMES.accounts,
      COLLECTION_NAMES.categories,
      COLLECTION_NAMES.transactions,
      COLLECTION_NAMES.budgets
    ];

    for (const colName of syncCollections) {
      const col = db.collection(colName);
      await col.createIndex({ userId: 1, id: 1 }, { unique: true });
      await col.createIndex({ userId: 1, updatedAt: 1 });
    }

    await db
      .collection(COLLECTION_NAMES.transactions)
      .createIndex({ userId: 1, occurredAt: -1 });

    await db.collection(COLLECTION_NAMES.captureKeys).createIndex({ keyHash: 1 }, { unique: true });
    await db.collection(COLLECTION_NAMES.captureKeys).createIndex({ userId: 1 }, { unique: true });
  }
}
