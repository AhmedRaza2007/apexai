// ApexAI Modular Multi-Provider LLM Inference Architecture (Phase 2)
// Supports OpenAI, Google Gemini, Anthropic Claude, Groq, OpenRouter, Ollama, Custom OpenAI-Compatible,
// and an honest Local Rule-Based Fallback. Keys are read strictly server-side.

import OpenAI from 'openai';
import { SYSTEM_PROMPTS } from './prompts';
import {
  detectLanguageAndIntent,
  generateHonestLocalFallback,
  type ConversationalAnalysis,
} from './conversation-intelligence';
import {
  isProviderCircuitOpen,
  recordProviderFailure,
  recordProviderSuccess,
} from './circuit-breaker';

export type AIProvider =
  | 'openai'
  | 'google'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'custom'
  | 'native';

export interface ModelDescriptor {
  id: string;
  name: string;
  provider: AIProvider;
  providerName: string;
  description: string;
  badge: string;
  isFree: boolean;
  isRealLLM: boolean;
  supportsVision: boolean;
  tier: 'free' | 'pro' | 'business';
  contextWindow: string;
}

export interface ChatMessagePayload {
  role: 'user' | 'assistant' | 'system';
  content: string;
  imageDataUrls?: string[];
}

export interface ProviderHealthResult {
  provider: AIProvider;
  configured: boolean;
  healthy: boolean;
  latencyMs?: number;
  detail: string;
}

