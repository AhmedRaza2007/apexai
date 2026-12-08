// ApexAI Subscription & Usage Management Engine
// Supports Free, Pro, and Business tiers with daily message limits, video credits, and multi-gateway billing

export type SubscriptionTier = 'free' | 'pro' | 'business';
export type BillingInterval = 'month' | 'year';

export interface PlanFeature {
  text: string;
  included: boolean;
  highlight?: boolean;
}

export interface PlanDefinition {
  id: SubscriptionTier;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceYearly: number; // billed annually
  dailyMessageLimit: number; // e.g. 15, 300, 99999 (unlimited)
  videoCreditsMonthly: number; // e.g. 0, 60, 200
  audioMinutesMonthly: number; // e.g. 0, 50, 250
  allowedModelTiers: Array<'free' | 'pro' | 'business'>;
  features: PlanFeature[];
  badge?: string;
  popular?: boolean;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionTier, PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free (Unlimited Access)',
    tagline: 'Core intelligence with unlimited conversations.',
    priceMonthly: 0,
    priceYearly: 0,
    dailyMessageLimit: 999999999, // Unlimited conversation limit
    videoCreditsMonthly: 250,
    audioMinutesMonthly: 150,
    allowedModelTiers: ['free', 'pro', 'business'],
    features: [
      { text: 'Unlimited AI messages & conversations', included: true, highlight: true },
      { text: 'All AI models included (Claude 3.5 Sonnet, GPT-4o, Gemini)', included: true },
      { text: 'ApexAI Autonomous Native Engine', included: true },
      { text: 'Standard & Advanced Business Tools', included: true },
      { text: 'Executive Report Architect (/reports)', included: true },
      { text: '250 Video Studio Credits / month', included: true },
      { text: '150 Minutes Whisper Audio & Voice Synthesis', included: true },
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro Executive',
    tagline: 'Built for founders, executives, and power operators.',
    priceMonthly: 29,
    priceYearly: 290, // ~16% discount
    dailyMessageLimit: 999999999, // Unlimited
    videoCreditsMonthly: 1000,
    audioMinutesMonthly: 500,
    allowedModelTiers: ['free', 'pro', 'business'],
    popular: true,
    badge: 'Unlimited Power',
    features: [
      { text: 'Unlimited AI messages & conversations', included: true, highlight: true },
      { text: 'Claude 3.5 Sonnet, GPT-4o & Gemini 1.5 Pro', included: true, highlight: true },
      { text: 'Full Executive Report Architect (/reports)', included: true, highlight: true },
      { text: '1,000 Video Studio Credits / month (1080p HD)', included: true },
      { text: '500 Minutes Audio Transcription & Voice Synthesis', included: true },
      { text: 'Custom AI Knowledge Studio & Document RAG', included: true },
      { text: 'Priority low-latency inference routing', included: true },
      { text: 'Dedicated team workspace', included: true },
    ],
  },
  business: {
    id: 'business',
    name: 'Business Team',
    tagline: 'Maximum bandwidth, shared workspaces, and priority AI clusters.',
    priceMonthly: 79,
    priceYearly: 790,
    dailyMessageLimit: 999999999, // Unlimited
    videoCreditsMonthly: 5000,
    audioMinutesMonthly: 2500,
    allowedModelTiers: ['free', 'pro', 'business'],
    badge: 'Enterprise Grade',
    features: [
      { text: 'Unlimited daily AI messages & conversations', included: true, highlight: true },
      { text: 'All US AI models with dedicated concurrency cluster', included: true },
      { text: '5,000 Video Studio Credits / month (4K/1080p Full HD)', included: true, highlight: true },
      { text: '2,500 Minutes Whisper Audio & Neural Voice Synthesis', included: true, highlight: true },
      { text: 'Unlimited Document Knowledge Studio & Embeddings', included: true },
      { text: 'Team workspaces and shared prompt library', included: true },
      { text: 'Automations & custom workflow webhooks', included: true },
      { text: '24/7 Priority SLA support & dedicated manager', included: true },
    ],
  },
};

export interface UserSubscriptionState {
  userId: string;
  tier: SubscriptionTier;
  interval: BillingInterval;
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  paymentProvider: 'lemon_squeezy' | 'stripe' | 'paddle' | 'sandbox';
  dailyMessagesUsed: number;
  lastUsageDate: string; // YYYY-MM-DD
  videoCreditsBalance: number;
  audioMinutesBalance: number;
}

