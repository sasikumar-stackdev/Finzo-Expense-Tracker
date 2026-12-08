import { SyncableEntity } from '@fynvo/shared';
import { AnyBulkWriteOperation, Collection, Filter, OptionalUnlessRequiredId, WithId } from 'mongodb';
import { MongoDatabase } from '../database/mongo-database.js';
import { UserScopedDocument } from '../models/documents.js';

export abstract class BaseSyncRepository<
  TDomain extends SyncableEntity,
  TDoc extends TDomain & UserScopedDocument
> {
  protected constructor(
    protected readonly database: MongoDatabase,
    protected readonly collectionName: string
  ) {}

  protected get collection(): Collection<TDoc> {
    return this.database.getCollection<TDoc>(this.collectionName);
  }

  protected abstract toDomain(doc: WithId<TDoc>): TDomain;

  public async findModifiedSince(userId: string, sinceIso: string | null): Promise<TDomain[]> {
    const filter: Filter<TDoc> = sinceIso
      ? ({ userId, updatedAt: { $gt: sinceIso } } as Filter<TDoc>)
      : ({ userId } as Filter<TDoc>);

    const docs = await this.collection.find(filter).toArray();
    return docs.map((doc) => this.toDomain(doc));
  }

  public async upsertBatch(userId: string, deviceId: string, items: readonly TDomain[]): Promise<number> {
    if (items.length === 0) {
      return 0;
    }

    const ids = items.map((item) => item.id);
    const existingDocs = await this.collection
      .find({ userId, id: { $in: ids } } as Filter<TDoc>)
      .toArray();
    const existingMap = new Map(existingDocs.map((doc) => [doc.id, doc]));

    const ops: AnyBulkWriteOperation<TDoc>[] = [];

    for (const item of items) {
      const current = existingMap.get(item.id);
      if (current && new Date(current.updatedAt).getTime() > new Date(item.updatedAt).getTime()) {
        continue;
      }

      const nextDoc = {
        ...item,
        userId,
        deviceId
      } as OptionalUnlessRequiredId<TDoc>;

      if (!current) {
        ops.push({
          updateOne: {
            filter: { userId, id: item.id } as Filter<TDoc>,
            update: { $set: nextDoc as Partial<TDoc> },
            upsert: true
          }
        });
      } else {
        ops.push({
          replaceOne: {
            filter: { userId, id: item.id } as Filter<TDoc>,
            replacement: nextDoc as TDoc,
            upsert: true
          }
        });
      }
    }

    if (ops.length === 0) {
      return 0;
    }

    const result = await this.collection.bulkWrite(ops, { ordered: false });
    return result.upsertedCount + result.modifiedCount + result.matchedCount;
  }
}
