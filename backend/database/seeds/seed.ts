import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { seedDemoAccounts } from './demo-accounts.js';

async function main(): Promise<void> {
  await connectDatabase();
  await seedDemoAccounts();
  await disconnectDatabase();
}

main().catch((error) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