export const SUPPORTED_MODELS: ModelDescriptor[] = [
  // 1. OpenAI (US)
  {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    provider: 'openai',
    providerName: 'OpenAI',
    description: 'Fast, cost-efficient OpenAI model with vision and multilingual support.',
    badge: 'OpenAI',
    isFree: false,
    isRealLLM: true,
    supportsVision: true,
    tier: 'free',
    contextWindow: '128k',
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o Omni',
    provider: 'openai',
    providerName: 'OpenAI',
    description: 'OpenAI flagship multimodal reasoning and coding model.',
    badge: 'OpenAI Flagship',
    isFree: false,
    isRealLLM: true,
    supportsVision: true,
    tier: 'pro',
    contextWindow: '128k',
  },

  // 2. Google Gemini
  {
    id: 'gemini-2.0-flash',
    name: 'Gemini 2.0 Flash',
    provider: 'google',
    providerName: 'Google Gemini',
    description: 'High-speed Google Gemini model with multimodal vision and multilingual fluency.',
    badge: 'Gemini 2.0',
    isFree: true,
    isRealLLM: true,
    supportsVision: true,
    tier: 'free',
    contextWindow: '1M',
  },
  {
    id: 'gemini-1.5-flash',
    name: 'Gemini 1.5 Flash',
    provider: 'google',
    providerName: 'Google Gemini',
    description: 'Fast 1M-context Gemini model for everyday research and document synthesis.',
    badge: 'Google Gemini',
    isFree: true,
    isRealLLM: true,
    supportsVision: true,
    tier: 'free',
    contextWindow: '1M',
  },
  {
    id: 'gemini-1.5-pro',
    name: 'Gemini 1.5 Pro',
    provider: 'google',
    providerName: 'Google Gemini',
    description: 'Deep 2M-context Gemini Pro model for complex codebases and documents.',
    badge: 'Gemini Pro',
    isFree: false,
    isRealLLM: true,
    supportsVision: true,
    tier: 'pro',
    contextWindow: '2M',
  },

  // 3. Anthropic Claude
  {
    id: 'claude-3-5-sonnet-20241022',
    name: 'Claude 3.5 Sonnet',
    provider: 'anthropic',
    providerName: 'Anthropic',
    description: 'Anthropic flagship model for software architecture, vision, and nuanced writing.',
    badge: 'Anthropic',
    isFree: false,
    isRealLLM: true,
    supportsVision: true,
    tier: 'pro',
    contextWindow: '200k',
  },
  {
    id: 'claude-3-5-haiku-20241022',
    name: 'Claude 3.5 Haiku',
    provider: 'anthropic',
    providerName: 'Anthropic',
    description: 'Low-latency Anthropic Claude model for rapid coding and chat.',
    badge: 'Anthropic Fast',
    isFree: false,
    isRealLLM: true,
    supportsVision: true,
    tier: 'free',
    contextWindow: '200k',
  },

  // 4. Groq (Ultra-fast open weights)
  {
    id: 'llama-3.3-70b-versatile',
    name: 'Llama 3.3 70B (Groq)',
    provider: 'groq',
    providerName: 'Groq Cloud',
    description: 'Ultra-low-latency Llama 3.3 70B inference powered by Groq LPU.',
    badge: 'Groq Fast',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '128k',
  },
  {
    id: 'llama-3.1-8b-instant',
    name: 'Llama 3.1 8B Instant (Groq)',
    provider: 'groq',
    providerName: 'Groq Cloud',
    description: 'Instant compact Llama model for crisp replies and quick drafting.',
    badge: 'Groq Instant',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '128k',
  },

  // 5. OpenRouter Free Models
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B (OpenRouter Free)',
    provider: 'openrouter',
    providerName: 'OpenRouter',
    description: 'Meta open-weights 70B instruct model routed free via OpenRouter.',
    badge: 'OpenRouter Free',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '128k',
  },
  {
    id: 'qwen/qwen-2.5-coder-32b-instruct:free',
    name: 'Qwen 2.5 Coder 32B (Free)',
    provider: 'openrouter',
    providerName: 'OpenRouter',
    description: 'Specialized open-weights coding model hosted free via OpenRouter.',
    badge: 'OpenRouter Coder',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '32k',
  },
  {
    id: 'mistralai/mistral-7b-instruct:free',
    name: 'Mistral 7B Instruct (Free)',
    provider: 'openrouter',
    providerName: 'OpenRouter',
    description: 'Lightweight open model via OpenRouter for fast general tasks.',
    badge: 'OpenRouter Free',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '32k',
  },

  // 6. Ollama Local Open-Source Models
  {
    id: 'ollama:llama3.2',
    name: 'Ollama Llama 3.2 (Local)',
    provider: 'ollama',
    providerName: 'Ollama Local',
    description: 'Runs locally via your Ollama daemon (requires OLLAMA_BASE_URL or OLLAMA_ENABLED=true).',
    badge: 'Local LLM',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '128k',
  },
  {
    id: 'ollama:qwen2.5-coder',
    name: 'Ollama Qwen 2.5 Coder (Local)',
    provider: 'ollama',
    providerName: 'Ollama Local',
    description: 'Local coding specialist running privately on your Ollama server.',
    badge: 'Local Coder',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '32k',
  },

  // 7. Custom OpenAI-Compatible Endpoint
  {
    id: 'custom:default',
    name: 'Custom OpenAI-Compatible Model',
    provider: 'custom',
    providerName: 'Custom Endpoint',
    description: 'Connects to any OpenAI-compatible server via CUSTOM_AI_BASE_URL & CUSTOM_AI_MODEL.',
    badge: 'Custom API',
    isFree: true,
    isRealLLM: true,
    supportsVision: false,
    tier: 'free',
    contextWindow: '128k',
  },

  // 8. Honest Local Rule-Based Fallback (NOT a neural LLM)
  {
    id: 'apexai-native-v2',
    name: 'Local Rule-Based Fallback',
    provider: 'native',
    providerName: 'Offline Fallback (Not an LLM)',
    description:
      'Deterministic local rule & document-retrieval fallback when no external LLM API key or Ollama server is active.',
    badge: 'Rule-Based Fallback',
    isFree: true,
    isRealLLM: false,
    supportsVision: false,
    tier: 'free',
    contextWindow: '16k',
  },
];

