export const RAZORPAY_KEY_ID =
  import.meta.env.VITE_RAZORPAY_KEY_ID?.trim() || 'rzp_live_UAIF2hVByPKZym';

export const isRazorpayConfigured = Boolean(
  RAZORPAY_KEY_ID && !RAZORPAY_KEY_ID.startsWith('rzp_test_your_')
);

interface RazorpayOptions {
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

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void };
  }
}

export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined') {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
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

  const rzp = new window.Razorpay({
    key: RAZORPAY_KEY_ID,
    amount: 1900, // ₹19 in paise
    currency: 'INR',
    name: 'Gear95 Pro',
    description: 'Gear95 Pro — Unlimited PDF Tools (1 Year Full Access)',
    prefill: {
      name: params.name,
      email: params.email,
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

  rzp.open();
}
