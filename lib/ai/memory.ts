// ApexAI Advanced Conversation Memory & Context Compaction System (Phase 4)
// Strictly isolates memories by userScopeKey; prevents saving sensitive credentials; compacts long chats.

import { containsSensitiveSecret, sanitizeText } from '@/lib/security';

export type MemoryCategory = 'general' | 'preference' | 'business' | 'project' | 'coding';

export interface UserMemoryRecord {
  id: string;
  userId: string;
  conversationId?: string | null;
  category: MemoryCategory;
  content: string;
  approved: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreferences {
  preferredLanguage: 'auto' | 'english' | 'roman_urdu' | 'urdu' | 'hindi';
  responseMode: 'short' | 'balanced' | 'detailed';
  defaultModel: string;
  theme: 'dark' | 'light';
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  preferredLanguage: 'auto',
  responseMode: 'balanced',
  defaultModel: 'gemini-2.0-flash',
  theme: 'dark',
};

const STORAGE_MEMORIES_PREFIX = 'apexai_memories_v2_';
const STORAGE_PREFS_PREFIX = 'apexai_prefs_v2_';
const STORAGE_SUMMARY_PREFIX = 'apexai_conv_summary_v2_';

// ----------------------------------------------------------------------------
// Client Storage (Strictly scoped by userId to prevent cross-user leakage)
// ----------------------------------------------------------------------------

function sanitizeScope(userId?: string | null): string {
  const clean = (userId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean || 'guest';
}

export function getScopedMemories(userId?: string | null): UserMemoryRecord[] {
  if (typeof window === 'undefined') return [];
  const scope = sanitizeScope(userId);
  try {
    const raw = localStorage.getItem(`${STORAGE_MEMORIES_PREFIX}${scope}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as UserMemoryRecord[];
    // Double-check strict user isolation
    return parsed.filter((m) => m.userId === scope && m.approved !== false);
  } catch {
    return [];
  }
}

export function saveScopedMemory(
  userId: string | null | undefined,
  content: string,
  category: MemoryCategory = 'general',
  conversationId?: string | null
): { success: boolean; memory?: UserMemoryRecord; error?: string } {
  const clean = sanitizeText(content, 500);
  if (!clean) return { success: false, error: 'Memory content cannot be empty.' };
  if (containsSensitiveSecret(clean)) {
    return {
      success: false,
      error: 'Sensitive credentials (API keys, passwords, JWTs, or private keys) cannot be stored in long-term memory.',
    };
  }

  const scope = sanitizeScope(userId);
  const existing = getScopedMemories(scope);

  // Avoid duplicates
  const dup = existing.find((m) => m.content.toLowerCase() === clean.toLowerCase());
  if (dup) return { success: true, memory: dup };

  const now = new Date().toISOString();
  const record: UserMemoryRecord = {
    id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: scope,
    conversationId: conversationId || null,
    category,
    content: clean,
    approved: true,
    createdAt: now,
    updatedAt: now,
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`${STORAGE_MEMORIES_PREFIX}${scope}`, JSON.stringify([record, ...existing].slice(0, 100)));
    } catch {
      return { success: false, error: 'Failed writing memory to local storage.' };
    }
  }

  return { success: true, memory: record };
}

export function updateScopedMemory(
  userId: string | null | undefined,
  memoryId: string,
  content: string,
  category?: MemoryCategory
): { success: boolean; error?: string } {
  const clean = sanitizeText(content, 500);
  if (!clean) return { success: false, error: 'Memory content cannot be empty.' };
  if (containsSensitiveSecret(clean)) {
    return { success: false, error: 'Sensitive credentials cannot be stored in memory.' };
  }

  const scope = sanitizeScope(userId);
  const existing = getScopedMemories(scope);
  const updated = existing.map((m) =>
    m.id === memoryId && m.userId === scope
      ? { ...m, content: clean, category: category || m.category, updatedAt: new Date().toISOString() }
      : m
  );

  if (typeof window !== 'undefined') {
    localStorage.setItem(`${STORAGE_MEMORIES_PREFIX}${scope}`, JSON.stringify(updated));
  }
  return { success: true };
}

export function deleteScopedMemory(userId: string | null | undefined, memoryId: string): void {
  if (typeof window === 'undefined') return;
  const scope = sanitizeScope(userId);
  const existing = getScopedMemories(scope);
  const filtered = existing.filter((m) => !(m.id === memoryId && m.userId === scope));
  localStorage.setItem(`${STORAGE_MEMORIES_PREFIX}${scope}`, JSON.stringify(filtered));
}

export function getScopedPreferences(userId?: string | null): UserPreferences {
  if (typeof window === 'undefined') return DEFAULT_USER_PREFERENCES;
  const scope = sanitizeScope(userId);
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFS_PREFIX}${scope}`);
    if (raw) {
      return { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {}
  return DEFAULT_USER_PREFERENCES;
}

export function saveScopedPreferences(userId: string | null | undefined, prefs: Partial<UserPreferences>): UserPreferences {
  const scope = sanitizeScope(userId);
  const merged = { ...getScopedPreferences(scope), ...prefs };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(`${STORAGE_PREFS_PREFIX}${scope}`, JSON.stringify(merged));
    } catch {}
  }
  return merged;
}

export function getConversationSummary(userId: string | null | undefined, conversationId: string): string {
  if (typeof window === 'undefined' || !conversationId) return '';
  const scope = sanitizeScope(userId);
  try {
    return localStorage.getItem(`${STORAGE_SUMMARY_PREFIX}${scope}_${conversationId}`) || '';
  } catch {
    return '';
  }
}

export function saveConversationSummary(
  userId: string | null | undefined,
  conversationId: string,
  summary: string
): void {
  if (typeof window === 'undefined' || !conversationId) return;
  const scope = sanitizeScope(userId);
  try {
    localStorage.setItem(`${STORAGE_SUMMARY_PREFIX}${scope}_${conversationId}`, summary.slice(0, 2000));
  } catch {}
}

// ----------------------------------------------------------------------------
// Memory Retrieval & Context Window Compaction
// ----------------------------------------------------------------------------

export function retrieveRelevantMemories(
  query: string,
  memories: UserMemoryRecord[],
  userId?: string | null,
  maxResults: number = 5
): UserMemoryRecord[] {
  const scope = sanitizeScope(userId);
  const safeMemories = memories.filter(
    (m) => m.approved && (!userId || m.userId === scope) && !containsSensitiveSecret(m.content)
  );

  if (safeMemories.length === 0) return [];

  const terms = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2);

  const scored = safeMemories.map((mem) => {
    const lower = mem.content.toLowerCase();
    let score = mem.category === 'preference' ? 2 : 0.5;
    for (const term of terms) {
      if (lower.includes(term)) score += 3;
    }
    return { mem, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map((s) => s.mem);
}

// Compacts older conversation turns into a crisp summary while preserving recent N turns
export function compactConversationMessages<T extends { role: string; content: string }>(
  messages: T[],
  existingSummary: string = '',
  keepRecentCount: number = 8
): { summary: string; recentMessages: T[] } {
  if (messages.length <= keepRecentCount) {
    return {
      summary: existingSummary,
      recentMessages: messages,
    };
  }

  const older = messages.slice(0, messages.length - keepRecentCount);
  const recentMessages = messages.slice(messages.length - keepRecentCount);

  const digestLines: string[] = [];
  if (existingSummary.trim()) {
    digestLines.push(existingSummary.trim());
  }

  const userTurns = older.filter((m) => m.role === 'user').slice(-4);
  for (const turn of userTurns) {
    const clean = turn.content.replace(/\s+/g, ' ').trim().slice(0, 140);
    if (clean) digestLines.push(`- User discussed: "${clean}${turn.content.length > 140 ? '...' : ''}"`);
  }

  const assistantTurns = older.filter((m) => m.role === 'assistant').slice(-2);
  for (const turn of assistantTurns) {
    const clean = turn.content.replace(/[#*`\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (clean) digestLines.push(`- Assistant covered: "${clean}${turn.content.length > 140 ? '...' : ''}"`);
  }

  return {
    summary: digestLines.join('\n').slice(0, 1500),
    recentMessages,
  };
}

// Detect explicit user statements worth proposing as a saved memory (requires user approval)
export function detectMemoryCandidate(userMessage: string): { content: string; category: MemoryCategory } | null {
  const trimmed = (userMessage || '').trim();
  if (trimmed.length < 10 || trimmed.length > 350 || containsSensitiveSecret(trimmed)) {
    return null;
  }

  const rememberMatch = trimmed.match(
    /^(?:please\s+)?(?:remember\s+that|note\s+that|keep\s+in\s+mind\s+that|yaad\s+rakhna(?:\s+ke)?|yad\s+rakhna(?:\s+ke)?)\s+(.+)$/i
  );
  if (rememberMatch?.[1]) {
    return { content: rememberMatch[1].trim(), category: 'general' };
  }

  if (/\b(i\s+prefer|always\s+respond|reply\s+in|hamesha|mujhe\s+short|always\s+use)\b/i.test(trimmed)) {
    return { content: trimmed, category: 'preference' };
  }

  if (/\b(my\s+(?:company|business|startup|app|project)\s+is|mera\s+(?:business|startup|project))\b/i.test(trimmed)) {
    return { content: trimmed, category: 'business' };
  }

  return null;
}
