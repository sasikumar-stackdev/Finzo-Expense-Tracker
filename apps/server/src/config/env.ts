import dotenv from 'dotenv';

dotenv.config();

export interface ServerConfigValues {
  readonly port: number;
  readonly mongoUri: string;
  readonly mongoDbName: string;
  readonly jwtSecret: string;
  readonly jwtExpiresIn: string;
  readonly corsOrigin: string;
}

export class AppConfig {
  public readonly values: ServerConfigValues;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const port = Number.parseInt(env['PORT'] ?? '4000', 10);
    this.values = {
      port: Number.isFinite(port) && port > 0 ? port : 4000,
      mongoUri: env['MONGODB_URI'] ?? 'mongodb://127.0.0.1:27017',
      mongoDbName: env['MONGODB_DB'] ?? 'fynvo',
      jwtSecret: env['JWT_SECRET'] ?? 'dev-only-change-in-production-secret',
      jwtExpiresIn: env['JWT_EXPIRES_IN'] ?? '7d',
      corsOrigin: env['CORS_ORIGIN'] ?? '*'
    };
  }
}
