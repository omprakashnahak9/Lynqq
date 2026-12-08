export interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: {
    name?: string;
    email?: string;
  };
  notes?: Record<string, string>;
  theme: {
    color: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal: {
    ondismiss: () => void;
  };
}

interface RazorpayCheckout {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: RazorpayFailureResponse) => void) => void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayCheckout;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
let checkoutScriptPromise: Promise<void> | null = null;

/** Loads the Razorpay Checkout script once, only when a top-up starts. */
export function loadRazorpayCheckout(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout is only available in the browser.'));
  }
  if (window.Razorpay) return Promise.resolve();
  if (checkoutScriptPromise) return checkoutScriptPromise;

  checkoutScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve();
    script.onerror = () => {
      checkoutScriptPromise = null;
      reject(new Error('Could not load Razorpay Checkout. Check your connection and try again.'));
    };
    document.body.appendChild(script);
  });

  return checkoutScriptPromise;
}

export interface OpenRazorpayCheckoutInput {
  keyId: string;
  amount: number;
  currency: string;
  orderId: string;
  userName?: string;
  userEmail?: string;
}

/**
 * Opens the Razorpay test checkout and resolves with the signed payment
 * response. The caller must still verify that response on the server.
 */
export async function openRazorpayCheckout(
  input: OpenRazorpayCheckoutInput,
): Promise<RazorpaySuccessResponse> {
  await loadRazorpayCheckout();

  return new Promise<RazorpaySuccessResponse>((resolve, reject) => {
    const Razorpay = window.Razorpay;
    if (!Razorpay) {
      reject(new Error('Razorpay Checkout is unavailable. Please refresh and try again.'));
      return;
    }

    let settled = false;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    };

    const checkout = new Razorpay({
      key: input.keyId,
      amount: Math.round(input.amount * 100),
      currency: input.currency,
      name: 'LYNQQ',
      description: 'Wallet top-up',
      order_id: input.orderId,
      prefill: {
        name: input.userName,
        email: input.userEmail,
      },
      notes: { purpose: 'wallet_topup' },
      theme: { color: '#0070FF' },
      handler: (response) => {
        if (settled) return;
        settled = true;
        resolve(response);
      },
      modal: {
        ondismiss: () => fail('Payment was cancelled.'),
      },
    });

    checkout.on('payment.failed', (response) => {
      fail(response.error?.description ?? 'Payment failed. Please try again.');
    });

    checkout.open();
  });
}
