import { readFileSync } from 'node:fs';
import { setServers } from 'node:dns/promises';
import mongoose from 'mongoose';

setServers(['1.1.1.1', '1.0.0.1']);

const envText = readFileSync('.env', 'utf8');
const match = envText.match(/^DATABASE_URL=(.+)$/m);
if (!match) {
  console.log('NO_DB_URL');
  process.exit(0);
}
const dryRun = process.argv.includes('--dry-run');

await mongoose.connect(match[1].trim());
const db = mongoose.connection.db!;
const users = await db
  .collection('users')
  .find({ email: /@link\.app$/i })
  .project({ _id: 1, email: 1 })
  .toArray();

console.log(`Found ${users.length} demo accounts${dryRun ? ' (dry-run)' : ''}:`);
for (const u of users) {
  console.log(` - ${u.email} (${u._id})`);
  if (dryRun) continue;
  // Revoke every session first so no live token survives the deletion.
  const tokens = await db.collection('refreshtokens').deleteMany({ userId: u._id });
  const wallet = await db.collection('wallets').deleteMany({ userId: u._id });
  const pending = await db.collection('pendingsignups').deleteMany({ email: u.email });
  // Historical consultations/posts are kept as records (mentor sessions by
  // real users remain valid); only the login identity is removed.
  await db.collection('users').deleteOne({ _id: u._id });
  console.log(
    `   removed user; refreshTokens=${tokens.deletedCount} wallets=${wallet.deletedCount} pendingSignups=${pending.deletedCount}`,
  );
}

const remaining = await db.collection('users').countDocuments({ email: /@link\.app$/i });
console.log(`Remaining @link.app users: ${remaining}`);
await mongoose.disconnect();
