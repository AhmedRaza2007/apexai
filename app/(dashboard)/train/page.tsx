'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Cpu,
  BookOpen,
  Plus,
  Trash2,
  CheckCircle2,
  Edit2,
  Download,
  Upload,
  Info,
  RefreshCw,
  GitCompare,
  History,
  Save,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import {
  BehavioralConfigState,
  BehavioralExample,
  ExampleCategory,
  RealEvaluationMetrics,
} from '@/lib/ai/behavioral-config';
import { SUPPORTED_MODELS } from '@/lib/ai/providers';

interface ComparisonSlot {
  slot: 'A' | 'B';
  requestedModel: string;
  text: string;
  fallbackTriggered: boolean;
  fallbackReason?: string;
  metrics: RealEvaluationMetrics;
}

export default function ModelTrainingStudioPage() {
  const [config, setConfig] = useState<BehavioralConfigState | null>(null);
  const [fineTuningAvailable, setFineTuningAvailable] = useState(false);
  const [fineTuningNote, setFineTuningNote] = useState('');
  const [activeTab, setActiveTab] = useState<'rules' | 'examples' | 'playground' | 'versions'>('rules');
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Instructions & Rules state
  const [instructionsInput, setInstructionsInput] = useState('');
  const [ruleInput, setRuleInput] = useState('');

  // Examples state
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [exCategory, setExCategory] = useState<ExampleCategory>('general');
  const [exPrompt, setExPrompt] = useState('');
  const [exCompletion, setExCompletion] = useState('');

  // Playground comparison state
  const [playPrompt, setPlayPrompt] = useState('How can a SaaS startup reduce enterprise churn? Explain concisely.');
  const [modelA, setModelA] = useState('gemini-2.0-flash');
  const [modelB, setModelB] = useState('llama-3.3-70b-versatile');
  const [comparisons, setComparisons] = useState<ComparisonSlot[]>([]);
  const [isComparing, setIsComparing] = useState(false);

  const showBanner = (type: 'success' | 'error', text: string) => {
    setStatusBanner({ type, text });
    setTimeout(() => setStatusBanner(null), 4500);
  };

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/ai/train');
      if (res.ok) {
        const data = await res.json();
        setConfig(data.config);
        setInstructionsInput(data.config?.systemInstructions || '');
        setFineTuningAvailable(Boolean(data.fineTuningAvailable));
        setFineTuningNote(data.fineTuningNote || '');
      }
    } catch (e) {
      console.warn('Failed to load behavioral config:', e);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchConfig();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchConfig]);

  const handleSaveInstructions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instructionsInput.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'instructions', systemInstructions: instructionsInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update instructions');
      setConfig(data.config);
      showBanner('success', `Saved System Instructions (v${data.config.activeVersion}).`);
    } catch (err) {
      showBanner('error', (err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleInput.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'rule', rule: ruleInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setConfig(data.config);
      setRuleInput('');
      showBanner('success', 'Behavioral rule added to runtime prompt pipeline.');
    } catch (err) {
      showBanner('error', (err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRule = async (idx: number) => {
    try {
      const res = await fetch(`/api/ai/train?ruleIndex=${idx}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) setConfig(data.config);
    } catch {}
  };

  const handleSaveExample = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exPrompt.trim() || !exCompletion.trim()) return;
    setIsSaving(true);
    try {
      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: editingId ? 'edit_example' : 'example',
          id: editingId || undefined,
          category: exCategory,
          prompt: exPrompt,
          completion: exCompletion,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setConfig(data.config);
      setEditingId(null);
      setExPrompt('');
      setExCompletion('');
      showBanner('success', editingId ? 'Updated few-shot example.' : 'Added few-shot guidance example.');
    } catch (err) {
      showBanner('error', (err as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  const startEditingExample = (ex: BehavioralExample) => {
    setEditingId(ex.id);
    setExCategory(ex.category);
    setExPrompt(ex.prompt);
    setExCompletion(ex.completion);
    setActiveTab('examples');
  };

  const handleDeleteExample = async (id: string) => {
    try {
      const res = await fetch(`/api/ai/train?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok) setConfig(data.config);
    } catch {}
  };

  const handleExportJson = () => {
    if (!config) return;
    const blob = new Blob([JSON.stringify(config.examples, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexai-examples-v${config.activeVersion}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportDataset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let items: Array<{ category?: string; prompt: string; completion: string }> = [];

      if (file.name.endsWith('.jsonl')) {
        for (const line of text.split('\n').filter(Boolean)) {
          const parsed = JSON.parse(line);
          if (Array.isArray(parsed.messages)) {
            const u = parsed.messages.find((m: { role: string }) => m.role === 'user')?.content || '';
            const a = parsed.messages.find((m: { role: string }) => m.role === 'assistant')?.content || '';
            if (u && a) items.push({ category: 'general', prompt: u, completion: a });
          }
        }
      } else {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) items = parsed;
      }

      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'import', items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setConfig(data.config);
      showBanner('success', `Imported ${data.importedCount} examples cleanly.`);
    } catch (err) {
      showBanner('error', `Import failed: ${(err as Error).message}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleCompareModels = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playPrompt.trim() || isComparing) return;
    setIsComparing(true);
    setComparisons([]);
    try {
      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'compare', prompt: playPrompt, modelA, modelB }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setComparisons(data.comparisons || []);
    } catch (err) {
      showBanner('error', (err as Error).message);
    } finally {
      setIsComparing(false);
    }
  };

  const handleRestoreVersion = async (version: number) => {
    try {
      const res = await fetch('/api/ai/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'restore', version }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setConfig(data.config);
      setInstructionsInput(data.config.systemInstructions);
      showBanner('success', `Restored behavioral configuration snapshot from v${version}.`);
    } catch (err) {
      showBanner('error', (err as Error).message);
    }
  };

  const filteredExamples = (config?.examples || []).filter(
    (ex) => categoryFilter === 'all' || ex.category === categoryFilter
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Behavioral &amp; Prompt Tuning Studio
            </h1>
            <Badge variant="info" className="flex items-center gap-1">
              <Cpu className="h-3 w-3" />
              <span>Behavioral Config v{config?.activeVersion || 1}</span>
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Configure System Instructions, Behavioral Rules, Few-Shot Examples, and compare live model outputs side-by-side.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/knowledge">
            <Button variant="outline" size="sm" leftIcon={<BookOpen className="h-3.5 w-3.5" />}>
              Knowledge Base (RAG)
            </Button>
          </Link>
        </div>
      </div>

      {/* Honest Architecture Disclosure Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-950/25 p-4 text-xs text-blue-200">
        <Info className="h-5 w-5 shrink-0 text-blue-400 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-white">
            Behavioral Configuration vs. Neural Model Fine-Tuning
          </p>
          <p className="leading-relaxed text-slate-300">
            Adding instructions, rules, and examples here applies <strong>Runtime Behavioral Configuration &amp; Few-Shot Guidance</strong>—it does not modify foundation model neural weights or simulate fake training epochs.{' '}
            {fineTuningNote}
          </p>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`flex items-center gap-2 rounded-xl border p-3 text-xs ${
            statusBanner.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
              : 'border-red-500/40 bg-red-950/30 text-red-200'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Honest Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-medium">Active Version</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-white">v{config?.activeVersion || 1}</div>
            <p className="text-[11px] text-slate-500">{config?.versions.length || 1} saved snapshots</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-medium">Behavioral Rules</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-white">{config?.customRules.length || 0}</div>
            <p className="text-[11px] text-slate-500">Injected into system context</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-medium">Few-Shot Examples</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-white">{config?.examples.length || 0}</div>
            <p className="text-[11px] text-slate-500">Style &amp; structure guidance</p>
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-slate-900/60">
          <CardHeader className="pb-1">
            <CardTitle className="text-xs text-slate-400 font-medium">Weight Fine-Tuning</CardTitle>
          </CardHeader>
          <CardContent>
            <div className={`text-sm font-bold ${fineTuningAvailable ? 'text-emerald-400' : 'text-amber-300'}`}>
              {fineTuningAvailable ? 'JSONL Export Ready' : 'Config Mode Only'}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              {fineTuningAvailable ? 'OpenAI SFT compatible' : 'No fine-tuning provider active'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'rules', label: 'System Instructions & Rules' },
          { id: 'examples', label: 'Few-Shot Dataset (Import / Export)' },
          { id: 'playground', label: 'Model Comparison Playground' },
          { id: 'versions', label: 'Version History' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: System Instructions & Rules */}
      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base text-white">1. Core System Instructions</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveInstructions} className="space-y-3">
                <textarea
                  rows={5}
                  value={instructionsInput}
                  onChange={(e) => setInstructionsInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white focus:border-blue-500 focus:outline-none"
                  placeholder="Define assistant persona, expertise, and baseline constraints..."
                />
                <Button type="submit" size="sm" variant="primary" disabled={isSaving} leftIcon={<Save className="h-3.5 w-3.5" />}>
                  Save System Instructions
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base text-white">2. Custom Behavioral Rules</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddRule} className="flex gap-2">
                <input
                  type="text"
                  value={ruleInput}
                  onChange={(e) => setRuleInput(e.target.value)}
                  placeholder="e.g. Always include security edge cases when writing SQL..."
                  className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                />
                <Button type="submit" size="sm" variant="primary" disabled={isSaving}>
                  <Plus className="h-4 w-4" />
                </Button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto">
                {(config?.customRules || []).map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 p-2.5 text-xs text-slate-300"
                  >
                    <span>
                      <strong className="text-blue-400">{idx + 1}.</strong> {rule}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(idx)}
                      aria-label="Remove rule"
                      className="text-slate-500 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: Few-Shot Examples */}
      {activeTab === 'examples' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 border-slate-800 bg-slate-900/60">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base text-white">
                  {editingId ? 'Edit Example' : 'Add Few-Shot Example'}
                </CardTitle>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setExPrompt('');
                      setExCompletion('');
                    }}
                    className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
                  >
                    <X className="h-3.5 w-3.5" /> Cancel
                  </button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveExample} className="space-y-3">
                <div>
                  <label className="text-[11px] font-medium text-slate-300 block mb-1">Category</label>
                  <select
                    value={exCategory}
                    onChange={(e) => setExCategory(e.target.value as ExampleCategory)}
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white focus:border-blue-500 focus:outline-none"
                  >
                    {['general', 'coding', 'strategy', 'email', 'social', 'product', 'summary'].map((c) => (
                      <option key={c} value={c}>
                        {c.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-300 block mb-1">Sample User Prompt</label>
                  <textarea
                    rows={3}
                    value={exPrompt}
                    onChange={(e) => setExPrompt(e.target.value)}
                    placeholder="e.g. Bhai ye API error debug karo..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-300 block mb-1">Ideal Assistant Output</label>
                  <textarea
                    rows={5}
                    value={exCompletion}
                    onChange={(e) => setExCompletion(e.target.value)}
                    placeholder="Provide the ideal tone, structure, and formatting..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <Button type="submit" size="sm" variant="primary" disabled={isSaving} className="w-full justify-center">
                  {editingId ? 'Save Changes' : 'Add Example to Guidance Set'}
                </Button>
              </form>

              {/* Import / Export Actions */}
              <div className="mt-4 pt-4 border-t border-slate-800 flex flex-wrap gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Import JSON / JSONL</span>
                  <input type="file" accept=".json,.jsonl" onChange={handleImportDataset} className="hidden" />
                </label>
                <Button type="button" size="sm" variant="outline" onClick={handleExportJson} leftIcon={<Download className="h-3.5 w-3.5" />}>
                  JSON
                </Button>
                <a
                  href="/api/ai/train?format=jsonl"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-blue-400 hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>OpenAI JSONL</span>
                </a>
              </div>
            </CardContent>
          </Card>

          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Dataset Examples ({filteredExamples.length})</h3>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300"
              >
                <option value="all">All Categories</option>
                {['general', 'coding', 'strategy', 'email', 'social', 'product', 'summary'].map((c) => (
                  <option key={c} value={c}>
                    {c.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              {filteredExamples.map((ex) => (
                <div key={ex.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="info" className="text-[10px]">
                      {ex.category}
                    </Badge>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditingExample(ex)}
                        aria-label="Edit example"
                        className="text-slate-400 hover:text-blue-400"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExample(ex.id)}
                        aria-label="Delete example"
                        className="text-slate-400 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs font-semibold text-white">{ex.prompt}</p>
                  <p className="text-xs text-slate-400 whitespace-pre-wrap line-clamp-4">{ex.completion}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Side-by-Side Comparison Playground */}
      {activeTab === 'playground' && (
        <div className="space-y-6">
          <Card className="border-slate-800 bg-slate-900/60">
            <CardHeader>
              <CardTitle className="text-base text-white flex items-center gap-2">
                <GitCompare className="h-4 w-4 text-blue-400" />
                <span>Compare Two Models with Active Behavioral Config</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCompareModels} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-medium text-slate-400 block mb-1">Model A</label>
                    <select
                      value={modelA}
                      onChange={(e) => setModelA(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      {SUPPORTED_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.providerName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-400 block mb-1">Model B</label>
                    <select
                      value={modelB}
                      onChange={(e) => setModelB(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      {SUPPORTED_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.providerName})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={playPrompt}
                  onChange={(e) => setPlayPrompt(e.target.value)}
                  placeholder="Enter a test prompt (English, Roman Urdu, coding, or strategy)..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white focus:border-blue-500 focus:outline-none"
                />

                <Button type="submit" size="sm" variant="primary" disabled={isComparing}>
                  {isComparing ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Running Comparison...
                    </span>
                  ) : (
                    'Run Side-by-Side Evaluation'
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          {comparisons.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {comparisons.map((comp) => (
                <Card key={comp.slot} className="border-slate-800 bg-slate-900/60">
                  <CardHeader className="pb-3 border-b border-slate-800/80">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm text-white">
                        Model {comp.slot}: {comp.metrics.modelUsed}
                      </CardTitle>
                      <Badge variant={comp.metrics.isRealLLM ? 'success' : 'warning'} className="text-[10px]">
                        {comp.metrics.providerName}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-400 pt-1">
                      <span>Latency: <strong className="text-white">{comp.metrics.latencyMs}ms</strong></span>
                      <span>Tokens (~): <strong className="text-white">{comp.metrics.estimatedTokens}</strong></span>
                      <span>Words: <strong className="text-white">{comp.metrics.wordCount}</strong></span>
                      <span>Structured: <strong className="text-white">{comp.metrics.hasStructuredFormatting ? 'Yes' : 'No'}</strong></span>
                    </div>
                    {comp.fallbackTriggered && comp.fallbackReason && (
                      <p className="text-[11px] text-amber-300 pt-1">Fallback notice: {comp.fallbackReason}</p>
                    )}
                  </CardHeader>
                  <CardContent className="pt-4">
                    <MarkdownRenderer content={comp.text} className="text-xs" />
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Version History */}
      {activeTab === 'versions' && (
        <div className="space-y-3">
          {(config?.versions || []).map((ver) => (
            <div
              key={ver.version}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-blue-400" />
                  <span className="text-sm font-semibold text-white">
                    v{ver.version} — {ver.label}
                  </span>
                  {ver.version === config?.activeVersion && (
                    <Badge variant="success" className="text-[10px]">Active</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {ver.rulesCount} rules • {ver.examplesCount} examples • Saved {new Date(ver.createdAt).toLocaleString()}
                </p>
              </div>

              {ver.version !== config?.activeVersion && (
                <Button size="sm" variant="outline" onClick={() => handleRestoreVersion(ver.version)}>
                  Restore Snapshot
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
