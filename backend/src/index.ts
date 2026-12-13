import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase, isDatabaseReady } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { Consultation } from './models/Consultation.js';
import { ProfessionalApplication } from './models/ProfessionalApplication.js';
import { Wallet } from './models/Wallet.js';
import { WalletOrder } from './models/WalletOrder.js';
import { attachSocketServer } from './realtime/socket.js';

async function bootstrap(): Promise<void> {
  console.log('🚀 Starting LYNQQ server...');
  console.log('📦 Checking MongoDB connection...');

  await connectDatabase();

  if (isDatabaseReady()) {
    console.log('✅ MongoDB connected successfully!');
    console.log('🔍 Creating database indexes...');

    // Drop conflicting roomId index if it exists
    try {
      await Consultation.collection.dropIndex('roomId_1');
      console.log('🗑️  Dropped old roomId index');
    } catch (error) {
      // Index doesn't exist, that's fine
    }

    await Promise.all([
      ProfessionalApplication.createIndexes(),
      Wallet.createIndexes(),
      WalletOrder.createIndexes(),
      Consultation.createIndexes(),
    ]);

    console.log('✅ Indexes created');
  } else {
    console.log('ℹ️  Skipping database index setup (database offline)');
  }

  console.log('🌐 Starting HTTP server...');

  const app = createApp();
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    console.log(`\n✅ LYNQQ Server is running!`);
    console.log(`📍 URL: http://0.0.0.0:${env.PORT}`);
    console.log(`🌍 Environment: ${env.NODE_ENV}`);
    console.log(`🔗 Allowed Origins: ${env.allowedOrigins.join(', ')}`);
    console.log(`\n🎉 Server ready to accept connections!\n`);

    logger.info(
      { port: env.PORT, env: env.NODE_ENV, origins: env.allowedOrigins },
      'LYNQQ API listening',
    );
  });

  console.log('🔌 Attaching Socket.IO server...');
  const io = attachSocketServer(server);
  console.log('✅ Socket.IO attached');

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
        io.close();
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
