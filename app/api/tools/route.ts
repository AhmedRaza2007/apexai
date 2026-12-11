import { NextRequest, NextResponse } from 'next/server';
import { formatAIError } from '@/lib/ai/client';
import { buildToolPrompt, SYSTEM_PROMPTS, ToolType } from '@/lib/ai/prompts';
import { createClient } from '@/lib/supabase/server';
import { checkRateLimit, sanitizeText } from '@/lib/security';
import {
  dispatchInferenceOnce,
  estimateTokenCount,
  getRecommendedAvailableModelId,
  isAnyExternalLLMConfigured,
} from '@/lib/ai/providers';
import { recordAuditLog } from '@/lib/audit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    configured: isAnyExternalLLMConfigured(),
    model: getRecommendedAvailableModelId(),
    status: isAnyExternalLLMConfigured() ? 'ready' : 'fallback_only',
  });
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous-client';
    const rateLimit = checkRateLimit(`tools-${ip}`, 45, 60000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Rate limit reached. Please wait ${rateLimit.resetInSec} seconds before generating more business assets.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }

    const { toolType, inputData, title, saveToLibrary = false, model } = body;

    const validTools: ToolType[] = ['email', 'social', 'product', 'summarize', 'brainstorm'];
    if (!toolType || !validTools.includes(toolType as ToolType)) {
      return NextResponse.json(
        { error: `Invalid or missing toolType. Must be one of: ${validTools.join(', ')}` },
        { status: 400 }
      );
    }

    if (!inputData || typeof inputData !== 'object') {
      return NextResponse.json(
        { error: 'Missing required inputData object for this tool generator.' },
        { status: 400 }
      );
    }

    if (toolType === 'summarize') {
      const text = inputData.textToSummarize;
      if (!text || typeof text !== 'string' || text.trim().length === 0) {
        return NextResponse.json({ error: 'Please provide document text to summarize.' }, { status: 400 });
      }
      if (text.length > 50000) {
        return NextResponse.json(
          { error: 'Input text exceeds maximum document size (50,000 characters).' },
          { status: 400 }
        );
      }
    }

    const systemPrompt = SYSTEM_PROMPTS[toolType as ToolType] || SYSTEM_PROMPTS.chat;
    const userPrompt = buildToolPrompt(toolType as ToolType, inputData);
    const requestedModel = typeof model === 'string' && model ? model : getRecommendedAvailableModelId();

    const inference = await dispatchInferenceOnce(
      [{ role: 'user', content: userPrompt }],
      requestedModel,
      systemPrompt,
      req.signal
    );

    let userId = 'guest';
    let savedRecord = null;
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        userId = user.id;
        if (saveToLibrary) {
          const cleanTitle = sanitizeText(title || `${toolType.toUpperCase()} Draft`, 120);
          const { data, error } = await supabase
            .from('saved_content')
            .insert({
              user_id: user.id,
              title: cleanTitle,
              tool_type: toolType,
              input_params: inputData,
              generated_content: inference.text,
              tags: [toolType, 'ai-generated'],
            })
            .select()
            .single();

          if (!error) savedRecord = data;
        }
      }
    } catch {
      // Guest/local mode
    }

    await recordAuditLog({
      userId,
      action: 'tool_generation',
      model: inference.modelUsed,
      provider: inference.providerUsed,
      status: inference.fallbackTriggered ? 'fallback' : 'success',
      latencyMs: inference.latencyMs,
      tokensEstimated: estimateTokenCount(userPrompt + inference.text),
    });

    return NextResponse.json({
      success: true,
      content: inference.text,
      modelUsed: inference.modelUsed,
      providerName: inference.providerName,
      isRealLLM: inference.isRealLLM,
      fallbackTriggered: inference.fallbackTriggered,
      savedRecord,
    });
  } catch (error: unknown) {
    console.error('Tools API Error:', error);
    const { status, message, isConfigError } = formatAIError(error);
    return NextResponse.json({ error: message, isConfigError }, { status });
  }
}
