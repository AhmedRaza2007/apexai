import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, sanitizeText } from '@/lib/security';
import { isOpenAIConfigured } from '@/lib/ai/providers';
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
    const rlKey = auth.isLocalMode ? `audio-speak-${ip}` : `audio-speak-${auth.userId}`;
    const rateLimit = checkRateLimit(rlKey, 20, 60000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Speech synthesis limit reached. Please wait ${rateLimit.resetInSec}s.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !body.text?.trim()) {
      return NextResponse.json({ error: 'Text prompt is required for speech synthesis.' }, { status: 400 });
    }

    if (!isOpenAIConfigured()) {
      return NextResponse.json(
        {
          error:
            'Neural MP3 TTS generation requires OPENAI_API_KEY configured on the server. Use the in-browser Listen button in Chat for zero-key speech playback.',
          requiresConfiguration: true,
        },
        { status: 503 }
      );
    }

    const { text, voice = 'onyx', speed = 1.0 } = body;
    const cleanText = sanitizeText(text, 2000);
    const t0 = Date.now();

    const ttsRes = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: 'tts-1',
        input: cleanText,
        voice,
        speed: Math.min(2.0, Math.max(0.5, Number(speed) || 1.0)),
      }),
    });

    if (!ttsRes.ok) {
      const errBody = await ttsRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: errBody?.error?.message || `OpenAI TTS returned HTTP ${ttsRes.status}` },
        { status: ttsRes.status }
      );
    }

    await recordAuditLog({
      userId: auth.userId,
      action: 'audio_speak',
      model: 'tts-1',
      provider: 'openai',
      status: 'success',
      latencyMs: Date.now() - t0,
    });

    const audioBuffer = await ttsRes.arrayBuffer();
    return new Response(audioBuffer, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error('Speech synthesis error:', error);
    return NextResponse.json({ error: 'Speech synthesis failed.' }, { status: 500 });
  }
}
