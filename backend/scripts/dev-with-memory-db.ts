/**
 * Starts the API against an in-memory MongoDB instance.
 *
 * Useful when no local MongoDB is available. The binary is downloaded on first
 * run by mongodb-memory-server; production must use a real DATABASE_URL.
 *
 *   npm run dev:memory
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongod = await MongoMemoryServer.create({
  instance: { dbName: 'link', storageEngine: 'wiredTiger' },
});

process.env.DATABASE_URL = mongod.getUri('link');
process.env.NODE_ENV ??= 'development';

const { connectDatabase, disconnectDatabase } = await import('../src/config/database.js');
const { env } = await import('../src/config/env.js');
const { logger } = await import('../src/config/logger.js');
const { createApp } = await import('../src/app.js');
const { seedDemoAccounts } = await import('../database/seeds/demo-accounts.js');

await connectDatabase(process.env.DATABASE_URL);
await seedDemoAccounts({ quiet: true });

const app = createApp();
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, database: 'in-memory' }, 'LINK API listening (dev:memory)');
});

const shutdown = async () => {
  server.close(async () => {
    await disconnectDatabase();
    await mongod.stop();
    process.exit(0);
  });
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
