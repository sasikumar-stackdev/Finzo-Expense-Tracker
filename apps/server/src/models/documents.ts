import { Account, Budget, Category, SyncableEntity, Transaction } from '@finzo/shared';
import { ObjectId } from 'mongodb';

export interface UserDocument {
  _id?: ObjectId;
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserScopedDocument extends SyncableEntity {
  _id?: ObjectId;
  userId: string;
  deviceId?: string;
}

export type AccountDocument = Account & UserScopedDocument;
export type CategoryDocument = Category & UserScopedDocument;
export type TransactionDocument = Transaction & UserScopedDocument;
export type BudgetDocument = Budget & UserScopedDocument;

export interface CaptureKeyDocument {
  _id?: ObjectId;
  id: string;
  userId: string;
  keyHash: string;
  createdAt: string;
  updatedAt: string;
}
