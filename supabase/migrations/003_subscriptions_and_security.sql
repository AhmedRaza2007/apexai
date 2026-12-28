-- ==============================================================================
-- ApexAI Phase 3 Migration: Subscriptions, Payment Events & Atomic Rate Limits
-- Execute after 002_intelligence_and_memory.sql in Supabase SQL Editor.
-- ==============================================================================

-- 1. Subscriptions Table (Server-authoritative plan & credits state)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null unique,
  tier text not null default 'free' check (tier in ('free', 'pro', 'business')),
  interval text not null default 'month' check (interval in ('month', 'year')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'canceled', 'expired')),
  provider text not null default 'sandbox',
  external_customer_id text,
  external_subscription_id text,
  video_credits integer not null default 250,
  audio_minutes integer not null default 150,
  current_period_start timestamptz default now() not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_subscriptions_user_id on public.subscriptions(user_id);

-- 2. Payment Events & Invoice Ledger (Idempotent webhook tracking)
create table if not exists public.payment_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  provider text not null,
  external_event_id text not null unique,
  event_type text not null,
  tier text not null check (tier in ('free', 'pro', 'business')),
  interval text not null default 'month' check (interval in ('month', 'year')),
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  status text not null default 'paid',
  created_at timestamptz default now() not null
);

create index if not exists idx_payment_events_user_id on public.payment_events(user_id);

-- 3. Persistent Rate Limiting Table & Atomic Check Function
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 1,
  reset_at timestamptz not null
);

create or replace function public.check_and_increment_rate_limit(
  p_key text,
  p_max integer,
  p_window_ms integer
)
returns table(allowed boolean, remaining integer, reset_in_sec integer)
language plpgsql
security definer
as $$
declare
  v_now timestamptz := now();
  v_reset timestamptz := v_now + (p_window_ms || ' milliseconds')::interval;
  v_count integer;
  v_existing_reset timestamptz;
begin
  insert into public.rate_limits (key, count, reset_at)
  values (p_key, 1, v_reset)
  on conflict (key) do update
    set count = case
      when public.rate_limits.reset_at <= v_now then 1
      else public.rate_limits.count + 1
    end,
    reset_at = case
      when public.rate_limits.reset_at <= v_now then v_reset
      else public.rate_limits.reset_at
    end
  returning public.rate_limits.count, public.rate_limits.reset_at
  into v_count, v_existing_reset;

  if v_count > p_max then
    return query select
      false,
      0,
      greatest(1, ceil(extract(epoch from (v_existing_reset - v_now)))::integer);
  else
    return query select
      true,
      greatest(0, p_max - v_count),
      greatest(1, ceil(extract(epoch from (v_existing_reset - v_now)))::integer);
  end if;
end;
$$;

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Clients can only READ their own billing data; writes happen strictly server-side
-- via verified payment webhooks or service-role endpoints.
-- ==============================================================================

alter table public.subscriptions enable row level security;
alter table public.payment_events enable row level security;
alter table public.rate_limits enable row level security;

create policy "Users view own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);

create policy "Users view own payment events"
  on public.payment_events for select
  using (auth.uid() = user_id);
