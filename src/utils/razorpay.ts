export const RAZORPAY_KEY_ID =
  import.meta.env.VITE_RAZORPAY_KEY_ID?.trim() || 'rzp_live_UAIF2hVByPKZym';

export const isRazorpayConfigured = Boolean(
  RAZORPAY_KEY_ID && !RAZORPAY_KEY_ID.startsWith('rzp_test_your_')
);

const DEFAULT_VERCEL_API_BASE = 'https://gear95.vercel.app';

export function getRazorpayApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return DEFAULT_VERCEL_API_BASE;
}

export const RAZORPAY_CREATE_ORDER_URL = `${getRazorpayApiBaseUrl()}/api/create-razorpay-order`;
export const RAZORPAY_VERIFY_PAYMENT_URL = `${getRazorpayApiBaseUrl()}/api/verify-razorpay-payment`;

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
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

export type SubscriptionPlanId = 'monthly_19' | 'yearly_149';

export interface CreatedRazorpayOrder {
  orderId: string;
  amount: number;
  currency: string;
  key: string;
  planId: SubscriptionPlanId;
}

export async function createRazorpayOrder(params: {
  uid: string;
  email: string;
  plan: SubscriptionPlanId;
}): Promise<CreatedRazorpayOrder> {
  const res = await fetch(RAZORPAY_CREATE_ORDER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      uid: params.uid,
      email: params.email,
      plan: params.plan,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    orderId?: string;
    id?: string;
    amount?: number;
    currency?: string;
    key?: string;
    planId?: SubscriptionPlanId;
    error?: string;
  };

  const orderId = data.orderId || data.id || '';
  if (!res.ok || !orderId) {
    throw new Error(
      data.error || 'Unable to create Razorpay order. Please try again.'
    );
  }

  const expectedAmount = params.plan === 'yearly_149' ? 14900 : 1900;
  return {
    orderId,
    amount: Number(data.amount) || expectedAmount,
    currency: data.currency || 'INR',
    key: data.key || RAZORPAY_KEY_ID,
    planId: data.planId || params.plan,
  };
}

export async function verifyRazorpayPayment(params: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<boolean> {
  const res = await fetch(RAZORPAY_VERIFY_PAYMENT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = (await res.json().catch(() => ({}))) as {
    verified?: boolean;
    error?: string;
  };

  if (!res.ok || !data.verified) {
    throw new Error(
      data.error || 'Payment signature verification failed. Please contact support.'
    );
  }

  return true;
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
