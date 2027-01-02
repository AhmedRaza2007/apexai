import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { getBehavioralConfig } from '@/lib/ai/behavioral-config';
import {
  checkProvidersHealth,
  getProviderStatus,
  getRecommendedAvailableModelId,
  isAnyExternalLLMConfigured,
  SUPPORTED_MODELS,
} from '@/lib/ai/providers';
import { getProviderCircuitStates } from '@/lib/ai/circuit-breaker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const runHealthProbe = searchParams.get('check') === 'health';

  const providersStatus = getProviderStatus();
  const anyLLM = isAnyExternalLLMConfigured();
  const cfg = getBehavioralConfig();
  const dbReady = isSupabaseConfigured();

  const health = runHealthProbe ? await checkProvidersHealth() : undefined;

  return NextResponse.json({
    ai: {
      configured: anyLLM,
      mode: anyLLM ? 'external-llm-active' : 'rule-based-fallback-only',
      recommendedModel: getRecommendedAvailableModelId(),
      providers: providersStatus,
      circuits: getProviderCircuitStates(),
      supportedModels: SUPPORTED_MODELS,
      health,
      behavioralConfig: {
        activeVersion: cfg.activeVersion,
        rulesCount: cfg.customRules.length,
        examplesCount: cfg.examples.length,
      },
    },
    database: {
      configured: dbReady,
      type: dbReady ? 'Supabase PostgreSQL (RLS Enabled)' : 'Local Client Scoped Mode',
    },
    timestamp: new Date().toISOString(),
  });
}
