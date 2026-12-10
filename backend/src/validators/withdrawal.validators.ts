import { z } from 'zod';

export const createWithdrawalSchema = z
  .object({
    amount: z
      .number('Enter a withdrawal amount.')
      .finite()
      .min(1, 'Withdraw at least Rs 1.')
      .max(1_000_000, 'You can withdraw up to Rs 10,00,000 at a time.'),
    methodLabel: z.string().trim().min(2).max(80),
  })
  .strict();

export const reviewWithdrawalSchema = z
  .object({
    status: z.enum(['approved', 'rejected']),
  })
  .strict();

export const withdrawalIdParamsSchema = z.object({
  id: z.string().regex(/^[a-fA-F0-9]{24}$/, 'Invalid withdrawal id.'),
});

export const adminWithdrawalsQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
});
