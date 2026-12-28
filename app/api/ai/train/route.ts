import { NextRequest, NextResponse } from 'next/server';
import {
  addBehavioralExample,
  addBehavioralRule,
  BehavioralConfigState,
  BehavioralExample,
  deleteBehavioralExample,
  deleteBehavioralRule,
  evaluateResponseQuality,
  ExampleCategory,
  exportOpenAIJsonl,
  getBehavioralConfig,
  hydrateBehavioralConfig,
  importBehavioralExamples,
  restoreBehavioralVersion,
  updateBehavioralExample,
  updateSystemInstructions,
} from '@/lib/ai/behavioral-config';
import { sanitizeText } from '@/lib/security';
import { dispatchInferenceOnce, isOpenAIConfigured } from '@/lib/ai/providers';
import { buildIntelligentSystemPrompt, detectLanguageAndIntent } from '@/lib/ai/conversation-intelligence';
import { requireAuthIfConfigured, type ServerAuthResult } from '@/lib/supabase/server';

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

async function loadUserBehavioralConfig(
  auth: Extract<ServerAuthResult, { authorized: true }>
): Promise<BehavioralConfigState> {
  if (!auth.supabase || auth.isLocalMode) {
    return getBehavioralConfig(auth.userId);
  }

  try {
    const { data } = await auth.supabase
      .from('behavioral_configs')
      .select('version, label, system_instructions, rules, examples, created_at')
      .eq('user_id', auth.userId)
      .order('version', { ascending: false })
      .limit(20);

    if (Array.isArray(data) && data.length > 0) {
      const latest = data[0];
      return hydrateBehavioralConfig(auth.userId, {
        activeVersion: latest.version,
        systemInstructions: latest.system_instructions,
        customRules: Array.isArray(latest.rules) ? latest.rules.map(String) : [],
        examples: Array.isArray(latest.examples) ? (latest.examples as BehavioralExample[]) : [],
        versions: data.map((row) => ({
          version: row.version,
          label: row.label,
          systemInstructions: row.system_instructions,
          rulesCount: Array.isArray(row.rules) ? row.rules.length : 0,
          examplesCount: Array.isArray(row.examples) ? row.examples.length : 0,
          rules: Array.isArray(row.rules) ? row.rules.map(String) : [],
          examples: Array.isArray(row.examples) ? (row.examples as BehavioralExample[]) : [],
          createdAt: row.created_at,
        })),
      });
    }
  } catch {
    // Table may not exist yet before running migrations
  }

  return getBehavioralConfig(auth.userId);
}

async function persistUserBehavioralConfig(
  auth: Extract<ServerAuthResult, { authorized: true }>,
  state: BehavioralConfigState,
  label: string
): Promise<void> {
  if (!auth.supabase || auth.isLocalMode) return;
  try {
    await auth.supabase.from('behavioral_configs').insert({
      user_id: auth.userId,
      version: state.activeVersion,
      label,
      system_instructions: state.systemInstructions,
      rules: state.customRules,
      examples: state.examples,
      is_active: true,
    });
  } catch {
    // Non-blocking fallback
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireAuthIfConfigured();
  if (!auth.authorized) {
    return auth.response;
  }

  const state = await loadUserBehavioralConfig(auth);
  const { searchParams } = new URL(req.url);
  if (searchParams.get('format') === 'jsonl') {
    const jsonl = exportOpenAIJsonl(auth.userId);
    return new Response(jsonl, {
      headers: {
        'Content-Type': 'application/jsonl',
        'Content-Disposition': 'attachment; filename="apexai-finetune-dataset.jsonl"',
      },
    });
  }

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
    const auth = await requireAuthIfConfigured();
    if (!auth.authorized) {
      return auth.response;
    }

    await loadUserBehavioralConfig(auth);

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
      const config = updateSystemInstructions(instructions, auth.userId);
      await persistUserBehavioralConfig(auth, config, 'Updated System Instructions');
      return NextResponse.json({ success: true, config });
    }

    if (type === 'rule') {
      const rule = sanitizeText(body.rule || '', 500);
      if (!rule) {
        return NextResponse.json({ error: 'Please provide a non-empty behavioral rule.' }, { status: 400 });
      }
      const config = addBehavioralRule(rule, auth.userId);
      await persistUserBehavioralConfig(auth, config, 'Added Behavioral Rule');
      return NextResponse.json({ success: true, config });
    }

    if (type === 'restore') {
      const ver = Number(body.version);
      const restored = restoreBehavioralVersion(ver, auth.userId);
      if (!restored) {
        return NextResponse.json({ error: `Version v${ver} not found.` }, { status: 404 });
      }
      await persistUserBehavioralConfig(auth, restored, `Restored from v${ver}`);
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
        })),
        auth.userId
      );
      const config = getBehavioralConfig(auth.userId);
      if (count > 0) {
        await persistUserBehavioralConfig(auth, config, `Imported ${count} dataset examples`);
      }
      return NextResponse.json({ success: true, importedCount: count, config });
    }

    if (type === 'compare') {
      const testPrompt = sanitizeText(body.prompt || '', 4000);
      const modelA = sanitizeText(body.modelA || 'gemini-2.0-flash', 100);
      const modelB = sanitizeText(body.modelB || 'llama-3.3-70b-versatile', 100);
      if (!testPrompt) {
        return NextResponse.json({ error: 'Playground prompt is required.' }, { status: 400 });
      }

      const cfg = getBehavioralConfig(auth.userId);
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

    const prompt = sanitizeText(body.prompt || '', 5000);
    const completion = sanitizeText(body.completion || '', 15000);
    if (!prompt || !completion) {
      return NextResponse.json({ error: 'Both prompt and expected completion are required.' }, { status: 400 });
    }

    const cat = VALID_CATEGORIES.includes(body.category) ? (body.category as ExampleCategory) : 'general';

    if (type === 'edit_example' && body.id) {
      const updated = updateBehavioralExample(String(body.id), cat, prompt, completion, auth.userId);
      if (!updated) {
        return NextResponse.json({ error: 'Example not found.' }, { status: 404 });
      }
      const config = getBehavioralConfig(auth.userId);
      await persistUserBehavioralConfig(auth, config, `Edited example ${String(body.id).slice(0, 8)}`);
      return NextResponse.json({ success: true, example: updated, config });
    }

    const created = addBehavioralExample(cat, prompt, completion, auth.userId);
    const config = getBehavioralConfig(auth.userId);
    await persistUserBehavioralConfig(auth, config, `Added ${cat} few-shot example`);
    return NextResponse.json({ success: true, example: created, config });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || 'Operation failed.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuthIfConfigured();
    if (!auth.authorized) {
      return auth.response;
    }

    await loadUserBehavioralConfig(auth);
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const ruleIndex = searchParams.get('ruleIndex');

    if (ruleIndex !== null) {
      const config = deleteBehavioralRule(Number(ruleIndex), auth.userId);
      await persistUserBehavioralConfig(auth, config, 'Removed Behavioral Rule');
      return NextResponse.json({ success: true, config });
    }

    if (!id) {
      return NextResponse.json({ error: 'Missing id or ruleIndex parameter.' }, { status: 400 });
    }

    const config = deleteBehavioralExample(id, auth.userId);
    await persistUserBehavioralConfig(auth, config, 'Deleted few-shot example');
    return NextResponse.json({ success: true, config });
  } catch (err: unknown) {
    return NextResponse.json({ error: (err as Error).message || 'Delete failed.' }, { status: 500 });
  }
}
