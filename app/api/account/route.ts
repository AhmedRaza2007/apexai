import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient, requireAuthIfConfigured } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const USER_TABLES = [
  'messages',
  'conversation_summaries',
  'conversations',
  'user_memories',
  'user_preferences',
  'knowledge_documents',
  'behavioral_configs',
  'saved_content',
  'automations',
  'payment_events',
  'subscriptions',
  'audit_logs',
] as const;

export async function GET() {
  const auth = await requireAuthIfConfigured();
  if (!auth.authorized) {
    return auth.response;
  }

  if (auth.isLocalMode || !auth.supabase) {
    return NextResponse.json({
      exportedAt: new Date().toISOString(),
      storageMode: 'local-browser',
      userId: auth.userId,
      note: 'Running in local browser mode without Supabase; conversations and memories reside in your browser localStorage.',
    });
  }

  const exportBundle: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    userId: auth.userId,
    email: auth.userEmail,
  };

  try {
    const { data: profile } = await auth.supabase
      .from('profiles')
      .select('*')
      .eq('id', auth.userId)
      .single();
    exportBundle.profile = profile || null;
  } catch {
    exportBundle.profile = null;
  }

  for (const table of USER_TABLES) {
    try {
      const { data } = await auth.supabase.from(table).select('*').eq('user_id', auth.userId);
      exportBundle[table] = data || [];
    } catch {
      exportBundle[table] = [];
    }
  }

  return new Response(JSON.stringify(exportBundle, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="apexai-account-export.json"',
    },
  });
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthIfConfigured();
    if (!auth.authorized) {
      return auth.response;
    }

    const body = await req.json().catch(() => null);
    if (!body || body.confirm !== 'DELETE_MY_ACCOUNT') {
      return NextResponse.json(
        { error: 'Confirmation required. Send { "confirm": "DELETE_MY_ACCOUNT" } to proceed.' },
        { status: 400 }
      );
    }

    if (auth.isLocalMode || !auth.supabase) {
      return NextResponse.json({
        success: true,
        storageMode: 'local-browser',
        accountDeletedFromAuth: false,
        purgedTables: [],
        message: 'Local mode confirmed. Clear browser localStorage on sign-out to remove local data.',
      });
    }

    const purgedTables: string[] = [];
    const adminClient = createServiceRoleClient();
    const deleteClient = adminClient || auth.supabase;

    for (const table of USER_TABLES) {
      try {
        const { error } = await deleteClient.from(table).delete().eq('user_id', auth.userId);
        if (!error) purgedTables.push(table);
      } catch {
        // Table may not be migrated yet
      }
    }

    try {
      await deleteClient.from('profiles').delete().eq('id', auth.userId);
      purgedTables.push('profiles');
    } catch {}

    let accountDeletedFromAuth = false;
    if (adminClient) {
      const { error: adminErr } = await adminClient.auth.admin.deleteUser(auth.userId);
      if (!adminErr) {
        accountDeletedFromAuth = true;
      }
    }

    try {
      await auth.supabase.auth.signOut();
    } catch {}

    return NextResponse.json({
      success: true,
      accountDeletedFromAuth,
      purgedTables,
      message: accountDeletedFromAuth
        ? 'Your ApexAI account and associated server records have been permanently deleted.'
        : 'All user data rows were purged; removing the underlying Supabase Auth login requires SUPABASE_SERVICE_ROLE_KEY configured on the server.',
    });
  } catch (err) {
    console.error('Account deletion error:', err);
    return NextResponse.json({ error: 'Failed to process account deletion.' }, { status: 500 });
  }
}
