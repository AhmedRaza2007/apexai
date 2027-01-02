// ApexAI Centralized Intelligence Engine (Phase 4)
// Handles task complexity classification, intelligent model auto-routing,
// circuit-aware dispatch, and safe structured tool-calling with confirmation gates.

import OpenAI from 'openai';
import {
  type AIProvider,
  type ChatMessagePayload,
  type ModelDescriptor,
  dispatchStreamInference,
  getModelDescriptor,
  getProviderStatus,
} from './providers';
import { isProviderCircuitOpen } from './circuit-breaker';
import {
  type ConversationalAnalysis,
  detectLanguageAndIntent,
} from './conversation-intelligence';
import { SYSTEM_PROMPTS } from './prompts';

export type TaskComplexity = 'simple' | 'standard' | 'complex';
export type TaskCapability = 'vision' | 'coding' | 'reasoning' | 'multilingual' | 'general';

export interface TaskClassification {
  complexity: TaskComplexity;
  capability: TaskCapability;
  reason: string;
}

export interface ModelRoutingDecision {
  modelId: string;
  descriptor: ModelDescriptor;
  routingMode: 'auto' | 'manual';
  reason: string;
  isFallback: boolean;
}

export interface AIToolParameterProperty {
  type: 'string' | 'number' | 'boolean';
  description: string;
  enum?: string[];
}

export interface AIToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, AIToolParameterProperty>;
    required?: string[];
  };
  requiresConfirmation?: boolean;
  execute: (args: Record<string, unknown>) => Promise<string> | string;
}

export interface ToolCallInvocation {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolExecutionResult {
  callId: string;
  toolName: string;
  status: 'executed' | 'requires_confirmation' | 'not_found' | 'error';
  output: string;
}

/**
 * Classifies prompt complexity & capability requirements before model selection.
 */
export function classifyTaskComplexity(params: {
  prompt: string;
  hasImages?: boolean;
  hasAttachments?: boolean;
  hasWebSearch?: boolean;
  historyLength?: number;
  analysis?: ConversationalAnalysis;
}): TaskClassification {
  const analysis = params.analysis || detectLanguageAndIntent(params.prompt);
  const text = (params.prompt || '').trim();

  if (params.hasImages) {
    const complexVision =
      text.length > 260 ||
      /\b(architecture|audit|debug|compare|refactor|security|extract|analyze)\b/i.test(text);
    return {
      complexity: complexVision ? 'complex' : 'standard',
      capability: 'vision',
      reason: 'Image attachment requires a vision-capable multimodal model.',
    };
  }

  if (analysis.isGreeting || analysis.isCasual) {
    return {
      complexity: 'simple',
      capability: analysis.language === 'english' ? 'general' : 'multilingual',
      reason: 'Conversational greeting or brief acknowledgment routed for low latency.',
    };
  }

  const deepReasoningSignal =
    /\b(architecture|strategy|roadmap|audit|security|refactor|migration|benchmark|compare|financial|contract|compliance|proposal|system design)\b/i.test(
      text
    );

  if (
    deepReasoningSignal ||
    text.length > 480 ||
    params.hasAttachments ||
    (params.historyLength || 0) > 12
  ) {
    return {
      complexity: 'complex',
      capability: analysis.isCoding ? 'coding' : 'reasoning',
      reason: analysis.isCoding
        ? 'Multi-part engineering/architecture task requires strong code reasoning.'
        : 'Long context, attachments, or strategic reasoning requires a high-capacity model.',
    };
  }

  if (analysis.isCoding) {
    return {
      complexity: 'standard',
      capability: 'coding',
      reason: 'Software engineering query routed to code-proficient models.',
    };
  }

  if (analysis.isShortQuery && !params.hasWebSearch) {
    return {
      complexity: 'simple',
      capability: analysis.language === 'english' ? 'general' : 'multilingual',
      reason: 'Concise query prioritized for fast response.',
    };
  }

  return {
    complexity: 'standard',
    capability: analysis.language === 'english' ? 'general' : 'multilingual',
    reason: 'Standard general or web-grounded task.',
  };
}

/**
 * Selects the optimal configured & circuit-healthy model for the classified task.
 */
export function selectOptimalModelForTask(params: {
  classification: TaskClassification;
  requestedModelId?: string;
  providerStatus?: Record<AIProvider, boolean>;
  circuitCheck?: (provider: AIProvider) => boolean;
}): ModelRoutingDecision {
  const status = params.providerStatus || getProviderStatus();
  const isCircuitOpen = params.circuitCheck || ((p: AIProvider) => isProviderCircuitOpen(p));

  if (params.requestedModelId && params.requestedModelId !== 'auto') {
    const descriptor = getModelDescriptor(params.requestedModelId);
    return {
      modelId: descriptor.id,
      descriptor,
      routingMode: 'manual',
      reason: `User explicitly selected ${descriptor.name}.`,
      isFallback: !descriptor.isRealLLM,
    };
  }

  const { complexity, capability } = params.classification;

  let ladder: string[];
  if (capability === 'vision') {
    ladder = ['gpt-4o', 'gemini-2.0-flash', 'claude-3-5-sonnet-20241022', 'gemini-1.5-flash', 'gpt-4o-mini'];
  } else if (capability === 'coding' && complexity === 'complex') {
    ladder = [
      'claude-3-5-sonnet-20241022',
      'gpt-4o',
      'qwen/qwen-2.5-coder-32b-instruct:free',
      'gemini-1.5-pro',
      'llama-3.3-70b-versatile',
      'gemini-2.0-flash',
      'ollama:qwen2.5-coder',
    ];
  } else if (complexity === 'complex') {
    ladder = [
      'claude-3-5-sonnet-20241022',
      'gpt-4o',
      'gemini-1.5-pro',
      'llama-3.3-70b-versatile',
      'gemini-2.0-flash',
      'meta-llama/llama-3.3-70b-instruct:free',
      'ollama:llama3.2',
      'custom:default',
    ];
  } else if (complexity === 'simple') {
    ladder = [
      'gemini-2.0-flash',
      'llama-3.1-8b-instant',
      'gpt-4o-mini',
      'claude-3-5-haiku-20241022',
      'mistralai/mistral-7b-instruct:free',
      'ollama:llama3.2',
      'custom:default',
    ];
  } else {
    ladder = [
      'gemini-2.0-flash',
      'llama-3.3-70b-versatile',
      'gpt-4o-mini',
      'claude-3-5-sonnet-20241022',
      'meta-llama/llama-3.3-70b-instruct:free',
      'ollama:llama3.2',
      'custom:default',
    ];
  }

  for (const candidateId of ladder) {
    const desc = getModelDescriptor(candidateId);
    if (desc.provider === 'native') continue;
    if (!status[desc.provider]) continue;
    if (isCircuitOpen(desc.provider)) continue;

    return {
      modelId: desc.id,
      descriptor: desc,
      routingMode: 'auto',
      reason: `Auto-routed (${complexity}/${capability}): ${params.classification.reason}`,
      isFallback: false,
    };
  }

  const nativeDesc = getModelDescriptor('apexai-native-v2');
  return {
    modelId: nativeDesc.id,
    descriptor: nativeDesc,
    routingMode: 'auto',
    reason: 'No external LLM provider configured or circuit healthy; using honest local fallback.',
    isFallback: true,
  };
}

/**
 * Pure safe recursive-descent arithmetic evaluator (never uses eval or new Function).
 */
export function evaluateSafeArithmetic(expression: string): number {
  const clean = expression.replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(clean) || clean.length > 80) {
    throw new Error('Only basic arithmetic (+, -, *, /, parentheses, digits) is supported.');
  }

