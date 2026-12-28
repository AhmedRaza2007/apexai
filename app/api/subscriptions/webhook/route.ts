import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { verifyLemonSqueezySignature, verifyStripeSignature } from '@/lib/webhook-security';
import { SUBSCRIPTION_PLANS, type SubscriptionTier } from '@/lib/subscription';
import { recordAuditLog } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeTier(raw: unknown): SubscriptionTier {
  if (raw === 'pro' || raw === 'business' || raw === 'free') return raw;
  return 'pro';
}

function normalizeInterval(raw: unknown): 'month' | 'year' {
  return raw === 'year' ? 'year' : 'month';
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    if (!rawBody) {
      return NextResponse.json({ error: 'Empty webhook payload.' }, { status: 400 });
    }

    const lsSignature = req.headers.get('x-signature');
    const stripeSignature = req.headers.get('stripe-signature');

    // Verify cryptographic signature BEFORE trusting any event JSON
    let verifiedProvider: 'lemon_squeezy' | 'stripe' | null = null;

    if (lsSignature) {
      const secret = process.env.LEMON_SQUEEZY_WEBHOOK_SECRET;
      if (!verifyLemonSqueezySignature(rawBody, lsSignature, secret)) {
        await recordAuditLog({
          userId: 'webhook',
          action: 'security_block',
          provider: 'lemon_squeezy',
          status: 'blocked',
          detail: 'Rejected Lemon Squeezy webhook with missing/invalid HMAC signature',
        });
        return NextResponse.json({ error: 'Invalid Lemon Squeezy webhook signature.' }, { status: 401 });
      }
      verifiedProvider = 'lemon_squeezy';
    } else if (stripeSignature) {
      const secret = process.env.STRIPE_WEBHOOK_SECRET;
      if (!verifyStripeSignature(rawBody, stripeSignature, secret)) {
        await recordAuditLog({
          userId: 'webhook',
          action: 'security_block',
          provider: 'stripe',
          status: 'blocked',
          detail: 'Rejected Stripe webhook with missing/invalid signature',
        });
        return NextResponse.json({ error: 'Invalid Stripe webhook signature.' }, { status: 401 });
      }
      verifiedProvider = 'stripe';
    } else {
      return NextResponse.json(
        { error: 'Missing required webhook signature header (x-signature or stripe-signature).' },
        { status: 401 }
      );
    }

    const event = JSON.parse(rawBody) as Record<string, unknown>;
    const serviceClient = createServiceRoleClient();

    if (isSupabaseConfigured() && !serviceClient) {
      return NextResponse.json(
        { error: 'SUPABASE_SERVICE_ROLE_KEY is required on the server to process billing webhooks.' },
        { status: 503 }
      );
    }

    if (verifiedProvider === 'lemon_squeezy') {
      const meta = (event.meta as Record<string, unknown>) || {};
      const eventName = String(meta.event_name || '');
      const customData = (meta.custom_data as Record<string, unknown>) || {};
      const dataObj = (event.data as Record<string, unknown>) || {};
      const attrs = (dataObj.attributes as Record<string, unknown>) || {};

      const userId = typeof customData.user_id === 'string' ? customData.user_id : '';
      const tier = normalizeTier(customData.tier);
      const interval = normalizeInterval(customData.interval);
      const externalEventId = `ls_${dataObj.id || 'evt'}_${eventName}_${attrs.updated_at || Date.now()}`;
      const plan = SUBSCRIPTION_PLANS[tier];

      if (serviceClient && userId) {
        if (eventName === 'subscription_created' || eventName === 'subscription_updated') {
          const rawStatus = String(attrs.status || 'active');
          const status = ['active', 'trialing', 'past_due', 'canceled', 'expired'].includes(rawStatus)
            ? rawStatus
            : 'active';

          await serviceClient.from('subscriptions').upsert(
            {
              user_id: userId,
              tier,
              interval,
              status,
              provider: 'lemon_squeezy',
              external_customer_id: attrs.customer_id ? String(attrs.customer_id) : null,
              external_subscription_id: dataObj.id ? String(dataObj.id) : null,
              video_credits: plan.videoCreditsMonthly,
              audio_minutes: plan.audioMinutesMonthly,
              current_period_end: typeof attrs.renews_at === 'string' ? attrs.renews_at : null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id' }
          );

          await serviceClient.from('payment_events').upsert(
            {
              user_id: userId,
              provider: 'lemon_squeezy',
              external_event_id: externalEventId,
              event_type: eventName,
              tier,
              interval,
              amount_cents: (interval === 'year' ? plan.priceYearly : plan.priceMonthly) * 100,
              currency: 'USD',
              status: 'paid',
            },
            { onConflict: 'external_event_id' }
          );
        } else if (eventName === 'subscription_cancelled' || eventName === 'subscription_expired') {
          await serviceClient
            .from('subscriptions')
            .update({
              status: eventName === 'subscription_expired' ? 'expired' : 'canceled',
              tier: eventName === 'subscription_expired' ? 'free' : tier,
              cancel_at_period_end: true,
              updated_at: new Date().toISOString(),
            })
            .eq('user_id', userId);
        }
      }

      return NextResponse.json({ received: true, provider: 'lemon_squeezy', event: eventName });
    }

    // Verified Stripe event
    const eventType = String(event.type || '');
    const eventId = String(event.id || `stripe_${Date.now()}`);
    const dataWrapper = (event.data as Record<string, unknown>) || {};
    const stripeObj = (dataWrapper.object as Record<string, unknown>) || {};
    const metadata = (stripeObj.metadata as Record<string, unknown>) || {};
    const userId = typeof metadata.user_id === 'string' ? metadata.user_id : '';
    const tier = normalizeTier(metadata.tier);
    const interval = normalizeInterval(metadata.interval);
    const plan = SUBSCRIPTION_PLANS[tier];

    if (serviceClient && userId) {
      if (eventType === 'checkout.session.completed' || eventType === 'invoice.paid') {
        await serviceClient.from('subscriptions').upsert(
          {
            user_id: userId,
            tier,
            interval,
            status: 'active',
            provider: 'stripe',
            external_customer_id: stripeObj.customer ? String(stripeObj.customer) : null,
            external_subscription_id: stripeObj.subscription ? String(stripeObj.subscription) : null,
            video_credits: plan.videoCreditsMonthly,
            audio_minutes: plan.audioMinutesMonthly,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );

        await serviceClient.from('payment_events').upsert(
          {
            user_id: userId,
            provider: 'stripe',
            external_event_id: `st_${eventId}`,
            event_type: eventType,
            tier,
            interval,
            amount_cents:
              typeof stripeObj.amount_total === 'number'
                ? stripeObj.amount_total
                : (interval === 'year' ? plan.priceYearly : plan.priceMonthly) * 100,
            currency: String(stripeObj.currency || 'USD').toUpperCase(),
            status: 'paid',
          },
          { onConflict: 'external_event_id' }
        );
      } else if (eventType === 'customer.subscription.deleted') {
        await serviceClient
          .from('subscriptions')
          .update({
            status: 'canceled',
            tier: 'free',
            updated_at: new Date().toISOString(),
          })
          .eq('user_id', userId);
      }
    }

    return NextResponse.json({ received: true, provider: 'stripe', event: eventType });
  } catch (err) {
    console.error('Webhook error:', err);
    return NextResponse.json({ error: 'Webhook processing failed' }, { status: 400 });
  }
}
