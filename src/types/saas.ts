export type SubscriptionPlanId = 'monthly_19' | 'yearly_149';

export interface GlobalAnnouncementConfig {
  enabled: boolean;
  visible?: boolean;
  badge: string;
  text: string;
  color: 'blue' | 'emerald' | 'amber' | 'rose';
  updatedAt: number;
}

export interface SaasUserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string | null;
  deviceSessionId: string;
  trialsUsed: number;
  freeUsesRemaining: number;
  subscriptionExpiry: number | null;
  subscriptionPlan?: SubscriptionPlanId | null;
  isBlocked: boolean;
  createdAt: number;
  lastLoginAt: number;
  referredBy?: string | null;
  referralCount?: number;
  referralRewardsGranted?: number;
}

export type SystemPlatform = 'Web' | 'Android' | 'Windows' | 'macOS' | 'iOS';

export interface SystemAlertRecord {
  id: string;
  toolName: string;
  errorMessage: string;
  stackTrace?: string;
  platform: SystemPlatform;
  userEmail: string;
  timestamp: number;
  status: 'unread' | 'resolved';
}

export interface PaymentRecord {
  id: string;
  uid: string;
  email: string;
  amountInr: number;
  amountPaise: number;
  planId?: SubscriptionPlanId;
  razorpayPaymentId: string;
  razorpayOrderId?: string;
  method: 'razorpay' | 'demo' | 'admin-grant';
  status: 'captured';
  createdAt: number;
}
