export const RAZORPAY_KEY_ID =
  import.meta.env.VITE_RAZORPAY_KEY_ID?.trim() || 'rzp_live_UAIF2hVByPKZym';

export const isRazorpayConfigured = Boolean(
  RAZORPAY_KEY_ID && !RAZORPAY_KEY_ID.startsWith('rzp_test_your_')
);

export interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: { razorpay_payment_id: string }) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

interface RazorpayInstance {
  open: () => void;
  on?: (
    event: string,
    callback: (response: { error?: { description?: string } }) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

export function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') {
    return Promise.resolve(false);
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener(
        'load',
        () => {
          if (window.Razorpay) {
            resolve(true);
          } else {
            razorpayScriptPromise = null;
            resolve(false);
          }
        },
        { once: true }
      );
      existing.addEventListener(
        'error',
        () => {
          razorpayScriptPromise = null;
          existing.remove();
          resolve(false);
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve(true);
      } else {
        razorpayScriptPromise = null;
        resolve(false);
      }
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      script.remove();
      resolve(false);
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

export async function openRazorpayProCheckout(params: {
  name: string;
  email: string;
  onSuccess: (paymentId: string) => void;
  onDismiss?: () => void;
  onError: (msg: string) => void;
}): Promise<void> {
  if (!isRazorpayConfigured) {
    params.onError('Razorpay key is not configured. Use Test / Demo Unlock below.');
    return;
  }

  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    params.onError(
      'Unable to load Razorpay Checkout. Check your internet connection or use Test / Demo Unlock.'
    );
    return;
  }

  try {
    const rzp = new window.Razorpay({
      key: RAZORPAY_KEY_ID || 'rzp_live_UAIF2hVByPKZym',
      amount: 1900,
      currency: 'INR',
      name: 'Gear95',
      description: 'Gear95 Pro - 1 Year Subscription',
      prefill: {
        name: params.name || '',
        email: params.email || '',
      },
      theme: {
        color: '#2563EB',
      },
      handler: (resp) => {
        params.onSuccess(resp.razorpay_payment_id || `pay_${Date.now()}`);
      },
      modal: {
        ondismiss: () => params.onDismiss?.(),
      },
    });

    rzp.on?.('payment.failed', (resp) => {
      params.onError(resp?.error?.description || 'Payment failed. Please try again.');
    });
    rzp.open();
  } catch (err) {
    params.onError(
      err instanceof Error ? err.message : 'Unable to open Razorpay Checkout.'
    );
  }
}
