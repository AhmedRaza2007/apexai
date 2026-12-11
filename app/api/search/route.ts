import { NextRequest, NextResponse } from 'next/server';
import { searchWebIntelligence } from '@/lib/ai/web-search';
import { checkRateLimit, sanitizeText } from '@/lib/security';
import { recordAuditLog } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous';
    const rl = checkRateLimit(`web-search-${ip}`, 25, 60000);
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
      userId: 'web-research',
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
