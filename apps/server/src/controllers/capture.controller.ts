import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { UnauthorizedError } from '../errors/http-error.js';
import { AuthenticatedRequest, AuthMiddleware } from '../middleware/auth.middleware.js';
import { CaptureService } from '../services/capture.service.js';

const ingestSchema = z.object({
  text: z.string().max(1000).optional(),
  source: z.enum(['notification', 'recurring', 'webhook', 'csv']).optional(),
  type: z.enum(['income', 'expense', 'transfer']).optional(),
  amount: z.number().positive().optional(),
  merchant: z.string().max(120).optional(),
  accountName: z.string().max(80).optional(),
  categoryName: z.string().max(80).optional(),
  note: z.string().max(300).optional(),
  occurredAt: z.string().optional()
});

export class CaptureController {
  public readonly router = Router();

  constructor(
    private readonly captureService: CaptureService,
    private readonly authMiddleware: AuthMiddleware
  ) {
    this.router.post('/key', this.authMiddleware.requireAuth, this.createKey);
    this.router.post('/ingest', this.ingest);
  }

  private readonly createKey = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.userId) {
        throw new UnauthorizedError();
      }
      const captureKey = await this.captureService.createOrRotateKey(req.userId);
      res.status(201).json({ captureKey });
    } catch (err) {
      next(err);
    }
  };

  private readonly ingest = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const keyHeader = req.headers['x-finzo-key'];
      const key = typeof keyHeader === 'string' ? keyHeader.trim() : '';
      if (!key) {
        throw new UnauthorizedError('Missing x-finzo-key header.');
      }
      const payload = ingestSchema.parse(req.body);
      const result = await this.captureService.ingest(key, payload);
      res.status(result.captured ? 201 : 200).json(result);
    } catch (err) {
      next(err);
    }
  };
}
