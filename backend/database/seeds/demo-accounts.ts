import bcrypt from 'bcryptjs';
import { env } from '../../src/config/env.js';
import { User } from '../../src/models/User.js';

export const DEMO_ACCOUNTS = [
  {
    name: 'Alex Morgan',
    email: 'user@link.app',
    password: 'User@1234',
    role: 'user' as const,
    title: null,
    company: null,
  },
  {
    name: 'Elena Rostova',
    email: 'mentor@link.app',
    password: 'Mentor@1234',
    role: 'mentor' as const,
    title: 'Product Advisor',
    company: 'Stripe',
  },
];

export async function seedDemoAccounts(options: { quiet?: boolean } = {}): Promise<void> {
  for (const account of DEMO_ACCOUNTS) {
    const passwordHash = await bcrypt.hash(account.password, env.BCRYPT_COST);

    await User.findOneAndUpdate(
      { email: account.email },
      {
        $set: {
          name: account.name,
          email: account.email,
          passwordHash,
          provider: 'email',
          role: account.role,
          title: account.title,
          company: account.company,
          emailVerified: true,
          emailVerifiedAt: new Date(),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    if (!options.quiet) {
      console.log(`Seeded ${account.role}: ${account.email} / ${account.password}`);
    }
  }

  if (!options.quiet) {
    console.log('Demo accounts ready.');
  }
}
