import { NextRequest, NextResponse } from 'next/server';
import { isOpenAIConfigured } from '@/lib/ai/providers';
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
    const rlKey = auth.isLocalMode ? `image-gen-${ip}` : `image-gen-${auth.userId}`;
    const rl = checkRateLimit(rlKey, 10, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `Image generation rate limit reached. Wait ${rl.resetInSec}s.` }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const prompt = sanitizeText(body?.prompt || '', 1000);
    const size = ['1024x1024', '1792x1024', '1024x1792'].includes(body?.size) ? body.size : '1024x1024';

    if (!prompt) {
      return NextResponse.json({ error: 'Image prompt is required.' }, { status: 400 });
    }

    if (!isOpenAIConfigured()) {
      return NextResponse.json(
        {
          error:
            'Image generation requires OPENAI_API_KEY configured on the server (for DALL-E 3). No image provider is currently active.',
          requiresConfiguration: true,
        },
        { status: 503 }
      );
    }

    const t0 = Date.now();
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: 'dall-e-3',
        prompt,
        n: 1,
        size,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData?.error?.message || `OpenAI Image API returned ${res.status}`;
      return NextResponse.json({ error: msg }, { status: res.status });
    }

    const data = await res.json();
    const image = data?.data?.[0];

    if (!image?.url) {
      return NextResponse.json({ error: 'No image URL was returned by the provider.' }, { status: 502 });
    }

    await recordAuditLog({
      userId: auth.userId,
      action: 'image_generation',
      model: 'dall-e-3',
      provider: 'openai',
      status: 'success',
      latencyMs: Date.now() - t0,
    });

    return NextResponse.json({
      success: true,
      url: image.url,
      revisedPrompt: image.revised_prompt || prompt,
      modelUsed: 'dall-e-3',
    });
  } catch (err) {
    console.error('Image generation error:', err);
    return NextResponse.json({ error: 'Failed to generate image.' }, { status: 500 });
  }
}
