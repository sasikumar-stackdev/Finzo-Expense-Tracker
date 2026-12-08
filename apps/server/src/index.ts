import { ExpenseServerApp } from './app.js';
import { AppConfig } from './config/env.js';

const config = new AppConfig();
const server = new ExpenseServerApp(config);

async function main(): Promise<void> {
  await server.start();
}

const shutdown = async (): Promise<void> => {
  await server.stop();
  process.exit(0);
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

main().catch((err) => {
  console.error('Failed to start Fynvo Sync Server:', err);
  process.exit(1);
});
