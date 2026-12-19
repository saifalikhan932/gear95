export interface SaasUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  deviceSessionId: string;
  trialsUsed: number;
  freeUsesRemaining: number;
  subscriptionExpiry: number | null;
  isBlocked: boolean;
  createdAt: number;
  lastLoginAt: number;
  referredBy?: string | null;
  referralCount?: number;
  referralRewardsGranted?: number;
}

export interface PaymentRecord {
  id: string;
  uid: string;
  email: string;
  amountInr: number;
  amountPaise: number;
  razorpayPaymentId: string;
  razorpayOrderId?: string;
  method: 'razorpay' | 'demo' | 'admin-grant';
  status: 'captured';
  createdAt: number;
}
