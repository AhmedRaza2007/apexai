-- ==============================================================================
-- ApexAI Intelligence Upgrade: Memory, Knowledge, Behavioral Config & Audit Logs
-- Execute after 001_initial_schema.sql in Supabase SQL Editor.
-- ==============================================================================

-- Extend messages table with model/provider attribution
alter table public.messages add column if not exists model_used text;
alter table public.messages add column if not exists provider_used text;

-- 1. Long-Term User-Approved Memories (Strictly isolated per user_id)
create table if not exists public.user_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  conversation_id uuid references public.conversations on delete set null,
  category text not null default 'general' check (category in ('general', 'preference', 'business', 'project', 'coding')),
  content text not null,
  approved boolean not null default true,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_user_memories_user_id on public.user_memories(user_id);

-- 2. User Preferences (Language, response length, theme, default model)
create table if not exists public.user_preferences (
  user_id uuid references auth.users on delete cascade primary key,
  preferred_language text not null default 'auto',
  response_mode text not null default 'balanced' check (response_mode in ('short', 'balanced', 'detailed')),
  default_model text not null default 'gemini-2.0-flash',
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  updated_at timestamptz default now() not null
);

-- 3. Conversation Summaries (Compacted rolling context per thread)
create table if not exists public.conversation_summaries (
  conversation_id uuid references public.conversations on delete cascade primary key,
  user_id uuid references auth.users on delete cascade not null,
  summary text not null,
  message_count_covered integer not null default 0,
  updated_at timestamptz default now() not null
);

create index if not exists idx_conv_summaries_user_id on public.conversation_summaries(user_id);

-- 4. Knowledge Studio Documents (Server-side RAG storage)
create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  collection_id text not null default 'default',
  name text not null,
  file_type text not null,
  size_bytes integer not null default 0,
  content text not null,
  chunks jsonb not null default '[]'::jsonb,
  tags text[] default array[]::text[],
  created_at timestamptz default now() not null
);

create index if not exists idx_knowledge_docs_user_id on public.knowledge_documents(user_id);

-- 5. Behavioral Configuration Versions (System instructions, rules, few-shot examples)
create table if not exists public.behavioral_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  version integer not null default 1,
  label text not null default 'Active Config',
  system_instructions text not null default '',
  rules jsonb not null default '[]'::jsonb,
  examples jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz default now() not null
);

create index if not exists idx_behavioral_configs_user_id on public.behavioral_configs(user_id);

-- 6. Audit Logs (Privacy-safe telemetry & security events)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  action text not null,
  model text,
  provider text,
  status text not null,
  latency_ms integer,
  tokens_estimated integer,
  detail text,
  created_at timestamptz default now() not null
);

create index if not exists idx_audit_logs_user_id on public.audit_logs(user_id);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES — STRICT MULTI-TENANT ISOLATION
-- ==============================================================================

alter table public.user_memories enable row level security;
alter table public.user_preferences enable row level security;
alter table public.conversation_summaries enable row level security;
alter table public.knowledge_documents enable row level security;
alter table public.behavioral_configs enable row level security;
alter table public.audit_logs enable row level security;

-- user_memories
create policy "Users view own memories" on public.user_memories for select using (auth.uid() = user_id);
create policy "Users insert own memories" on public.user_memories for insert with check (auth.uid() = user_id);
create policy "Users update own memories" on public.user_memories for update using (auth.uid() = user_id);
create policy "Users delete own memories" on public.user_memories for delete using (auth.uid() = user_id);

-- user_preferences
create policy "Users view own preferences" on public.user_preferences for select using (auth.uid() = user_id);
create policy "Users upsert own preferences" on public.user_preferences for insert with check (auth.uid() = user_id);
create policy "Users update own preferences" on public.user_preferences for update using (auth.uid() = user_id);

-- conversation_summaries
create policy "Users view own summaries" on public.conversation_summaries for select using (auth.uid() = user_id);
create policy "Users insert own summaries" on public.conversation_summaries for insert with check (auth.uid() = user_id);
create policy "Users update own summaries" on public.conversation_summaries for update using (auth.uid() = user_id);
create policy "Users delete own summaries" on public.conversation_summaries for delete using (auth.uid() = user_id);

-- knowledge_documents
create policy "Users view own knowledge" on public.knowledge_documents for select using (auth.uid() = user_id);
create policy "Users insert own knowledge" on public.knowledge_documents for insert with check (auth.uid() = user_id);
create policy "Users delete own knowledge" on public.knowledge_documents for delete using (auth.uid() = user_id);

-- behavioral_configs
create policy "Users view own behavioral configs" on public.behavioral_configs for select using (auth.uid() = user_id);
create policy "Users insert own behavioral configs" on public.behavioral_configs for insert with check (auth.uid() = user_id);
create policy "Users update own behavioral configs" on public.behavioral_configs for update using (auth.uid() = user_id);
create policy "Users delete own behavioral configs" on public.behavioral_configs for delete using (auth.uid() = user_id);

-- audit_logs
create policy "Users view own audit logs" on public.audit_logs for select using (auth.uid() = user_id);
create policy "Users insert own audit logs" on public.audit_logs for insert with check (auth.uid() = user_id);
