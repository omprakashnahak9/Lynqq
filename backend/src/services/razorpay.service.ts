import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

const RAZORPAY_API = 'https://api.razorpay.com/v1';

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

interface RazorpayErrorBody {
  error?: {
    description?: string;
    reason?: string;
  };
}

function authorizationHeader(): string {
  const credentials = `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`;
  return `Basic ${Buffer.from(credentials).toString('base64')}`;
}

/** Creates a Razorpay order in paise. The amount must never come from the client. */
export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<RazorpayOrder> {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw AppError.serviceUnavailable(
      'Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to the backend environment.',
    );
  }

  let response: Awaited<ReturnType<typeof fetch>>;
  try {
    response = await fetch(`${RAZORPAY_API}/orders`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: authorizationHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: 'INR',
        receipt: input.receipt,
        notes: input.notes,
      }),
    });
  } catch (error) {
    logger.warn({ err: error }, 'Razorpay order request failed');
    throw AppError.serviceUnavailable('Could not reach Razorpay. Please try again.');
  }

  if (!response.ok) {
    let description = 'Unknown Razorpay error';
    try {
      const body = (await response.json()) as RazorpayErrorBody;
      if (body.error?.description) description = body.error.description;
    } catch {
      // Keep the generic log message when Razorpay returns a non-JSON body.
    }
    logger.warn({ status: response.status, description }, 'Razorpay order rejected');
    // Never surface provider or configuration details to the member.
    throw AppError.serviceUnavailable(
      'We could not start the payment. Please try again in a moment.',
    );
  }

  return (await response.json()) as RazorpayOrder;
}

/**
 * Verifies the checkout callback signature. Razorpay signs
 * `${order_id}|${payment_id}` with the API key secret.
 */
export function verifyRazorpaySignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  if (!env.RAZORPAY_KEY_SECRET) return false;

  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest('hex');

  const expectedBuffer = Buffer.from(expected, 'utf8');
  const providedBuffer = Buffer.from(input.signature, 'utf8');

  if (expectedBuffer.length !== providedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, providedBuffer);
}
