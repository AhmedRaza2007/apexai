// ApexAI Behavioral Configuration, Few-Shot Guidance & Real Evaluation Engine (Phase 6 + Phase 3 Per-User Isolation)
// Explicitly separates System Instructions, Behavioral Rules, Few-Shot Examples, RAG, and Provider Fine-Tuning.
// NEVER fakes neural training epochs, alignment percentages, or weight updates.
// Strictly scoped by userScopeKey so user behavioral rules/examples never leak across tenants.

export type ExampleCategory = 'general' | 'coding' | 'email' | 'social' | 'product' | 'summary' | 'strategy';

export interface BehavioralExample {
  id: string;
  category: ExampleCategory;
  prompt: string;
  completion: string;
  createdAt: string;
  updatedAt: string;
}

export interface BehavioralVersion {
  version: number;
  label: string;
  systemInstructions: string;
  rulesCount: number;
  examplesCount: number;
  rules: string[];
  examples: BehavioralExample[];
  createdAt: string;
}

export interface BehavioralConfigState {
  activeVersion: number;
  systemInstructions: string;
  customRules: string[];
  examples: BehavioralExample[];
  versions: BehavioralVersion[];
  updatedAt: string;
}

export interface RealEvaluationMetrics {
  latencyMs: number;
  wordCount: number;
  estimatedTokens: number;
  hasCodeBlocks: boolean;
  hasStructuredFormatting: boolean;
  isRealLLM: boolean;
  modelUsed: string;
  providerName: string;
}

