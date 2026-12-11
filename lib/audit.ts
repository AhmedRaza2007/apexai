// Privacy-Safe Server Audit Logging Utility
// Never logs API keys, passwords, or full raw user prompts.

import { createClient } from '@/lib/supabase/server';

export type AuditAction =
  | 'chat_inference'
  | 'tool_generation'
  | 'knowledge_extract'
  | 'web_search'
  | 'memory_update'
  | 'training_config_update'
  | 'image_generation'
  | 'audio_transcribe'
  | 'audio_speak'
  | 'security_block';

export interface AuditEvent {
  id: string;
  userId: string;
  action: AuditAction;
  model?: string;
  provider?: string;
  status: 'success' | 'fallback' | 'error' | 'blocked';
  latencyMs?: number;
  tokensEstimated?: number;
  detail?: string;
  createdAt: string;
}

const recentAuditBuffer: AuditEvent[] = [];

export async function recordAuditLog(event: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<void> {
  const entry: AuditEvent = {
    ...event,
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };

  recentAuditBuffer.unshift(entry);
  if (recentAuditBuffer.length > 200) {
    recentAuditBuffer.length = 200;
  }

  // Persist asynchronously to Supabase audit_logs when configured & authenticated user exists
  if (event.userId && event.userId !== 'guest' && !event.userId.startsWith('anonymous')) {
    try {
      const supabase = await createClient();
      await supabase.from('audit_logs').insert({
        user_id: event.userId,
        action: entry.action,
        model: entry.model || null,
        provider: entry.provider || null,
        status: entry.status,
        latency_ms: entry.latencyMs || null,
        tokens_estimated: entry.tokensEstimated || null,
        detail: entry.detail ? entry.detail.slice(0, 300) : null,
      });
    } catch {
      // Non-blocking: table may not be migrated yet or running in local mode
    }
  }
}

export function getRecentAuditLogs(userId?: string): AuditEvent[] {
  if (!userId) return recentAuditBuffer.slice(0, 50);
  return recentAuditBuffer.filter((e) => e.userId === userId).slice(0, 50);
}
