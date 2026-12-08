import { z } from 'zod';

export const createWalletOrderSchema = z
  .object({
    amount: z
      .number('Enter an amount.')
      .finite()
      .min(1, 'Enter at least Rs 1.')
      .max(100_000, 'You can add up to Rs 1,00,000 at a time.'),
  })
  .strict();

export const verifyWalletTopUpSchema = z
  .object({
    orderId: z.string().trim().min(1).max(120),
    paymentId: z.string().trim().min(1).max(120),
    signature: z.string().trim().min(1).max(256),
  })
  .strict();

export const spendFromWalletSchema = z
  .object({
    amount: z
      .number('Session price is required.')
      .int('Session price must be a whole rupee amount.')
      .min(1)
      .max(1_000_000),
    title: z.string().trim().min(2).max(140),
  })
  .strict();
