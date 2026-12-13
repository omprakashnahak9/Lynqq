import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

mongoose.set('strictQuery', true);
mongoose.set('bufferCommands', false);

export async function connectDatabase(uri: string = env.DATABASE_URL): Promise<void> {
  if (!uri) {
    console.warn('⚠️  MongoDB DATABASE_URL not configured — running without database connection');
    logger.warn('MongoDB DATABASE_URL not configured — running in offline mode');
    return;
  }

  // Some Windows setups report 127.0.0.1 as Node's resolver, which breaks
  // `mongodb+srv://` SRV lookups even though the OS resolver works. Setting
  // DNS_SERVERS points c-ares at a working resolver without touching the OS.
  if (env.DNS_SERVERS.length > 0) {
    try {
      dns.setServers(env.DNS_SERVERS);
      console.log(`🔧 Using custom DNS resolvers: ${env.DNS_SERVERS.join(', ')}`);
    } catch (error) {
      throw new Error(
        `Invalid DNS_SERVERS (${env.DNS_SERVERS.join(', ')}): ${error instanceof Error ? error.message : 'not a valid DNS server list'
        }`,
      );
    }
    logger.debug({ dnsServers: env.DNS_SERVERS }, 'Using custom DNS resolvers');
  }

  console.log(`🔗 Connecting to MongoDB...`);
  try {
    await mongoose.connect(uri, {
      autoIndex: !env.isProduction,
      serverSelectionTimeoutMS: 3_000,
      maxPoolSize: 20,
      minPoolSize: 2,
    });

    const { host, name } = mongoose.connection;
    console.log(`✅ MongoDB connected to: ${host}/${name}`);
    logger.info({ host, database: name }, 'MongoDB connected');
  } catch (error) {
    console.warn('⚠️  MongoDB not connected — some features may not work');
    logger.warn({ err: error }, 'MongoDB connection failed — continuing in offline mode');
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) return;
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
