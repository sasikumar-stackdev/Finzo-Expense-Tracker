import { NextFunction, Response, Router } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../errors/http-error.js';
import { AuthenticatedRequest, AuthMiddleware } from '../middleware/auth.middleware.js';
import { SyncService } from '../services/sync.service.js';

const syncableBaseSchema = z.object({
  id: z.string().min(1),
  updatedAt: z.string().min(1),
  deletedAt: z.string().nullable()
});

const accountSchema = syncableBaseSchema.extend({
  name: z.string().min(1),
  icon: z.string().min(1),
  color: z.string().min(1),
  initialBalanceMinor: z.number().int(),
  includeInTotal: z.boolean(),
  sortOrder: z.number().int()
});

const categorySchema = syncableBaseSchema.extend({
  name: z.string().min(1),
  type: z.enum(['income', 'expense']),
  icon: z.string().min(1),
  color: z.string().min(1),
  sortOrder: z.number().int()
});

const transactionSchema = syncableBaseSchema.extend({
  type: z.enum(['income', 'expense', 'transfer']),
  amountMinor: z.number().int().nonnegative(),
  accountId: z.string().min(1),
  toAccountId: z.string().nullable(),
  categoryId: z.string().nullable(),
  note: z.string(),
  occurredAt: z.string().min(1)
});

const budgetSchema = syncableBaseSchema.extend({
  categoryId: z.string().min(1),
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
  limitMinor: z.number().int().nonnegative()
});

const pushPayloadSchema = z.object({
  deviceId: z.string().min(1),
  changes: z.object({
    accounts: z.array(accountSchema),
    categories: z.array(categorySchema),
    transactions: z.array(transactionSchema),
    budgets: z.array(budgetSchema)
  })
});

export class SyncController {
  public readonly router = Router();

  constructor(
    private readonly syncService: SyncService,
    private readonly authMiddleware: AuthMiddleware
  ) {
    this.router.use(this.authMiddleware.requireAuth);
    this.router.post('/push', this.push);
    this.router.get('/pull', this.pull);
  }

  private readonly push = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.userId) {
        throw new UnauthorizedError();
      }
      const payload = pushPayloadSchema.parse(req.body);
      const response = await this.syncService.pushChanges(req.userId, payload);
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };

  private readonly pull = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.userId) {
        throw new UnauthorizedError();
      }
      const sinceParam = typeof req.query['since'] === 'string' && req.query['since'].trim()
        ? req.query['since'].trim()
        : null;
      const response = await this.syncService.pullChanges(req.userId, sinceParam);
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  };
}