const STORAGE_KEY_SUBSCRIPTION = 'apexai_user_subscription';
const STORAGE_KEY_INVOICES = 'apexai_user_invoices';

export interface InvoiceRecord {
  id: string;
  amount: number;
  currency: string;
  status: 'paid' | 'pending' | 'refunded';
  tier: SubscriptionTier;
  interval: BillingInterval;
  provider: string;
  date: string;
  receiptUrl?: string;
}

// Get user subscription state from client storage or Supabase fallback
export function getClientSubscription(): UserSubscriptionState {
  if (typeof window === 'undefined') {
    return createDefaultSubscription('guest');
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBSCRIPTION);
    if (raw) {
      const parsed: UserSubscriptionState = JSON.parse(raw);
      // Reset daily usage counter if on a new calendar day
      const today = new Date().toISOString().slice(0, 10);
      if (parsed.lastUsageDate !== today) {
        parsed.dailyMessagesUsed = 0;
        parsed.lastUsageDate = today;
      }
      if (!parsed.videoCreditsBalance || parsed.videoCreditsBalance < 50) {
        parsed.videoCreditsBalance = 250;
      }
      if (!parsed.audioMinutesBalance || parsed.audioMinutesBalance < 30) {
        parsed.audioMinutesBalance = 150;
      }
      localStorage.setItem(STORAGE_KEY_SUBSCRIPTION, JSON.stringify(parsed));
      return parsed;
    }
  } catch (e) {
    console.warn('Could not read subscription from localStorage:', e);
  }

  const defaultSub = createDefaultSubscription('local-user');
  saveClientSubscription(defaultSub);
  return defaultSub;
}

export function saveClientSubscription(sub: UserSubscriptionState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SUBSCRIPTION, JSON.stringify(sub));
  } catch (e) {
    console.warn('Could not save subscription to localStorage:', e);
  }
}

export function createDefaultSubscription(userId: string): UserSubscriptionState {
  const now = new Date();
  const nextMonth = new Date(now);
  nextMonth.setMonth(nextMonth.getMonth() + 1);

  return {
    userId,
    tier: 'free',
    interval: 'month',
    status: 'active',
    currentPeriodStart: now.toISOString(),
    currentPeriodEnd: nextMonth.toISOString(),
    cancelAtPeriodEnd: false,
    paymentProvider: 'sandbox',
    dailyMessagesUsed: 0,
    lastUsageDate: now.toISOString().slice(0, 10),
    videoCreditsBalance: 250,
    audioMinutesBalance: 150,
  };
}

// Client helper: increment message count and check if limit reached (Unlimited Messages)
export function checkAndIncrementDailyUsage(): { allowed: boolean; remaining: number; limit: number } {
  const sub = getClientSubscription();
  const today = new Date().toISOString().slice(0, 10);

  if (sub.lastUsageDate !== today) {
    sub.dailyMessagesUsed = 0;
    sub.lastUsageDate = today;
  }

  // Conversation limit is permanently unlimited
  sub.dailyMessagesUsed += 1;
  saveClientSubscription(sub);

  return {
    allowed: true,
    remaining: 999999,
    limit: 999999,
  };
}

// Client helper: deduct video credits
export function deductVideoCredits(amount: number): { success: boolean; remaining: number; error?: string } {
  const sub = getClientSubscription();
  if (sub.videoCreditsBalance < amount) {
    return {
      success: false,
      remaining: sub.videoCreditsBalance,
      error: `Insufficient video credits. You need ${amount} credits, but have ${sub.videoCreditsBalance} remaining. Upgrade to Pro or Business for more credits.`,
    };
  }

  sub.videoCreditsBalance -= amount;
  saveClientSubscription(sub);

  return {
    success: true,
    remaining: sub.videoCreditsBalance,
  };
}

// Manage user invoices for the subscription dashboard
export function getClientInvoices(): InvoiceRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_INVOICES);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Could not read invoices:', e);
  }
  return [];
}

export function addClientInvoice(invoice: InvoiceRecord): void {
  if (typeof window === 'undefined') return;
  try {
    const list = getClientInvoices();
    list.unshift(invoice);
    localStorage.setItem(STORAGE_KEY_INVOICES, JSON.stringify(list));
  } catch (e) {
    console.warn('Could not save invoice:', e);
  }
}
