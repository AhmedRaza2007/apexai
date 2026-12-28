import { NextResponse } from 'next/server';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { SUBSCRIPTION_PLANS, SubscriptionTier } from '@/lib/subscription';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    let authenticated = false;
    let userId = 'guest-user';
    let tier: SubscriptionTier = 'free';
    let interval: 'month' | 'year' = 'month';
    let videoCredits = SUBSCRIPTION_PLANS.free.videoCreditsMonthly;
    let audioMinutes = SUBSCRIPTION_PLANS.free.audioMinutesMonthly;
    let status = 'active';
    let invoices: Array<Record<string, unknown>> = [];

    if (isSupabaseConfigured()) {
      try {
        const supabase = await createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          authenticated = true;
          userId = user.id;

          const [subRes, payRes] = await Promise.all([
            supabase.from('subscriptions').select('*').eq('user_id', user.id).single(),
            supabase
              .from('payment_events')
              .select('id, provider, tier, interval, amount_cents, currency, status, created_at')
              .eq('user_id', user.id)
              .order('created_at', { ascending: false })
              .limit(20),
          ]);

          if (subRes.data) {
            tier = (subRes.data.tier as SubscriptionTier) || 'free';
            interval = (subRes.data.interval as 'month' | 'year') || 'month';
            status = subRes.data.status || 'active';
            videoCredits = subRes.data.video_credits ?? SUBSCRIPTION_PLANS[tier].videoCreditsMonthly;
            audioMinutes = subRes.data.audio_minutes ?? SUBSCRIPTION_PLANS[tier].audioMinutesMonthly;
          }
          if (Array.isArray(payRes.data)) {
            invoices = payRes.data;
          }
        }
      } catch {
        // Fallback safely if tables have not been migrated yet
      }
    }

    const plan = SUBSCRIPTION_PLANS[tier];

    return NextResponse.json({
      authenticated,
      subscription: {
        userId,
        tier,
        interval,
        status,
        planName: plan.name,
        dailyMessageLimit: plan.dailyMessageLimit,
        dailyMessagesUsed: 0,
        videoCreditsBalance: videoCredits,
        audioMinutesBalance: audioMinutes,
        allowedModelTiers: plan.allowedModelTiers,
      },
      invoices,
      providers: {
        lemonSqueezy: Boolean(process.env.LEMON_SQUEEZY_API_KEY?.trim()),
        stripe: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
        paddle: Boolean(process.env.PADDLE_API_KEY?.trim()),
        sandboxActive: process.env.NODE_ENV !== 'production' || process.env.ALLOW_SANDBOX_CHECKOUT === 'true',
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Subscription status error:', error);
    return NextResponse.json({ error: 'Failed to fetch subscription' }, { status: 500 });
  }
}
