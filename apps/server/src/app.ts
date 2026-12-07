import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { Server } from 'node:http';
import { AppConfig } from './config/env.js';
import { AuthController } from './controllers/auth.controller.js';
import { CaptureController } from './controllers/capture.controller.js';
import { SyncController } from './controllers/sync.controller.js';
import { MongoDatabase } from './database/mongo-database.js';
import { AuthMiddleware } from './middleware/auth.middleware.js';
import { ErrorMiddleware } from './middleware/error.middleware.js';
import {
  AccountRepository,
  BudgetRepository,
  CaptureKeyRepository,
  CategoryRepository,
  TransactionRepository,
  UserRepository
} from './repositories/domain.repositories.js';
import { AuthService } from './services/auth.service.js';
import { CaptureService } from './services/capture.service.js';
import { SyncService } from './services/sync.service.js';

export class ExpenseServerApp {
  private readonly expressApp: Express;
  private readonly database: MongoDatabase;
  private httpServer: Server | null = null;

  constructor(private readonly config: AppConfig) {
    this.expressApp = express();
    this.database = new MongoDatabase(config.values.mongoUri, config.values.mongoDbName);
    this.configureRoutes();
  }

  public get app(): Express {
    return this.expressApp;
  }

  private configureRoutes(): void {
    this.expressApp.use(helmet());
    this.expressApp.use(cors({ origin: this.config.values.corsOrigin }));
    this.expressApp.use(express.json({ limit: '5mb' }));

    const userRepo = new UserRepository(this.database);
    const accountRepo = new AccountRepository(this.database);
    const categoryRepo = new CategoryRepository(this.database);
    const transactionRepo = new TransactionRepository(this.database);
    const budgetRepo = new BudgetRepository(this.database);
    const captureKeyRepo = new CaptureKeyRepository(this.database);

    const authService = new AuthService(userRepo, this.config.values);
    const syncService = new SyncService(accountRepo, categoryRepo, transactionRepo, budgetRepo);
    const captureService = new CaptureService(captureKeyRepo, accountRepo, categoryRepo, transactionRepo);

    const authMiddleware = new AuthMiddleware(authService);
    const errorMiddleware = new ErrorMiddleware();

    const authController = new AuthController(authService);
    const syncController = new SyncController(syncService, authMiddleware);
    const captureController = new CaptureController(captureService, authMiddleware);

    this.expressApp.get('/health', (_req, res) => {
      res.status(200).json({ status: 'ok', service: 'finzo-sync-server' });
    });

    this.expressApp.use('/api/auth', authController.router);
    this.expressApp.use('/api/sync', syncController.router);
    this.expressApp.use('/api/capture', captureController.router);
    this.expressApp.use(errorMiddleware.handle);
  }

  public async start(): Promise<void> {
    await this.database.connect();
    await new Promise<void>((resolve) => {
      this.httpServer = this.expressApp.listen(this.config.values.port, () => {
        console.log(`Finzo Sync Server listening on http://localhost:${this.config.values.port}`);
        resolve();
      });
    });
  }

  public async stop(): Promise<void> {
    if (this.httpServer) {
      await new Promise<void>((resolve, reject) => {
        this.httpServer!.close((err) => (err ? reject(err) : resolve()));
      });
      this.httpServer = null;
    }
    await this.database.disconnect();
  }
}