function isValidKey(val: string | undefined, minLen: number, placeholders: string[]): boolean {
  const trimmed = val?.trim();
  if (!trimmed || trimmed.length < minLen) return false;
  return !placeholders.some((p) => trimmed.toLowerCase().includes(p));
}

export function isAnthropicConfigured(): boolean {
  return isValidKey(process.env.ANTHROPIC_API_KEY, 12, ['your-anthropic', 'sk-ant-your']);
}

export function isGeminiConfigured(): boolean {
  return isValidKey(process.env.GEMINI_API_KEY, 10, ['your-gemini']);
}

export function isOpenRouterConfigured(): boolean {
  return isValidKey(process.env.OPENROUTER_API_KEY, 10, ['your-openrouter']);
}

export function isOpenAIConfigured(): boolean {
  return isValidKey(process.env.OPENAI_API_KEY, 12, ['your-openai']);
}

export function isGroqConfigured(): boolean {
  return isValidKey(process.env.GROQ_API_KEY, 12, ['your-groq']);
}

export function isOllamaConfigured(): boolean {
  const url = process.env.OLLAMA_BASE_URL?.trim();
  const enabled = process.env.OLLAMA_ENABLED?.trim() === 'true';
  return Boolean((url && url.startsWith('http')) || enabled);
}

export function isCustomAIConfigured(): boolean {
  const url = process.env.CUSTOM_AI_BASE_URL?.trim();
  return Boolean(url && url.startsWith('http') && !url.includes('your-custom'));
}

export function getProviderStatus(): Record<AIProvider, boolean> {
  return {
    openai: isOpenAIConfigured(),
    google: isGeminiConfigured(),
    anthropic: isAnthropicConfigured(),
    groq: isGroqConfigured(),
    openrouter: isOpenRouterConfigured(),
    ollama: isOllamaConfigured(),
    custom: isCustomAIConfigured(),
    native: true,
  };
}

export function isAnyExternalLLMConfigured(): boolean {
  const s = getProviderStatus();
  return s.openai || s.google || s.anthropic || s.groq || s.openrouter || s.ollama || s.custom;
}

export function getModelDescriptor(modelId: string): ModelDescriptor {
  if (modelId === 'auto') {
    const anyExternal = isAnyExternalLLMConfigured();
    return {
      id: 'auto',
      name: 'ApexAI Auto Router',
      provider: anyExternal ? 'google' : 'native',
      providerName: anyExternal ? 'Intelligent Router' : 'Offline Fallback',
      description: 'Automatically picks the best healthy model based on task complexity, coding, or vision.',
      badge: 'Smart Router',
      isFree: true,
      isRealLLM: anyExternal,
      supportsVision: true,
      tier: 'free',
      contextWindow: 'Dynamic',
    };
  }
  const found = SUPPORTED_MODELS.find((m) => m.id === modelId);
  if (found) return found;
  return SUPPORTED_MODELS[SUPPORTED_MODELS.length - 1];
}

export function getRecommendedAvailableModelId(): string {
  if (isGeminiConfigured()) return 'gemini-2.0-flash';
  if (isGroqConfigured()) return 'llama-3.3-70b-versatile';
  if (isOpenAIConfigured()) return process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
  if (isAnthropicConfigured()) return 'claude-3-5-sonnet-20241022';
  if (isOpenRouterConfigured()) return 'meta-llama/llama-3.3-70b-instruct:free';
  if (isOllamaConfigured()) return 'ollama:llama3.2';
  if (isCustomAIConfigured()) return 'custom:default';
  return 'apexai-native-v2';
}

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function isRetryableError(err: unknown): boolean {
  const e = err as { status?: number; name?: string; message?: string };
  if (e?.name === 'AbortError') return false;
  if (e?.status && [429, 500, 502, 503, 504].includes(e.status)) return true;
  const msg = (e?.message || '').toLowerCase();
  return msg.includes('timeout') || msg.includes('econnreset') || msg.includes('fetch failed') || msg.includes('429');
}

