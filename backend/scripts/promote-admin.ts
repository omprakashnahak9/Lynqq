import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/User.js';
import { env } from '../src/config/env.js';

async function promoteAdmin(): Promise<void> {
  const [rawEmail, confirmation, ...extraArgs] = process.argv.slice(2);
  const email = rawEmail?.trim().toLowerCase();

  if (
    extraArgs.length > 0 ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    confirmation !== '--confirm'
  ) {
    throw new Error('Usage: npm run admin:promote -- <verified-email> --confirm');
  }

  await connectDatabase(env.DATABASE_URL);
  try {
    const user = await User.findOne({ email }).select('role emailVerified').lean();
    if (!user) {
      throw new Error('No account exists for that email. Create the account through normal signup first.');
    }
    if (!user.emailVerified) {
      throw new Error('Verify the account email before granting admin access.');
    }
    if (user.role === 'admin') {
      console.info('This account already has admin access.');
      return;
    }

    const result = await User.updateOne(
      { _id: user._id, emailVerified: true, role: { $ne: 'admin' } },
      { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } },
    );
    if (result.modifiedCount !== 1) {
      throw new Error('The account changed during promotion. Re-check the account before retrying.');
    }
    console.info('Admin access granted. The account must sign in again.');
  } finally {
    await disconnectDatabase();
  }
}

promoteAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Could not grant admin access.');
  process.exitCode = 1;
});
