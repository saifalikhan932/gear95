interface ApiRequest {
  method?: string;
  body?: unknown;
}

interface ApiResponse {
  setHeader(name: string, value: string): void;
  status(code: number): ApiResponse;
  json(body: unknown): void;
  end(): void;
}

function setCorsHeaders(res: ApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function parseBody(body: unknown): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof body === 'object') {
    return body as Record<string, unknown>;
  }
  return {};
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const keyId =
    process.env.RAZORPAY_KEY_ID?.trim() ||
    process.env.VITE_RAZORPAY_KEY_ID?.trim() ||
    '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';

  if (!keyId || !keySecret) {
    res.status(500).json({
      error:
        'Razorpay server credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured.',
    });
    return;
  }

  try {
    const body = parseBody(req.body);
    const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const rawPlan = typeof body.plan === 'string' ? body.plan.trim() : 'monthly_19';
    const planId = rawPlan === 'yearly_149' ? 'yearly_149' : 'monthly_19';
    const planConfig =
      planId === 'yearly_149'
        ? { amount: 14900, label: 'Gear95 Pro - 1 Year Best-Value Plan (365 Days)' }
        : { amount: 1900, label: 'Gear95 Pro - Monthly Starter Plan (30 Days)' };
    const receiptUid = uid ? uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 14) : 'pro';

    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;

    const razorpayResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: planConfig.amount,
        currency: 'INR',
        receipt: `g95_${receiptUid}_${Date.now()}`,
        payment_capture: 1,
        notes: {
          planId,
          plan: planConfig.label,
          ...(uid ? { uid } : {}),
          ...(email ? { email } : {}),
        },
      }),
    });

    const data = (await razorpayResponse.json()) as {
      id?: string;
      amount?: number;
      currency?: string;
      error?: { description?: string };
    };

    if (!razorpayResponse.ok || !data.id) {
      res.status(razorpayResponse.status || 502).json({
        error:
          data?.error?.description ||
          'Failed to create Razorpay order. Please check live key configuration.',
      });
      return;
    }

    res.status(200).json({
      orderId: data.id,
      id: data.id,
      amount: data.amount ?? planConfig.amount,
      currency: data.currency ?? 'INR',
      key: keyId,
      planId,
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'Unexpected error creating Razorpay order.',
    });
  }
}
