import { NextRequest, NextResponse } from 'next/server';
import {
  addBehavioralExample,
  addBehavioralRule,
  deleteBehavioralExample,
  deleteBehavioralRule,
  evaluateResponseQuality,
  ExampleCategory,
  exportOpenAIJsonl,
  getBehavioralConfig,
  importBehavioralExamples,
  restoreBehavioralVersion,
  updateBehavioralExample,
  updateSystemInstructions,
} from '@/lib/ai/behavioral-config';
import { sanitizeText } from '@/lib/security';
import { dispatchInferenceOnce, isOpenAIConfigured } from '@/lib/ai/providers';
import { buildIntelligentSystemPrompt, detectLanguageAndIntent } from '@/lib/ai/conversation-intelligence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CATEGORIES: ExampleCategory[] = [
  'general',
  'coding',
  'email',
  'social',
  'product',
  'summary',
  'strategy',
];

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  if (searchParams.get('format') === 'jsonl') {
    const jsonl = exportOpenAIJsonl();
    return new Response(jsonl, {
      headers: {
        'Content-Type': 'application/jsonl',
        'Content-Disposition': 'attachment; filename="apexai-finetune-dataset.jsonl"',
      },
    });
  }

  const state = getBehavioralConfig();
  return NextResponse.json({
    success: true,
    mode: 'behavioral-configuration-and-few-shot',
    fineTuningAvailable: isOpenAIConfigured(),
    fineTuningNote: isOpenAIConfigured()
      ? 'OpenAI JSONL export ready for supervised fine-tuning jobs.'
      : 'Neural weight fine-tuning requires OPENAI_API_KEY. Edits below configure runtime system instructions, behavioral rules, and few-shot guidance.',
    config: state,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request payload.' }, { status: 400 });
    }

    const { type = 'example' } = body;

    if (type === 'instructions') {
      const instructions = sanitizeText(body.systemInstructions || '', 3000);
      if (!instructions) {
        return NextResponse.json({ error: 'System instructions cannot be empty.' }, { status: 400 });
      }
      const config = updateSystemInstructions(instructions);
      return NextResponse.json({ success: true, config });
    }

    if (type === 'rule') {
      const rule = sanitizeText(body.rule || '', 500);
      if (!rule) {
        return NextResponse.json({ error: 'Please provide a non-empty behavioral rule.' }, { status: 400 });
      }
      const config = addBehavioralRule(rule);
      return NextResponse.json({ success: true, config });
    }

    if (type === 'restore') {
      const ver = Number(body.version);
      const restored = restoreBehavioralVersion(ver);
      if (!restored) {
        return NextResponse.json({ error: `Version v${ver} not found.` }, { status: 404 });
      }
      return NextResponse.json({ success: true, config: restored });
    }

    if (type === 'import') {
      if (!Array.isArray(body.items)) {
        return NextResponse.json({ error: 'Import payload must include an items array.' }, { status: 400 });
      }
      const count = importBehavioralExamples(
        body.items.slice(0, 100).map((it: { category?: string; prompt?: string; completion?: string }) => ({
          category: it?.category,
          prompt: sanitizeText(it?.prompt || '', 4000),
          completion: sanitizeText(it?.completion || '', 12000),
        }))
      );
      return NextResponse.json({ success: true, importedCount: count, config: getBehavioralConfig() });
    }

    if (type === 'compare') {
      const testPrompt = sanitizeText(body.prompt || '', 4000);
      const modelA = sanitizeText(body.modelA || 'gemini-2.0-flash', 100);
      const modelB = sanitizeText(body.modelB || 'llama-3.3-70b-versatile', 100);
      if (!testPrompt) {
        return NextResponse.json({ error: 'Playground prompt is required.' }, { status: 400 });
      }

      const cfg = getBehavioralConfig();
      const analysis = detectLanguageAndIntent(testPrompt);
      const systemPrompt = buildIntelligentSystemPrompt({
        analysis,
        customInstructions: cfg.systemInstructions,
        behavioralRules: cfg.customRules,
        fewShotExamples: cfg.examples.slice(0, 4),
      });

      const [resA, resB] = await Promise.all([
        dispatchInferenceOnce([{ role: 'user', content: testPrompt }], modelA, systemPrompt, req.signal),
        dispatchInferenceOnce([{ role: 'user', content: testPrompt }], modelB, systemPrompt, req.signal),
      ]);

      return NextResponse.json({
        success: true,
        comparisons: [
          {
            slot: 'A',
            requestedModel: modelA,
            text: resA.text,
            fallbackTriggered: resA.fallbackTriggered,
            fallbackReason: resA.fallbackReason,
            metrics: evaluateResponseQuality(resA.text, resA.latencyMs, resA.modelUsed, resA.providerName, resA.isRealLLM),
          },
          {
            slot: 'B',
            requestedModel: modelB,
            text: resB.text,
            fallbackTriggered: resB.fallbackTriggered,
            fallbackReason: resB.fallbackReason,
            metrics: evaluateResponseQuality(resB.text, resB.latencyMs, resB.modelUsed, resB.providerName, resB.isRealLLM),
          },
        ],
      });
    }

    // Add or Edit example
    const prompt = sanitizeText(body.prompt || '', 5000);
    const completion = sanitizeText(body.completion || '', 15000);
    if (!prompt || !completion) {
      return NextResponse.json({ error: 'Both prompt and expected completion are required.' }, { status: 400 });
    }

    const cat = VALID_CATEGORIES.includes(body.category) ? (body.category as ExampleCategory) : 'general';

    if (type === 'edit_example' && body.id) {
      const updated = updateBehavioralExample(String(body.id), cat, prompt, completion);
      if (!updated) {
        return NextResponse.json({ error: 'Example not found.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, example: updated, config: getBehavioralConfig() });
    }

    const created = addBehavioralExample(cat, prompt, completion);
    return NextResponse.json({ success: true, example: created, config: getBehavioralConfig() });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || 'Operation failed.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const ruleIndex = searchParams.get('ruleIndex');

    if (ruleIndex !== null) {
      const config = deleteBehavioralRule(Number(ruleIndex));
      return NextResponse.json({ success: true, config });
    }

    if (!id) {
      return NextResponse.json({ error: 'Missing id or ruleIndex parameter.' }, { status: 400 });
    }

    const config = deleteBehavioralExample(id);
    return NextResponse.json({ success: true, config });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || 'Delete failed.' }, { status: 500 });
  }
}
