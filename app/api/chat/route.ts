import { NextRequest, NextResponse } from 'next/server';
import { formatAIError } from '@/lib/ai/client';
import { SYSTEM_PROMPTS } from '@/lib/ai/prompts';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server';
import {
  checkRateLimit,
  detectPromptInjection,
  neutralizeUntrustedContext,
  sanitizeText,
  validateUploadedFileMeta,
} from '@/lib/security';
import {
  ChatMessagePayload,
  estimateTokenCount,
  getModelDescriptor,
  getRecommendedAvailableModelId,
  isAnyExternalLLMConfigured,
} from '@/lib/ai/providers';
import { executeIntelligenceTurn } from '@/lib/ai/engine';
import { searchWebIntelligence, WebSearchResult } from '@/lib/ai/web-search';
import {
  buildIntelligentSystemPrompt,
  detectLanguageAndIntent,
} from '@/lib/ai/conversation-intelligence';
import {
  getBehavioralConfig,
  hydrateBehavioralConfig,
  type BehavioralExample,
} from '@/lib/ai/behavioral-config';
import {
  compactConversationMessages,
  retrieveRelevantMemories,
  UserMemoryRecord,
} from '@/lib/ai/memory';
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
  const startedAt = Date.now();
  try {
    // 1. Rate Limiting
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous-client';
    const rateLimit = checkRateLimit(`chat-${ip}`, 60, 60000);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: `Rate limit reached. Please wait ${rateLimit.resetInSec} seconds before sending another message.`,
        },
        { status: 429 }
      );
    }

    // 2. Payload Validation
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request: Request body must be valid JSON.' }, { status: 400 });
    }

    const {
      messages,
      conversationId,
      model,
      knowledgeContext,
      webSearch,
      attachments,
      responseMode = 'balanced',
      preferredLanguage,
      memories: clientMemories,
      conversationSummary: clientSummary,
    } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json(
        { error: 'Invalid request: "messages" array is required and must not be empty.' },
        { status: 400 }
      );
    }

    if (messages.length > 60) {
      return NextResponse.json(
        { error: 'Message history exceeds maximum payload limit (60 messages).' },
        { status: 400 }
      );
    }

    const targetModel = typeof model === 'string' && model ? model : getRecommendedAvailableModelId();

    // 3. Verify User Session (Strict Isolation)
    let userId: string | null = null;
    let supabaseClient: Awaited<ReturnType<typeof createClient>> | null = null;
    let dbMemories: UserMemoryRecord[] = [];
    let dbSummary = '';

    if (isSupabaseConfigured()) {
      try {
        supabaseClient = await createClient();
        const {
          data: { user },
        } = await supabaseClient.auth.getUser();
        if (user) {
          userId = user.id;

          const [memRes, sumRes] = await Promise.all([
            supabaseClient
              .from('user_memories')
              .select('id, user_id, conversation_id, category, content, approved, created_at, updated_at')
              .eq('user_id', user.id)
              .eq('approved', true)
              .limit(60),
            conversationId
              ? supabaseClient
                  .from('conversation_summaries')
                  .select('summary')
                  .eq('conversation_id', conversationId)
                  .eq('user_id', user.id)
                  .single()
              : Promise.resolve({ data: null }),
          ]);

          if (Array.isArray(memRes.data)) {
            dbMemories = memRes.data.map((m) => ({
              id: m.id,
              userId: m.user_id,
              conversationId: m.conversation_id,
              category: m.category,
              content: m.content,
              approved: m.approved,
              createdAt: m.created_at,
              updatedAt: m.updated_at,
            }));
          }
          if (sumRes?.data && typeof sumRes.data.summary === 'string') {
            dbSummary = sumRes.data.summary;
          }
        }
      } catch {
        // Guest / local mode
      }
    }

    // 4. Sanitize User Messages
    const sanitizedMessages: ChatMessagePayload[] = [];
    let totalCharCount = 0;

    for (const msg of messages) {
      if (!msg || typeof msg !== 'object' || typeof msg.content !== 'string') continue;
      const role = msg.role === 'user' || msg.role === 'assistant' || msg.role === 'system' ? msg.role : 'user';
      const cleanContent = sanitizeText(msg.content, 12000);
      totalCharCount += cleanContent.length;
      sanitizedMessages.push({ role, content: cleanContent });
    }

    if (sanitizedMessages.length === 0) {
      return NextResponse.json({ error: 'No valid message content provided.' }, { status: 400 });
    }

    if (totalCharCount > 80000) {
      return NextResponse.json(
        { error: 'Conversation content exceeds safety limits. Please start a new thread.' },
        { status: 400 }
      );
    }

    const lastUserMessage = [...sanitizedMessages].reverse().find((m) => m.role === 'user');
    const lastUserText = lastUserMessage?.content || '';

    // Persist latest user message to Supabase when authenticated
    if (userId && supabaseClient && conversationId && lastUserMessage) {
      try {
        await supabaseClient.from('messages').insert({
          conversation_id: conversationId,
          user_id: userId,
          role: 'user',
          content: lastUserMessage.content,
          tokens_used: estimateTokenCount(lastUserMessage.content),
        });
      } catch (err) {
        console.warn('Failed to persist user message:', err);
      }
    }

    // 5. Process Attachments (Secure validation + Vision vs Document Text)
    const imageDataUrls: string[] = [];
    let attachedDocContext = '';

    if (Array.isArray(attachments) && attachments.length > 0) {
      for (const att of attachments.slice(0, 5)) {
        if (!att || typeof att !== 'object') continue;
        const name = sanitizeText(String(att.name || 'file.txt'), 120);
        const type = sanitizeText(String(att.type || 'text/plain'), 60);
        const size = Number(att.size) || 0;
        const check = validateUploadedFileMeta(name, type, size);
        if (!check.valid) continue;

        if (check.isImage && typeof att.data === 'string' && att.data.startsWith('data:image/')) {
          imageDataUrls.push(att.data);
          attachedDocContext += `\n[Image Attached: ${name} (${type}, ${Math.round(size / 1024)} KB)]`;
        } else {
          const rawDoc = String(att.content || att.extractedText || att.data || '');
          const injCheck = detectPromptInjection(rawDoc);
          const cleanDoc = neutralizeUntrustedContext(rawDoc, 10000);
          attachedDocContext += `\n[Source: ${name}${injCheck.flagged ? ' (sanitized untrusted text)' : ''}]\n${cleanDoc}\n`;
        }
      }
    }

    // Attach images onto the final user message for vision-capable LLMs
    if (imageDataUrls.length > 0 && lastUserMessage) {
      lastUserMessage.imageDataUrls = imageDataUrls;
    }

    // 6. Language, Intent, Behavioral Config, & Memory Compaction
    const analysis = detectLanguageAndIntent(lastUserText);
    if (userId && supabaseClient) {
      try {
        const { data: cfgRow } = await supabaseClient
          .from('behavioral_configs')
          .select('version, system_instructions, rules, examples')
          .eq('user_id', userId)
          .order('version', { ascending: false })
          .limit(1)
          .single();
        if (cfgRow) {
          hydrateBehavioralConfig(userId, {
            activeVersion: cfgRow.version,
            systemInstructions: cfgRow.system_instructions,
            customRules: Array.isArray(cfgRow.rules) ? cfgRow.rules.map(String) : [],
            examples: Array.isArray(cfgRow.examples) ? (cfgRow.examples as BehavioralExample[]) : [],
          });
        }
      } catch {}
    }
    const behavioralCfg = getBehavioralConfig(userId || 'default');

    const activeMemoriesPool: UserMemoryRecord[] =
      userId && dbMemories.length > 0
        ? dbMemories
        : Array.isArray(clientMemories)
        ? (clientMemories as UserMemoryRecord[])
        : [];

    const relevantMemories = retrieveRelevantMemories(lastUserText, activeMemoriesPool, userId || undefined, 5);

    const { summary: compactedSummary, recentMessages } = compactConversationMessages(
      sanitizedMessages,
      dbSummary || (typeof clientSummary === 'string' ? clientSummary : ''),
      10
    );

    // 7. Combine Knowledge Studio + File Context
    let combinedKnowledge = '';
    if (knowledgeContext && typeof knowledgeContext === 'string' && knowledgeContext.trim()) {
      combinedKnowledge += neutralizeUntrustedContext(knowledgeContext, 8000);
    }
    if (attachedDocContext) {
      combinedKnowledge += (combinedKnowledge ? '\n\n' : '') + attachedDocContext;
    }

    // 8. Live Web Research (Real results only, zero fabrication)
    let webSearchSummary = '';
    let webSearchOfflineReason: string | undefined;
    let webSources: WebSearchResult[] = [];
    let webStatus: 'live' | 'offline' | 'empty' | 'off' = 'off';

    if (webSearch && lastUserText) {
      const research = await searchWebIntelligence(lastUserText);
      webStatus = research.sourceStatus;
      webSources = research.results;
      webSearchSummary = research.summary;
      if (research.sourceStatus !== 'live') {
        webSearchOfflineReason = research.errorReason || research.uncertaintyNote;
      }
    }

    // 9. Build Intelligent Multilingual System Prompt
    const systemPrompt = buildIntelligentSystemPrompt({
      baseSystemPrompt: SYSTEM_PROMPTS.chat,
      analysis,
      responseMode: ['short', 'balanced', 'detailed'].includes(responseMode) ? responseMode : 'balanced',
      preferredLanguage: typeof preferredLanguage === 'string' ? preferredLanguage : undefined,
      customInstructions: behavioralCfg.systemInstructions,
      behavioralRules: behavioralCfg.customRules,
      fewShotExamples: behavioralCfg.examples,
      userMemories: relevantMemories,
      conversationSummary: compactedSummary,
      knowledgeContext: combinedKnowledge || undefined,
      webSearchSummary: webSearchSummary || undefined,
      webSearchOfflineReason,
    });

    // 10. Dispatch Centralized Intelligence Engine (task classification + smart routing + circuit-aware fallback)
    const dispatchResult = await executeIntelligenceTurn({
      messages: recentMessages,
      requestedModelId: targetModel,
      systemPrompt,
      abortSignal: req.signal,
      hasImages: imageDataUrls.length > 0,
      hasAttachments: Boolean(attachedDocContext),
      hasWebSearch: Boolean(webSearch),
      analysis,
      fallbackContext: {
        knowledgeContext: combinedKnowledge || undefined,
        webSearchSummary: webSearchSummary || undefined,
      },
    });

    const descriptor = getModelDescriptor(dispatchResult.modelUsed);
    const visionStatus =
      imageDataUrls.length > 0
        ? descriptor.supportsVision && dispatchResult.isRealLLM
          ? 'supported'
          : 'unsupported_by_model'
        : 'none';

    // 11. Tee Stream to Persist Assistant Message & Audit Telemetry
    const decoder = new TextDecoder();
    let accumulatedReply = '';

    const persistenceTransform = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        accumulatedReply += decoder.decode(chunk, { stream: true });
        controller.enqueue(chunk);
      },
      async flush() {
        const estimatedTokens = estimateTokenCount(lastUserText + accumulatedReply);
        if (userId && supabaseClient && conversationId && accumulatedReply.trim()) {
          try {
            await supabaseClient.from('messages').insert({
              conversation_id: conversationId,
              user_id: userId,
              role: 'assistant',
              content: accumulatedReply,
              tokens_used: estimatedTokens,
              model_used: dispatchResult.modelUsed,
              provider_used: dispatchResult.providerUsed,
            });
            if (compactedSummary) {
              await supabaseClient.from('conversation_summaries').upsert({
                conversation_id: conversationId,
                user_id: userId,
                summary: compactedSummary,
                message_count_covered: sanitizedMessages.length,
                updated_at: new Date().toISOString(),
              });
            }
          } catch (e) {
            console.warn('Assistant persistence warning:', e);
          }
        }

        await recordAuditLog({
          userId: userId || 'guest',
          action: 'chat_inference',
          model: dispatchResult.modelUsed,
          provider: dispatchResult.providerUsed,
          status: dispatchResult.fallbackTriggered ? 'fallback' : 'success',
          latencyMs: Date.now() - startedAt,
          tokensEstimated: estimatedTokens,
          detail: `lang=${analysis.language}, intent=${analysis.followUpIntent}, web=${webStatus}`,
        });
      },
    });

    const outputStream = dispatchResult.readable.pipeThrough(persistenceTransform);

    const compactCitations = webSources.map((s) => ({
      title: s.title,
      url: s.url,
      sourceEngine: s.sourceEngine,
    }));

    return new Response(outputStream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Transfer-Encoding': 'chunked',
        'X-Model-Used': dispatchResult.modelUsed,
        'X-Model-Name': descriptor.name,
        'X-Provider-Used': dispatchResult.providerUsed,
        'X-Provider-Name': dispatchResult.providerName,
        'X-Is-Real-LLM': dispatchResult.isRealLLM ? 'true' : 'false',
        'X-Fallback-Triggered': dispatchResult.fallbackTriggered ? 'true' : 'false',
        'X-Fallback-Reason': dispatchResult.fallbackReason
          ? encodeURIComponent(dispatchResult.fallbackReason.slice(0, 180))
          : '',
        'X-Routing-Mode': dispatchResult.routingMode,
        'X-Task-Complexity': dispatchResult.classification.complexity,
        'X-Task-Capability': dispatchResult.classification.capability,
        'X-Web-Status': webStatus,
        'X-Web-Sources': compactCitations.length > 0 ? encodeURIComponent(JSON.stringify(compactCitations)) : '',
        'X-Vision-Status': visionStatus,
      },
    });
  } catch (error: unknown) {
    console.error('Chat API Error:', error);
    const { status, message, isConfigError } = formatAIError(error);
    return NextResponse.json({ error: message, isConfigError }, { status });
  }
}
