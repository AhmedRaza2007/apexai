import { NextRequest, NextResponse } from 'next/server';
import { searchWebIntelligence } from '@/lib/ai/web-search';
import { checkRateLimit, sanitizeText } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';
import { requireAuthIfConfigured } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthIfConfigured();
    if (!auth.authorized) {
      return auth.response;
    }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous';
    const rlKey = auth.isLocalMode ? `web-search-${ip}` : `web-search-${auth.userId}`;
    const rl = checkRateLimit(rlKey, 25, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `Search rate limit exceeded. Wait ${rl.resetInSec}s.` }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const query = sanitizeText(body?.query || '', 250);
    if (!query) {
      return NextResponse.json({ error: 'Search query is required.' }, { status: 400 });
    }

    const t0 = Date.now();
    const research = await searchWebIntelligence(query);

    await recordAuditLog({
      userId: auth.userId,
      action: 'web_search',
      status: research.sourceStatus === 'live' ? 'success' : 'error',
      latencyMs: Date.now() - t0,
      detail: `${research.results.length} sources (${research.sourceStatus})`,
    });

    return NextResponse.json({
      success: research.sourceStatus === 'live',
      ...research,
    });
  } catch (err) {
    console.error('Web search route error:', err);
    return NextResponse.json({ error: 'Web research failed.' }, { status: 500 });
  }
}
