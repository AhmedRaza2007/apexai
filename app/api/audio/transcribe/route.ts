import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/security';
import { AudioTranscriptResult } from '@/lib/ai/audio';
import { dispatchInferenceOnce, getRecommendedAvailableModelId, isOpenAIConfigured } from '@/lib/ai/providers';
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
    const rlKey = auth.isLocalMode ? `audio-transcribe-${ip}` : `audio-transcribe-${auth.userId}`;
    const rateLimit = checkRateLimit(rlKey, 15, 60000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: `Transcription rate limit reached. Please wait ${rateLimit.resetInSec}s.` },
        { status: 429 }
      );
    }

    const formData = await req.formData().catch(() => null);
    const audioFile = formData?.get('file') as File | null;
    const language = (formData?.get('language') as string) || '';
    const fileName = audioFile?.name || 'recording.mp3';

    if (!audioFile) {
      return NextResponse.json({ error: 'Please upload an audio file to transcribe.' }, { status: 400 });
    }

    if (audioFile.size > 25 * 1024 * 1024) {
      return NextResponse.json({ error: 'Audio file exceeds OpenAI Whisper 25 MB limit.' }, { status: 400 });
    }

    if (!isOpenAIConfigured()) {
      return NextResponse.json(
        {
          error:
            'Audio file transcription via Whisper requires OPENAI_API_KEY configured on the server. For zero-key voice input, use live microphone dictation in Chat or Voice Studio.',
          requiresConfiguration: true,
        },
        { status: 503 }
      );
    }

    const t0 = Date.now();
    const whisperBody = new FormData();
    whisperBody.append('file', audioFile);
    whisperBody.append('model', 'whisper-1');
    if (language && language !== 'auto') {
      whisperBody.append('language', language);
    }

    const whisperRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
      },
      signal: AbortSignal.timeout(45000),
      body: whisperBody,
    });

    if (!whisperRes.ok) {
      const errBody = await whisperRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: errBody?.error?.message || `Whisper API returned HTTP ${whisperRes.status}` },
        { status: whisperRes.status }
      );
    }

    const data = await whisperRes.json();
    const rawTranscript = (data.text || '').trim();
    if (!rawTranscript) {
      return NextResponse.json({ error: 'Whisper returned an empty transcript.' }, { status: 422 });
    }

    // Generate concise summary + action items from the real transcript
    let summary = rawTranscript.slice(0, 280);
    let actionItems: string[] = [];

    try {
      const modelId = getRecommendedAvailableModelId();
      const analysisPrompt = `Analyze this real audio transcript and return valid JSON ONLY with keys "summary" (2 concise sentences) and "actionItems" (array of up to 5 actionable items, empty array if none):\n\n${rawTranscript.slice(0, 8000)}`;
      const llmRes = await dispatchInferenceOnce(
        [{ role: 'user', content: analysisPrompt }],
        modelId,
        'You extract factual summaries and action items from transcripts. Return raw JSON only.'
      );
      const jsonMatch = llmRes.text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (typeof parsed.summary === 'string' && parsed.summary.trim()) summary = parsed.summary.trim();
        if (Array.isArray(parsed.actionItems)) actionItems = parsed.actionItems.map(String);
      }
    } catch {
      // Non-fatal: return raw transcript even if summary extraction fails
    }

    await recordAuditLog({
      userId: auth.userId,
      action: 'audio_transcribe',
      model: 'whisper-1',
      provider: 'openai',
      status: 'success',
      latencyMs: Date.now() - t0,
    });

    const result: AudioTranscriptResult = {
      id: `trx-${Date.now()}`,
      fileName,
      durationSeconds: Math.max(1, Math.round(rawTranscript.split(/\s+/).length / 2.5)),
      transcript: rawTranscript,
      summary,
      actionItems,
      speakersCount: 1,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error('Audio transcription error:', error);
    return NextResponse.json({ error: 'Failed to transcribe audio.' }, { status: 500 });
  }
}