const initialExamples: BehavioralExample[] = [
  {
    id: 'ex-strategy-1',
    category: 'strategy',
    prompt: 'How to expand enterprise B2B sales in healthcare?',
    completion:
      '### Healthcare B2B Expansion Playbook\n1. **HIPAA & SOC2 Compliance Validation**: Lead with verifiable security documentation.\n2. **Pilot Cohorts**: Offer 60-day structured proof-of-concept deployments with clinical KPI benchmarks.\n3. **Channel Partnerships**: Co-sell through established EHR integrators.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'ex-coding-1',
    category: 'coding',
    prompt: 'Write a safe async fetch helper in TypeScript',
    completion:
      '```typescript\nexport async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {\n  const res = await fetch(url, { signal });\n  if (!res.ok) throw new Error(`HTTP ${res.status}`);\n  return (await res.json()) as T;\n}\n```',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const initialRules: string[] = [
  'Match the user language naturally (English, Urdu, Roman Urdu, Hindi, or mixed).',
  'Structure multi-step answers cleanly with Markdown headings, lists, and fenced code blocks.',
  'Never fabricate citations, test runs, or external API results.',
];

const scopedStates = new Map<string, BehavioralConfigState>();

function normalizeScopeKey(userId?: string): string {
  const clean = (userId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean || 'default';
}

function createInitialState(): BehavioralConfigState {
  const now = new Date().toISOString();
  const baseInstructions =
    'Act as a reliable, multilingual general-purpose AI assistant and senior business & software architect.';
  const rulesCopy = [...initialRules];
  const examplesCopy = initialExamples.map((e) => ({ ...e }));

  return {
    activeVersion: 1,
    systemInstructions: baseInstructions,
    customRules: rulesCopy,
    examples: examplesCopy,
    versions: [
      {
        version: 1,
        label: 'Initial Baseline Config',
        systemInstructions: baseInstructions,
        rulesCount: rulesCopy.length,
        examplesCount: examplesCopy.length,
        rules: [...rulesCopy],
        examples: examplesCopy.map((e) => ({ ...e })),
        createdAt: now,
      },
    ],
    updatedAt: now,
  };
}

export function getBehavioralConfig(userId?: string): BehavioralConfigState {
  const key = normalizeScopeKey(userId);
  let state = scopedStates.get(key);
  if (!state) {
    state = createInitialState();
    scopedStates.set(key, state);
  }
  return state;
}

export function hydrateBehavioralConfig(
  userId: string,
  partial: {
    activeVersion?: number;
    systemInstructions?: string;
    customRules?: string[];
    examples?: BehavioralExample[];
    versions?: BehavioralVersion[];
  }
): BehavioralConfigState {
  const state = getBehavioralConfig(userId);
  if (typeof partial.systemInstructions === 'string' && partial.systemInstructions.trim()) {
    state.systemInstructions = partial.systemInstructions.trim();
  }
  if (Array.isArray(partial.customRules)) {
    state.customRules = partial.customRules.map(String);
  }
  if (Array.isArray(partial.examples)) {
    state.examples = partial.examples;
  }
  if (Array.isArray(partial.versions) && partial.versions.length > 0) {
    state.versions = partial.versions.slice(0, 20);
  }
  if (typeof partial.activeVersion === 'number' && partial.activeVersion > 0) {
    state.activeVersion = partial.activeVersion;
  }
  state.updatedAt = new Date().toISOString();
  return state;
}

function snapshotVersion(state: BehavioralConfigState, label: string) {
  const nextVer = state.versions.length > 0 ? state.versions[0].version + 1 : 1;
  state.activeVersion = nextVer;
  state.updatedAt = new Date().toISOString();
  state.versions.unshift({
    version: nextVer,
    label,
    systemInstructions: state.systemInstructions,
    rulesCount: state.customRules.length,
    examplesCount: state.examples.length,
    rules: [...state.customRules],
    examples: state.examples.map((e) => ({ ...e })),
    createdAt: state.updatedAt,
  });
  if (state.versions.length > 20) {
    state.versions.length = 20;
  }
}

export function updateSystemInstructions(instructions: string, userId?: string): BehavioralConfigState {
  const state = getBehavioralConfig(userId);
  state.systemInstructions = instructions.trim();
  snapshotVersion(state, 'Updated System Instructions');
  return state;
}

export function addBehavioralRule(rule: string, userId?: string): BehavioralConfigState {
  const state = getBehavioralConfig(userId);
  const clean = rule.trim();
  if (clean && !state.customRules.includes(clean)) {
    state.customRules = [...state.customRules, clean];
    snapshotVersion(state, 'Added Behavioral Rule');
  }
  return state;
}

export function deleteBehavioralRule(index: number, userId?: string): BehavioralConfigState {
  const state = getBehavioralConfig(userId);
  if (index >= 0 && index < state.customRules.length) {
    state.customRules = state.customRules.filter((_, i) => i !== index);
    snapshotVersion(state, 'Removed Behavioral Rule');
  }
  return state;
}

export function addBehavioralExample(
  category: ExampleCategory,
  prompt: string,
  completion: string,
  userId?: string
): BehavioralExample {
  const state = getBehavioralConfig(userId);
  const now = new Date().toISOString();
  const item: BehavioralExample = {
    id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category,
    prompt: prompt.trim(),
    completion: completion.trim(),
    createdAt: now,
    updatedAt: now,
  };
  state.examples = [item, ...state.examples];
  snapshotVersion(state, `Added ${category} few-shot example`);
  return item;
}

export function updateBehavioralExample(
  id: string,
  category: ExampleCategory,
  prompt: string,
  completion: string,
  userId?: string
): BehavioralExample | null {
  const state = getBehavioralConfig(userId);
  const target = state.examples.find((e) => e.id === id);
  if (!target) return null;

  const updated: BehavioralExample = {
    ...target,
    category,
    prompt: prompt.trim(),
    completion: completion.trim(),
    updatedAt: new Date().toISOString(),
  };

  state.examples = state.examples.map((e) => (e.id === id ? updated : e));
  snapshotVersion(state, `Edited example ${id.slice(0, 8)}`);
  return updated;
}

export function deleteBehavioralExample(id: string, userId?: string): BehavioralConfigState {
  const state = getBehavioralConfig(userId);
  state.examples = state.examples.filter((e) => e.id !== id);
  snapshotVersion(state, 'Deleted few-shot example');
  return state;
}

export function restoreBehavioralVersion(versionNumber: number, userId?: string): BehavioralConfigState | null {
  const state = getBehavioralConfig(userId);
  const target = state.versions.find((v) => v.version === versionNumber);
  if (!target) return null;

  state.systemInstructions = target.systemInstructions;
  state.customRules = [...target.rules];
  state.examples = target.examples.map((e) => ({ ...e }));
  snapshotVersion(state, `Restored from v${versionNumber}`);
  return state;
}

export function importBehavioralExamples(
  items: Array<{ category?: string; prompt: string; completion: string }>,
  userId?: string
): number {
  const state = getBehavioralConfig(userId);
  const validCategories: ExampleCategory[] = [
    'general',
    'coding',
    'email',
    'social',
    'product',
    'summary',
    'strategy',
  ];
  let imported = 0;
  const now = new Date().toISOString();
  const newEntries: BehavioralExample[] = [];

  for (const item of items) {
    if (!item?.prompt?.trim() || !item?.completion?.trim()) continue;
    const cat = validCategories.includes(item.category as ExampleCategory)
      ? (item.category as ExampleCategory)
      : 'general';
    newEntries.push({
      id: `ex-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category: cat,
      prompt: item.prompt.trim(),
      completion: item.completion.trim(),
      createdAt: now,
      updatedAt: now,
    });
    imported += 1;
  }

  if (imported > 0) {
    state.examples = [...newEntries, ...state.examples];
    snapshotVersion(state, `Imported ${imported} dataset examples`);
  }
  return imported;
}

export function exportOpenAIJsonl(userId?: string): string {
  const state = getBehavioralConfig(userId);
  return state.examples
    .map((ex) =>
      JSON.stringify({
        messages: [
          { role: 'system', content: state.systemInstructions },
          { role: 'user', content: ex.prompt },
          { role: 'assistant', content: ex.completion },
        ],
      })
    )
    .join('\n');
}

export function evaluateResponseQuality(
  responseText: string,
  latencyMs: number,
  modelUsed: string,
  providerName: string,
  isRealLLM: boolean
): RealEvaluationMetrics {
  const words = responseText.trim() ? responseText.trim().split(/\s+/).length : 0;
  return {
    latencyMs,
    wordCount: words,
    estimatedTokens: Math.max(1, Math.ceil(responseText.length / 4)),
    hasCodeBlocks: /```[\s\S]*?```/.test(responseText),
    hasStructuredFormatting: /(^#{1,4}\s|^[-*]\s|^\d+\.\s|\|.+\|)/m.test(responseText),
    isRealLLM,
    modelUsed,
    providerName,
  };
}