async function withRetries<T>(
  fn: () => Promise<T>,
  abortSignal?: AbortSignal,
  maxRetries: number = 2
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (abortSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const delayMs = 350 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], base64Data: match[2] };
}

function buildOpenAIMessages(
  systemPrompt: string,
  messages: ChatMessagePayload[],
  supportsVision: boolean
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  const out: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
  ];

  for (const m of messages) {
    if (m.role === 'system') continue;
    if (m.role === 'user' && supportsVision && m.imageDataUrls && m.imageDataUrls.length > 0) {
      const parts: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
        { type: 'text', text: m.content },
      ];
      for (const imgUrl of m.imageDataUrls.slice(0, 3)) {
        parts.push({ type: 'image_url', image_url: { url: imgUrl } });
      }
      out.push({ role: 'user', content: parts });
    } else {
      out.push({ role: m.role, content: m.content });
    }
  }

  return out;
}

async function attemptOpenAICompatibleStream(params: {
  baseURL?: string;
  apiKey: string;
  modelId: string;
  provider: AIProvider;
  providerName: string;
  supportsVision: boolean;
  messages: ChatMessagePayload[];
  systemPrompt: string;
  abortSignal?: AbortSignal;
  extraHeaders?: Record<string, string>;
}): Promise<{
  readable: ReadableStream<Uint8Array>;
  modelUsed: string;
  providerUsed: AIProvider;
  providerName: string;
}> {
  const encoder = new TextEncoder();
  const client = new OpenAI({
    apiKey: params.apiKey,
    baseURL: params.baseURL,
    defaultHeaders: params.extraHeaders,
    timeout: 30000,
    maxRetries: 0,
  });

  const payloadMessages = buildOpenAIMessages(params.systemPrompt, params.messages, params.supportsVision);

  const responseStream = await withRetries(
    () =>
      client.chat.completions.create(
        {
          model: params.modelId,
          messages: payloadMessages,
          stream: true,
          temperature: 0.7,
          max_tokens: 3000,
        },
        { signal: params.abortSignal }
      ),
    params.abortSignal,
    1
  );

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of responseStream) {
          if (params.abortSignal?.aborted) {
            controller.close();
            return;
          }
          const content = chunk.choices[0]?.delta?.content || '';
          if (content) {
            controller.enqueue(encoder.encode(content));
          }
        }
        controller.close();
      } catch (err) {
        if (params.abortSignal?.aborted) {
          try {
            controller.close();
          } catch {}
          return;
        }
        controller.error(err);
      }
    },
  });

  return {
    readable,
    modelUsed: params.modelId,
    providerUsed: params.provider,
    providerName: params.providerName,
  };
}

