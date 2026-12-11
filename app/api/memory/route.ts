import { NextRequest, NextResponse } from 'next/server';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import { containsSensitiveSecret, sanitizeText } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getAuthenticatedUserId(): Promise<{ userId: string | null; supabase: Awaited<ReturnType<typeof createClient>> | null }> {
  if (!isSupabaseConfigured()) {
    return { userId: null, supabase: null };
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return { userId: user?.id || null, supabase };
  } catch {
    return { userId: null, supabase: null };
  }
}

export async function GET() {
  try {
    const { userId, supabase } = await getAuthenticatedUserId();
    if (!userId || !supabase) {
      return NextResponse.json({
        authenticated: false,
        storage: 'client-scoped',
        memories: [],
        preferences: null,
      });
    }

    const [memRes, prefRes] = await Promise.all([
      supabase
        .from('user_memories')
        .select('id, user_id, conversation_id, category, content, approved, created_at, updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId)
        .single(),
    ]);

    return NextResponse.json({
      authenticated: true,
      storage: 'supabase-rls',
      memories: memRes.data || [],
      preferences: prefRes.data || null,
    });
  } catch (err) {
    console.error('Memory GET error:', err);
    return NextResponse.json({ error: 'Failed to retrieve memories.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const { userId, supabase } = await getAuthenticatedUserId();

    if (body.type === 'preferences') {
      const { preferredLanguage = 'auto', responseMode = 'balanced', defaultModel = 'gemini-2.0-flash', theme = 'dark' } = body;
      if (userId && supabase) {
        const { error } = await supabase.from('user_preferences').upsert({
          user_id: userId,
          preferred_language: sanitizeText(String(preferredLanguage), 30),
          response_mode: ['short', 'balanced', 'detailed'].includes(responseMode) ? responseMode : 'balanced',
          default_model: sanitizeText(String(defaultModel), 80),
          theme: theme === 'light' ? 'light' : 'dark',
          updated_at: new Date().toISOString(),
        });
        if (error) {
          return NextResponse.json({ error: error.message }, { status: 500 });
        }
      }
      return NextResponse.json({ success: true });
    }

    const content = sanitizeText(body.content || '', 500);
    if (!content) {
      return NextResponse.json({ error: 'Memory content cannot be empty.' }, { status: 400 });
    }

    if (containsSensitiveSecret(content)) {
      await recordAuditLog({
        userId: userId || 'guest',
        action: 'security_block',
        status: 'blocked',
        detail: 'Blocked attempt to store credential/secret in memory',
      });
      return NextResponse.json(
        { error: 'Sensitive credentials (API keys, passwords, or tokens) cannot be stored in long-term memory.' },
        { status: 400 }
      );
    }

    const validCategories = ['general', 'preference', 'business', 'project', 'coding'];
    const category = validCategories.includes(body.category) ? body.category : 'general';

    if (!userId || !supabase) {
      return NextResponse.json({
        success: true,
        storage: 'client-scoped',
        message: 'Validated for local scoped storage (no Supabase session active).',
      });
    }

    const { data, error } = await supabase
      .from('user_memories')
      .insert({
        user_id: userId,
        conversation_id: body.conversationId || null,
        category,
        content,
        approved: true,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await recordAuditLog({
      userId,
      action: 'memory_update',
      status: 'success',
      detail: `Saved ${category} memory`,
    });

    return NextResponse.json({ success: true, memory: data });
  } catch (err) {
    console.error('Memory POST error:', err);
    return NextResponse.json({ error: 'Failed to save memory.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || !body.id) {
      return NextResponse.json({ error: 'Missing memory id.' }, { status: 400 });
    }

    const content = sanitizeText(body.content || '', 500);
    if (!content || containsSensitiveSecret(content)) {
      return NextResponse.json({ error: 'Invalid or sensitive memory content.' }, { status: 400 });
    }

    const { userId, supabase } = await getAuthenticatedUserId();
    if (!userId || !supabase) {
      return NextResponse.json({ success: true, storage: 'client-scoped' });
    }

    const { error } = await supabase
      .from('user_memories')
      .update({
        content,
        category: body.category || 'general',
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.id)
      .eq('user_id', userId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Memory PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update memory.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const clearAll = searchParams.get('all') === 'true';

    const { userId, supabase } = await getAuthenticatedUserId();
    if (!userId || !supabase) {
      return NextResponse.json({ success: true, storage: 'client-scoped' });
    }

    if (clearAll) {
      await supabase.from('user_memories').delete().eq('user_id', userId);
      return NextResponse.json({ success: true });
    }

    if (!id) {
      return NextResponse.json({ error: 'Missing id parameter.' }, { status: 400 });
    }

    await supabase.from('user_memories').delete().eq('id', id).eq('user_id', userId);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Memory DELETE error:', err);
    return NextResponse.json({ error: 'Failed to delete memory.' }, { status: 500 });
  }
}
