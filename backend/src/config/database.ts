import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

mongoose.set('strictQuery', true);

export async function connectDatabase(uri: string = env.DATABASE_URL): Promise<void> {
  await mongoose.connect(uri, {
    autoIndex: !env.isProduction,
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
    minPoolSize: 2,
  });

  const { host, name } = mongoose.connection;
  logger.info({ host, database: name }, 'MongoDB connected');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.connection.close(false);
  logger.info('MongoDB connection closed');
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function ensureIndexes(): Promise<void> {
  await Promise.all(
    Object.values(mongoose.models).map(async (model) => {
      try {
        await model.syncIndexes();
      } catch (error) {
        logger.warn({ model: model.modelName, error }, 'Index sync failed');
      }
    }),
  );
}