async function attemptAnthropicStream(params: {
  modelId: string;
  messages: ChatMessagePayload[];
  systemPrompt: string;
  abortSignal?: AbortSignal;
}): Promise<{
  readable: ReadableStream<Uint8Array>;
  modelUsed: string;
  providerUsed: AIProvider;
  providerName: string;
}> {
  const encoder = new TextEncoder();
  const apiKey = process.env.ANTHROPIC_API_KEY!.trim();

  const anthropicMessages = params.messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      if (m.role === 'user' && m.imageDataUrls && m.imageDataUrls.length > 0) {
        const blocks: Array<Record<string, unknown>> = [];
        for (const imgUrl of m.imageDataUrls.slice(0, 3)) {
          const parsed = parseDataUrl(imgUrl);
          if (parsed) {
            blocks.push({
              type: 'image',
              source: {
                type: 'base64',
                media_type: parsed.mimeType,
                data: parsed.base64Data,
              },
            });
          }
        }
        blocks.push({ type: 'text', text: m.content });
        return { role: 'user', content: blocks };
      }
      return { role: m.role, content: m.content };
    });

  const res = await withRetries(
    async () => {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        signal: params.abortSignal,
        body: JSON.stringify({
          model: params.modelId,
          max_tokens: 3500,
          system: params.systemPrompt,
          messages: anthropicMessages,
          stream: true,
        }),
      });
      if (!r.ok) {
        const errText = await r.text().catch(() => '');
        const err = new Error(`Anthropic HTTP ${r.status}: ${errText.slice(0, 150)}`) as Error & { status?: number };
        err.status = r.status;
        throw err;
      }
      return r;
    },
    params.abortSignal,
    1
  );

  if (!res.body) throw new Error('Anthropic response stream missing.');

  const streamReader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        while (true) {
          if (params.abortSignal?.aborted) {
            controller.close();
            return;
          }
          const { done, value } = await streamReader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              try {
                const parsed = JSON.parse(trimmed.slice(6));
                if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
                  controller.enqueue(encoder.encode(parsed.delta.text));
                }
              } catch {}
            }
          }
        }
        controller.close();
      } catch (err) {
        if (params.abortSignal?.aborted) {
          try {
            controller.close();
          } catch {}
          return;
        }
        controller.error(err);
      }
    },
  });

  return {
    readable,
    modelUsed: params.modelId,
    providerUsed: 'anthropic',
    providerName: 'Anthropic',
  };
}

async function attemptGeminiStream(params: {
  modelId: string;
  messages: ChatMessagePayload[];
  systemPrompt: string;
  abortSignal?: AbortSignal;
}): Promise<{
  readable: ReadableStream<Uint8Array>;
  modelUsed: string;
  providerUsed: AIProvider;
  providerName: string;
}> {
  const encoder = new TextEncoder();
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${params.modelId}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const contents = params.messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts: Array<Record<string, unknown>> = [{ text: m.content }];
      if (m.role === 'user' && m.imageDataUrls && m.imageDataUrls.length > 0) {
        for (const imgUrl of m.imageDataUrls.slice(0, 3)) {
          const parsed = parseDataUrl(imgUrl);
          if (parsed) {
            parts.push({
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.base64Data,
              },
            });
          }
        }
      }
      return {
        role: m.role === 'assistant' ? 'model' : 'user',
        parts,
      };
    });

  const res = await withRetries(
    async () => {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: params.abortSignal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 3000,
          },
        }),
      });
      if (!r.ok) {
        const errText = await r.text().catch(() => '');
        const err = new Error(`Gemini HTTP ${r.status}: ${errText.slice(0, 150)}`) as Error & { status?: number };
        err.status = r.status;
        throw err;
      }
      return r;
    },
    params.abortSignal,
    1
  );

  if (!res.body) throw new Error('Gemini stream unavailable.');

  const streamReader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        while (true) {
          if (params.abortSignal?.aborted) {
            controller.close();
            return;
          }
          const { done, value } = await streamReader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith('data: ')) {
              try {
                const parsed = JSON.parse(trimmed.slice(6));
                const chunkText = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
                if (chunkText) {
                  controller.enqueue(encoder.encode(chunkText));
                }
              } catch {}
            }
          }
        }
        controller.close();
      } catch (err) {
        if (params.abortSignal?.aborted) {
          try {
            controller.close();
          } catch {}
          return;
        }
        controller.error(err);
      }
    },
  });

  return {
    readable,
    modelUsed: params.modelId,
    providerUsed: 'google',
    providerName: 'Google Gemini',
  };
}

