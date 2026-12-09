import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { ProfessionalApplication } from './models/ProfessionalApplication.js';
import { Wallet } from './models/Wallet.js';
import { WalletOrder } from './models/WalletOrder.js';

async function bootstrap(): Promise<void> {
  await connectDatabase();
  await Promise.all([
    ProfessionalApplication.createIndexes(),
    Wallet.createIndexes(),
    WalletOrder.createIndexes(),
  ]);

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, env: env.NODE_ENV, origins: env.allowedOrigins },
      'LYNQQ API listening',
    );
  });

  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode = 0): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    logger.info({ reason }, 'Shutting down');

    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out');
      process.exit(1);
    }, 10_000);
    forceExit.unref();

    server.close(async () => {
      try {
        await disconnectDatabase();
      } finally {
        clearTimeout(forceExit);
        process.exit(exitCode);
      }
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (error) => {
    logger.error({ err: error }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    void shutdown('uncaughtException', 1);
  });
}

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start LYNQQ API');
  process.exit(1);
});
