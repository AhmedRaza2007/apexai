// ApexAI Behavioral Configuration, Few-Shot Guidance & Real Evaluation Engine (Phase 6)
// Explicitly separates System Instructions, Behavioral Rules, Few-Shot Examples, RAG, and Provider Fine-Tuning.
// NEVER fakes neural training epochs, alignment percentages, or weight updates.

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

const serverState: BehavioralConfigState = {
  activeVersion: 1,
  systemInstructions:
    'Act as a reliable, multilingual general-purpose AI assistant and senior business & software architect.',
  customRules: [...initialRules],
  examples: [...initialExamples],
  versions: [
    {
      version: 1,
      label: 'Initial Baseline Config',
      systemInstructions:
        'Act as a reliable, multilingual general-purpose AI assistant and senior business & software architect.',
      rulesCount: initialRules.length,
      examplesCount: initialExamples.length,
      rules: [...initialRules],
      examples: [...initialExamples],
      createdAt: new Date().toISOString(),
    },
  ],
  updatedAt: new Date().toISOString(),
};

export function getBehavioralConfig(): BehavioralConfigState {
  return serverState;
}

function snapshotVersion(label: string) {
  const nextVer = serverState.versions.length > 0 ? serverState.versions[0].version + 1 : 1;
  serverState.activeVersion = nextVer;
  serverState.updatedAt = new Date().toISOString();
  serverState.versions.unshift({
    version: nextVer,
    label,
    systemInstructions: serverState.systemInstructions,
    rulesCount: serverState.customRules.length,
    examplesCount: serverState.examples.length,
    rules: [...serverState.customRules],
    examples: serverState.examples.map((e) => ({ ...e })),
    createdAt: serverState.updatedAt,
  });
  if (serverState.versions.length > 20) {
    serverState.versions.length = 20;
  }
}

export function updateSystemInstructions(instructions: string): BehavioralConfigState {
  serverState.systemInstructions = instructions.trim();
  snapshotVersion('Updated System Instructions');
  return serverState;
}

export function addBehavioralRule(rule: string): BehavioralConfigState {
  const clean = rule.trim();
  if (clean && !serverState.customRules.includes(clean)) {
    serverState.customRules = [...serverState.customRules, clean];
    snapshotVersion('Added Behavioral Rule');
  }
  return serverState;
}

export function deleteBehavioralRule(index: number): BehavioralConfigState {
  if (index >= 0 && index < serverState.customRules.length) {
    serverState.customRules = serverState.customRules.filter((_, i) => i !== index);
    snapshotVersion('Removed Behavioral Rule');
  }
  return serverState;
}

export function addBehavioralExample(
  category: ExampleCategory,
  prompt: string,
  completion: string
): BehavioralExample {
  const now = new Date().toISOString();
  const item: BehavioralExample = {
    id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category,
    prompt: prompt.trim(),
    completion: completion.trim(),
    createdAt: now,
    updatedAt: now,
  };
  serverState.examples = [item, ...serverState.examples];
  snapshotVersion(`Added ${category} few-shot example`);
  return item;
}

export function updateBehavioralExample(
  id: string,
  category: ExampleCategory,
  prompt: string,
  completion: string
): BehavioralExample | null {
  const target = serverState.examples.find((e) => e.id === id);
  if (!target) return null;

  const updated: BehavioralExample = {
    ...target,
    category,
    prompt: prompt.trim(),
    completion: completion.trim(),
    updatedAt: new Date().toISOString(),
  };

  serverState.examples = serverState.examples.map((e) => (e.id === id ? updated : e));
  snapshotVersion(`Edited example ${id.slice(0, 8)}`);
  return updated;
}

export function deleteBehavioralExample(id: string): BehavioralConfigState {
  serverState.examples = serverState.examples.filter((e) => e.id !== id);
  snapshotVersion('Deleted few-shot example');
  return serverState;
}

export function restoreBehavioralVersion(versionNumber: number): BehavioralConfigState | null {
  const target = serverState.versions.find((v) => v.version === versionNumber);
  if (!target) return null;

  serverState.systemInstructions = target.systemInstructions;
  serverState.customRules = [...target.rules];
  serverState.examples = target.examples.map((e) => ({ ...e }));
  snapshotVersion(`Restored from v${versionNumber}`);
  return serverState;
}

export function importBehavioralExamples(
  items: Array<{ category?: string; prompt: string; completion: string }>
): number {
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
    serverState.examples = [...newEntries, ...serverState.examples];
    snapshotVersion(`Imported ${imported} dataset examples`);
  }
  return imported;
}

export function exportOpenAIJsonl(): string {
  return serverState.examples
    .map((ex) =>
      JSON.stringify({
        messages: [
          { role: 'system', content: serverState.systemInstructions },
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