  let pos = 0;

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < clean.length && (clean[pos] === '+' || clean[pos] === '-')) {
      const op = clean[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (pos < clean.length && (clean[pos] === '*' || clean[pos] === '/')) {
      const op = clean[pos++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) throw new Error('Division by zero.');
        val /= rhs;
      } else {
        val *= rhs;
      }
    }
    return val;
  }

  function parseFactor(): number {
    if (clean[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (clean[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (clean[pos] === '(') {
      pos++;
      const inside = parseExpression();
      if (clean[pos] !== ')') throw new Error('Mismatched parentheses.');
      pos++;
      return inside;
    }
    const start = pos;
    while (pos < clean.length && /[0-9.]/.test(clean[pos])) {
      pos++;
    }
    if (start === pos) throw new Error('Unexpected character in expression.');
    const num = Number(clean.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('Invalid number.');
    return num;
  }

  const result = parseExpression();
  if (pos !== clean.length) {
    throw new Error('Malformed arithmetic expression.');
  }
  return result;
}

export const BUILTIN_SAFE_TOOLS: AIToolDefinition[] = [
  {
    name: 'evaluate_math',
    description: 'Compute exact arithmetic calculations (+, -, *, /, parentheses).',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: 'Arithmetic expression, e.g. (1250 * 1.15) - 300' },
      },
      required: ['expression'],
    },
    requiresConfirmation: false,
    execute: (args) => {
      const expr = String(args.expression || '');
      const result = evaluateSafeArithmetic(expr);
      return JSON.stringify({ expression: expr, result });
    },
  },
  {
    name: 'get_current_utc_time',
    description: 'Get the current authoritative server UTC timestamp and ISO date.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
    requiresConfirmation: false,
    execute: () => JSON.stringify({ utcIso: new Date().toISOString() }),
  },
];

export async function executeToolCall(
  tools: AIToolDefinition[],
  invocation: ToolCallInvocation,
  approvedToolNames: Set<string> = new Set()
): Promise<ToolExecutionResult> {
  const tool = tools.find((t) => t.name === invocation.name);
  if (!tool) {
    return {
      callId: invocation.id,
      toolName: invocation.name,
      status: 'not_found',
      output: `Tool "${invocation.name}" is not registered.`,
    };
  }

  if (tool.requiresConfirmation && !approvedToolNames.has(tool.name)) {
    return {
      callId: invocation.id,
      toolName: tool.name,
      status: 'requires_confirmation',
      output: `User permission is required before running "${tool.name}".`,
    };
  }

  try {
    const out = await tool.execute(invocation.arguments);
    return {
      callId: invocation.id,
      toolName: tool.name,
      status: 'executed',
      output: out,
    };
  } catch (err) {
    return {
      callId: invocation.id,
      toolName: tool.name,
      status: 'error',
      output: (err as Error).message || 'Tool execution error.',
    };
  }
}

/**
 * Executes a non-streaming structured OpenAI-compatible tool-calling loop with bounded iterations.
 */
export async function runToolCallingInference(params: {
  messages: ChatMessagePayload[];
  systemPrompt: string;
  tools?: AIToolDefinition[];
  approvedToolNames?: Set<string>;
  maxIterations?: number;
  abortSignal?: AbortSignal;
}): Promise<{
  text: string;
  toolResults: ToolExecutionResult[];
  pendingConfirmation?: ToolExecutionResult;
  modelUsed: string;
}> {
  const tools = params.tools || BUILTIN_SAFE_TOOLS;
  const maxIterations = Math.min(4, Math.max(1, params.maxIterations || 3));
  const apiKey = process.env.OPENAI_API_KEY?.trim();

  if (!apiKey || apiKey.includes('your-openai')) {
    throw new Error('Structured provider tool-calling loop requires OPENAI_API_KEY configured.');
  }

  const client = new OpenAI({
    apiKey,
    baseURL: process.env.OPENAI_BASE_URL?.trim() || undefined,
    timeout: 30000,
    maxRetries: 1,
  });

  const modelId = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
  const conversation: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: 'system', content: params.systemPrompt },
    ...params.messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
  ];

  const openAITools: OpenAI.Chat.Completions.ChatCompletionTool[] = tools.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));

  const toolResults: ToolExecutionResult[] = [];

  for (let step = 0; step < maxIterations; step++) {
    const completion = await client.chat.completions.create(
      {
        model: modelId,
        messages: conversation,
        tools: openAITools,
        tool_choice: 'auto',
      },
      { signal: params.abortSignal }
    );

    const msg = completion.choices[0]?.message;
    if (!msg) break;

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      return {
        text: msg.content || '',
        toolResults,
        modelUsed: modelId,
      };
    }

    conversation.push(msg);

    for (const tc of msg.tool_calls) {
      if (tc.type !== 'function') continue;
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}');
      } catch {}

      const execRes = await executeToolCall(
        tools,
        { id: tc.id, name: tc.function.name, arguments: parsedArgs },
        params.approvedToolNames
      );
      toolResults.push(execRes);

      if (execRes.status === 'requires_confirmation') {
        return {
          text: execRes.output,
          toolResults,
          pendingConfirmation: execRes,
          modelUsed: modelId,
        };
      }

      conversation.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: execRes.output,
      });
    }
  }

  return {
    text: 'Reached maximum tool iterations without a final text completion.',
    toolResults,
    modelUsed: modelId,
  };
}

