import { NextRequest, NextResponse } from 'next/server';
import {
  VideoGenerationParams,
  VideoProject,
  calculateVideoCreditCost,
  enhanceVideoPrompt,
} from '@/lib/ai/video';
import { checkRateLimit, sanitizeText } from '@/lib/security';
import { requireAuthIfConfigured } from '@/lib/supabase/server';
import { recordAuditLog } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthIfConfigured();
    if (!auth.authorized) {
      return auth.response;
    }

    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous';
    const rlKey = auth.isLocalMode ? `video-${ip}` : `video-${auth.userId}`;
    const rateLimit = checkRateLimit(rlKey, 10, 60000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Video generation rate limit reached. Please wait ${rateLimit.resetInSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as VideoGenerationParams | null;
    if (!body || !body.prompt?.trim()) {
      return NextResponse.json({ error: 'Video generation prompt is required.' }, { status: 400 });
    }

    const falKey = process.env.FAL_KEY?.trim();
    if (!falKey) {
      return NextResponse.json(
        {
          error:
            'Real AI video generation requires FAL_KEY configured on the server. Sample placeholder videos are disabled for integrity.',
          requiresConfiguration: true,
        },
        { status: 503 }
      );
    }

    const {
      mode = 'text_to_video',
      prompt,
      sourceImageUrl,
      style = 'cinematic',
      aspectRatio = '16:9',
      duration = 5,
      resolution = '720p',
    } = body;

    const cleanPrompt = sanitizeText(prompt, 1000);
    const creditsNeeded = calculateVideoCreditCost(duration, resolution);
    const enhancedPrompt = enhanceVideoPrompt(cleanPrompt, style);
    const t0 = Date.now();

    const endpoint =
      mode === 'image_to_video' && sourceImageUrl
        ? 'https://queue.fal.run/fal-ai/fast-svd/image-to-video'
        : 'https://queue.fal.run/fal-ai/fast-svd/text-to-video';

    const falRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        prompt: enhancedPrompt,
        image_url: mode === 'image_to_video' ? sourceImageUrl : undefined,
        aspect_ratio: aspectRatio,
        duration,
      }),
    });

    if (!falRes.ok) {
      const errBody = await falRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: errBody?.detail || errBody?.error || `fal.ai returned HTTP ${falRes.status}` },
        { status: falRes.status >= 400 && falRes.status < 600 ? falRes.status : 502 }
      );
    }

    const falData = await falRes.json();
    const generatedVideoUrl = falData?.video?.url;
    if (typeof generatedVideoUrl !== 'string' || !generatedVideoUrl.startsWith('http')) {
      return NextResponse.json(
        {
          error:
            'fal.ai queued the job or returned no immediate video URL. Asynchronous webhook polling is not yet configured for this model.',
        },
        { status: 502 }
      );
    }

    await recordAuditLog({
      userId: auth.userId,
      action: 'tool_generation',
      model: 'fal-ai/fast-svd',
      provider: 'fal_ai',
      status: 'success',
      latencyMs: Date.now() - t0,
    });

    const projectId = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const project: VideoProject = {
      id: projectId,
      title: cleanPrompt.slice(0, 36) + (cleanPrompt.length > 36 ? '...' : ''),
      mode,
      prompt: cleanPrompt,
      enhancedPrompt,
      videoUrl: generatedVideoUrl,
      thumbnailUrl: sourceImageUrl,
      style,
      aspectRatio,
      duration,
      resolution,
      creditsUsed: creditsNeeded,
      provider: 'fal_ai',
      createdAt: new Date().toISOString(),
      status: 'completed',
    };

    return NextResponse.json({
      success: true,
      project,
      creditsDeducted: creditsNeeded,
    });
  } catch (error) {
    console.error('Video generation error:', error);
    return NextResponse.json({ error: 'Video generation failed.' }, { status: 500 });
  }
}