async function runSingleProviderAttempt(
  descriptor: ModelDescriptor,
  messages: ChatMessagePayload[],
  systemPrompt: string,
  abortSignal?: AbortSignal
) {
  if (descriptor.provider !== 'native' && isProviderCircuitOpen(descriptor.provider)) {
    throw new Error(`${descriptor.providerName} circuit breaker temporarily open after repeated failures`);
  }

  try {
    let result: {
      readable: ReadableStream<Uint8Array>;
      modelUsed: string;
      providerUsed: AIProvider;
      providerName: string;
    };

    switch (descriptor.provider) {
      case 'anthropic':
        if (!isAnthropicConfigured()) throw new Error('ANTHROPIC_API_KEY not configured');
        result = await attemptAnthropicStream({
          modelId: descriptor.id,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;

      case 'google':
        if (!isGeminiConfigured()) throw new Error('GEMINI_API_KEY not configured');
        result = await attemptGeminiStream({
          modelId: descriptor.id,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;

      case 'openai':
        if (!isOpenAIConfigured()) throw new Error('OPENAI_API_KEY not configured');
        result = await attemptOpenAICompatibleStream({
          baseURL: process.env.OPENAI_BASE_URL?.trim() || undefined,
          apiKey: process.env.OPENAI_API_KEY!.trim(),
          modelId: descriptor.id,
          provider: 'openai',
          providerName: 'OpenAI',
          supportsVision: descriptor.supportsVision,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;

      case 'groq':
        if (!isGroqConfigured()) throw new Error('GROQ_API_KEY not configured');
        result = await attemptOpenAICompatibleStream({
          baseURL: 'https://api.groq.com/openai/v1',
          apiKey: process.env.GROQ_API_KEY!.trim(),
          modelId: descriptor.id,
          provider: 'groq',
          providerName: 'Groq Cloud',
          supportsVision: false,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;

      case 'openrouter':
        if (!isOpenRouterConfigured()) throw new Error('OPENROUTER_API_KEY not configured');
        result = await attemptOpenAICompatibleStream({
          baseURL: 'https://openrouter.ai/api/v1',
          apiKey: process.env.OPENROUTER_API_KEY!.trim(),
          modelId: descriptor.id,
          provider: 'openrouter',
          providerName: 'OpenRouter',
          supportsVision: false,
          messages,
          systemPrompt,
          abortSignal,
          extraHeaders: {
            'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
            'X-Title': 'ApexAI Business Suite',
          },
        });
        break;

      case 'ollama': {
        if (!isOllamaConfigured()) throw new Error('OLLAMA_BASE_URL / OLLAMA_ENABLED not configured');
        const baseURL = process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434/v1';
        const ollamaModel = descriptor.id.replace(/^ollama:/, '') || process.env.OLLAMA_MODEL?.trim() || 'llama3.2';
        result = await attemptOpenAICompatibleStream({
          baseURL,
          apiKey: 'ollama',
          modelId: ollamaModel,
          provider: 'ollama',
          providerName: 'Ollama Local',
          supportsVision: false,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;
      }

      case 'custom': {
        if (!isCustomAIConfigured()) throw new Error('CUSTOM_AI_BASE_URL not configured');
        result = await attemptOpenAICompatibleStream({
          baseURL: process.env.CUSTOM_AI_BASE_URL!.trim(),
          apiKey: process.env.CUSTOM_AI_API_KEY?.trim() || 'custom-key',
          modelId: process.env.CUSTOM_AI_MODEL?.trim() || 'gpt-4o-mini',
          provider: 'custom',
          providerName: 'Custom Endpoint',
          supportsVision: false,
          messages,
          systemPrompt,
          abortSignal,
        });
        break;
      }

      default:
        throw new Error('Selected fallback mode');
    }

    recordProviderSuccess(descriptor.provider);
    return result;
  } catch (err) {
    if ((err as Error)?.name !== 'AbortError' && !abortSignal?.aborted) {
      const msg = (err as Error)?.message || '';
      if (!msg.includes('not configured') && !msg.includes('circuit breaker')) {
        recordProviderFailure(descriptor.provider, msg);
      }
    }
    throw err;
  }
}

export async function dispatchStreamInference(
  messages: ChatMessagePayload[],
  requestedModelId: string,
  abortSignal?: AbortSignal,
  systemPrompt: string = SYSTEM_PROMPTS.chat,
  fallbackContext?: {
    analysis?: ConversationalAnalysis;
    knowledgeContext?: string;
    webSearchSummary?: string;
  }
): Promise<{
  readable: ReadableStream<Uint8Array>;
  modelUsed: string;
  providerUsed: AIProvider;
  providerName: string;
  isRealLLM: boolean;
  fallbackTriggered: boolean;
  fallbackReason?: string;
}> {
  const requested = getModelDescriptor(requestedModelId);
  let fallbackReason: string | undefined;

  if (requested.isRealLLM) {
    try {
      const result = await runSingleProviderAttempt(requested, messages, systemPrompt, abortSignal);
      return {
        ...result,
        isRealLLM: true,
        fallbackTriggered: false,
      };
    } catch (err: unknown) {
      if ((err as Error)?.name === 'AbortError' || abortSignal?.aborted) {
        throw err;
      }
      fallbackReason = (err as Error)?.message || `${requested.providerName} unavailable`;
      console.warn(`Primary model ${requested.id} failed (${fallbackReason}); evaluating configured fallback LLMs.`);
    }
  }

  const candidateOrder = [
    'gemini-2.0-flash',
    'llama-3.3-70b-versatile',
    'gpt-4o-mini',
    'claude-3-5-sonnet-20241022',
    'meta-llama/llama-3.3-70b-instruct:free',
    'ollama:llama3.2',
    'custom:default',
  ];

  for (const candidateId of candidateOrder) {
    if (candidateId === requested.id) continue;
    const candidate = getModelDescriptor(candidateId);
    const status = getProviderStatus();
    if (!status[candidate.provider] || isProviderCircuitOpen(candidate.provider)) continue;

    try {
      const result = await runSingleProviderAttempt(candidate, messages, systemPrompt, abortSignal);
      return {
        ...result,
        isRealLLM: true,
        fallbackTriggered: true,
        fallbackReason: fallbackReason || `${requested.name} unconfigured; switched to ${candidate.name}`,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || abortSignal?.aborted) {
        throw err;
      }
    }
  }

  const encoder = new TextEncoder();
  const lastUserContent = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const analysis = fallbackContext?.analysis || detectLanguageAndIntent(lastUserContent);

  const fallbackText = generateHonestLocalFallback(messages, analysis, {
    knowledgeContext: fallbackContext?.knowledgeContext,
    webSearchSummary: fallbackContext?.webSearchSummary,
    requestedModelId: requested.id,
    fallbackReason,
  });

  const rawTokens = fallbackText.split(/(\s+)/);
  const chunks: string[] = [];
  let buf = '';
  for (let i = 0; i < rawTokens.length; i++) {
    buf += rawTokens[i];
    if (rawTokens[i].includes('\n') || i % 4 === 3 || i === rawTokens.length - 1) {
      chunks.push(buf);
      buf = '';
    }
  }
  if (buf) chunks.push(buf);

  const readable = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (const chunk of chunks) {
          if (abortSignal?.aborted) {
            controller.close();
            return;
          }
          controller.enqueue(encoder.encode(chunk));
          await new Promise((r) => setTimeout(r, 15));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return {
    readable,
    modelUsed: 'apexai-native-v2',
    providerUsed: 'native',
    providerName: 'Local Rule-Based Fallback (Not an LLM)',
    isRealLLM: false,
    fallbackTriggered: requested.provider !== 'native',
    fallbackReason:
      fallbackReason ||
      (requested.provider !== 'native' ? `No external LLM key configured for ${requested.providerName}` : undefined),
  };
}

export async function dispatchInferenceOnce(
  messages: ChatMessagePayload[],
  requestedModelId: string,
  systemPrompt: string = SYSTEM_PROMPTS.chat,
  abortSignal?: AbortSignal
): Promise<{
  text: string;
  modelUsed: string;
  providerUsed: AIProvider;
  providerName: string;
  isRealLLM: boolean;
  fallbackTriggered: boolean;
  fallbackReason?: string;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  const res = await dispatchStreamInference(messages, requestedModelId, abortSignal, systemPrompt);
  const reader = res.readable.getReader();
  const decoder = new TextDecoder();
  let text = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }

  return {
    text,
    modelUsed: res.modelUsed,
    providerUsed: res.providerUsed,
    providerName: res.providerName,
    isRealLLM: res.isRealLLM,
    fallbackTriggered: res.fallbackTriggered,
    fallbackReason: res.fallbackReason,
    latencyMs: Date.now() - startedAt,
  };
}

export async function checkProvidersHealth(): Promise<ProviderHealthResult[]> {
  const results: ProviderHealthResult[] = [];

  if (isOpenAIConfigured()) {
    const t0 = Date.now();
    try {
      const r = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}` },
        signal: AbortSignal.timeout(4000),
      });
      results.push({
        provider: 'openai',
        configured: true,
        healthy: r.ok,
        latencyMs: Date.now() - t0,
        detail: r.ok ? 'Reachable & authenticated' : `HTTP ${r.status}`,
      });
    } catch (e) {
      results.push({ provider: 'openai', configured: true, healthy: false, detail: (e as Error).message });
    }
  } else {
    results.push({ provider: 'openai', configured: false, healthy: false, detail: 'OPENAI_API_KEY not set' });
  }

  if (isGeminiConfigured()) {
    const t0 = Date.now();
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY!.trim()}`,
        { signal: AbortSignal.timeout(4000) }
      );
      results.push({
        provider: 'google',
        configured: true,
        healthy: r.ok,
        latencyMs: Date.now() - t0,
        detail: r.ok ? 'Reachable & authenticated' : `HTTP ${r.status}`,
      });
    } catch (e) {
      results.push({ provider: 'google', configured: true, healthy: false, detail: (e as Error).message });
    }
  } else {
    results.push({ provider: 'google', configured: false, healthy: false, detail: 'GEMINI_API_KEY not set' });
  }

  results.push({
    provider: 'anthropic',
    configured: isAnthropicConfigured(),
    healthy: isAnthropicConfigured(),
    detail: isAnthropicConfigured() ? 'API key configured on server' : 'ANTHROPIC_API_KEY not set',
  });

  results.push({
    provider: 'groq',
    configured: isGroqConfigured(),
    healthy: isGroqConfigured(),
    detail: isGroqConfigured() ? 'API key configured on server' : 'GROQ_API_KEY not set',
  });

  results.push({
    provider: 'openrouter',
    configured: isOpenRouterConfigured(),
    healthy: isOpenRouterConfigured(),
    detail: isOpenRouterConfigured() ? 'API key configured on server' : 'OPENROUTER_API_KEY not set',
  });

  if (isOllamaConfigured()) {
    const t0 = Date.now();
    const base = (process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434/v1').replace(/\/v1\/?$/, '');
    try {
      const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(2500) });
      results.push({
        provider: 'ollama',
        configured: true,
        healthy: r.ok,
        latencyMs: Date.now() - t0,
        detail: r.ok ? 'Local Ollama daemon responding' : `HTTP ${r.status}`,
      });
    } catch {
      results.push({
        provider: 'ollama',
        configured: true,
        healthy: false,
        detail: 'Ollama configured but local daemon is not reachable',
      });
    }
  } else {
    results.push({ provider: 'ollama', configured: false, healthy: false, detail: 'OLLAMA_BASE_URL not set' });
  }

  results.push({
    provider: 'native',
    configured: true,
    healthy: true,
    latencyMs: 1,
    detail: 'Rule-based fallback engine active (not a neural LLM)',
  });

  return results;
}
