import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { AuthService } from '../services/auth.service.js';

const registerSchema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(128)
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export class AuthController {
  public readonly router = Router();

  constructor(private readonly authService: AuthService) {
    this.router.post('/register', this.register);
    this.router.post('/login', this.login);
  }

  private readonly register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = registerSchema.parse(req.body);
      const result = await this.authService.register(body.name, body.email, body.password);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  };

  private readonly login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = loginSchema.parse(req.body);
      const result = await this.authService.login(body.email, body.password);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}
