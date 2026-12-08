import { AuthResponse, AuthUserDto } from '@fynvo/shared';
import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { ServerConfigValues } from '../config/env.js';
import { ConflictError, UnauthorizedError } from '../errors/http-error.js';
import { UserRepository } from '../repositories/domain.repositories.js';

export interface TokenPayload {
  sub: string;
  email: string;
  type: 'access' | 'refresh';
}

export class AuthService {
  constructor(
    private readonly userRepository: UserRepository,
    private readonly config: ServerConfigValues
  ) { }

  public async register(name: string, email: string, password: string): Promise<AuthResponse> {
    const existing = await this.userRepository.findByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const nowIso = new Date().toISOString();
    const passwordHash = await bcrypt.hash(password, 12);
    const created = await this.userRepository.create({
      id: randomUUID(),
      name: name.trim(),
      email: email.toLowerCase().trim(),
      passwordHash,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    return this.buildAuthResponse({
      id: created.id,
      email: created.email,
      name: created.name
    });
  }

  public async login(email: string, password: string): Promise<AuthResponse> {
    const user = await this.userRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    return this.buildAuthResponse({
      id: user.id,
      email: user.email,
      name: user.name
    });
  }

  public verifyAccessToken(token: string): TokenPayload {
    try {
      const decoded = jwt.verify(token, this.config.jwtSecret) as TokenPayload;
      if (decoded.type !== 'access' || !decoded.sub) {
        throw new UnauthorizedError('Invalid token type.');
      }
      return decoded;
    } catch {
      throw new UnauthorizedError('Invalid or expired access token.');
    }
  }

  private buildAuthResponse(user: AuthUserDto): AuthResponse {
    const accessOptions: SignOptions = {
      expiresIn: this.config.jwtExpiresIn as SignOptions['expiresIn']
    };
    const accessToken = jwt.sign(
      { sub: user.id, email: user.email, type: 'access' } satisfies TokenPayload,
      this.config.jwtSecret,
      accessOptions
    );
    const refreshToken = jwt.sign(
      { sub: user.id, email: user.email, type: 'refresh' } satisfies TokenPayload,
      this.config.jwtSecret,
      { expiresIn: '30d' }
    );
    return { accessToken, refreshToken, user };
  }
}
