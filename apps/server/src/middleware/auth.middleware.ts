import { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../errors/http-error.js';
import { AuthService } from '../services/auth.service.js';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userEmail?: string;
}

export class AuthMiddleware {
  constructor(private readonly authService: AuthService) {}

  public readonly requireAuth = (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Missing Bearer authorization token.'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    const payload = this.authService.verifyAccessToken(token);
    req.userId = payload.sub;
    req.userEmail = payload.email;
    next();
  };
}