/**
 * Primary Intelligence Orchestrator entry point used by chat and agent pipelines.
 */
export async function executeIntelligenceTurn(params: {
  messages: ChatMessagePayload[];
  requestedModelId: string;
  systemPrompt?: string;
  abortSignal?: AbortSignal;
  hasImages?: boolean;
  hasAttachments?: boolean;
  hasWebSearch?: boolean;
  analysis?: ConversationalAnalysis;
  fallbackContext?: {
    knowledgeContext?: string;
    webSearchSummary?: string;
  };
}) {
  const lastUserContent = [...params.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const analysis = params.analysis || detectLanguageAndIntent(lastUserContent);

  const classification = classifyTaskComplexity({
    prompt: lastUserContent,
    hasImages: params.hasImages,
    hasAttachments: params.hasAttachments,
    hasWebSearch: params.hasWebSearch,
    historyLength: params.messages.length,
    analysis,
  });

  const decision = selectOptimalModelForTask({
    classification,
    requestedModelId: params.requestedModelId,
  });

  const streamResult = await dispatchStreamInference(
    params.messages,
    decision.modelId,
    params.abortSignal,
    params.systemPrompt || SYSTEM_PROMPTS.chat,
    {
      analysis,
      knowledgeContext: params.fallbackContext?.knowledgeContext,
      webSearchSummary: params.fallbackContext?.webSearchSummary,
    }
  );

  return {
    ...streamResult,
    classification,
    routingMode: decision.routingMode,
    routingReason: decision.reason,
  };
}
