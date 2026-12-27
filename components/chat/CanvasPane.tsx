'use client';

import React, { useState, useMemo } from 'react';
import {
  X,
  Copy,
  Check,
  Download,
  Code2,
  Eye,
  Sparkles,
  Minimize2,
  MessageSquarePlus,
  RefreshCw,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';

export interface CanvasDocument {
  title: string;
  language: string;
  content: string;
}

interface CanvasPaneProps {
  doc: CanvasDocument;
  onChangeContent: (next: string) => void;
  onClose: () => void;
  onAskAIToRefine: (instruction: string, currentCode: string, language: string) => void;
  isBusy: boolean;
}

function isPreviewableWebLanguage(lang: string, code: string): boolean {
  const l = lang.toLowerCase();
  if (['html', 'htm', 'svg'].includes(l)) return true;
  if (l === 'xml' && code.trim().startsWith('<svg')) return true;
  if (['css', 'javascript', 'js'].includes(l) && /<[a-z][\s\S]*>/i.test(code)) return true;
  return false;
}

function buildSandboxedHtml(language: string, code: string): string {
  const l = language.toLowerCase();
  if (l === 'svg' || (l === 'xml' && code.trim().startsWith('<svg'))) {
    return `<!DOCTYPE html><html><body style="margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#0f172a;color:#f8fafc;">${code}</body></html>`;
  }
  if (/<!doctype|<html/i.test(code)) {
    return code;
  }
  if (l === 'css') {
    return `<!DOCTYPE html><html><head><style>${code}</style></head><body style="padding:24px;font-family:system-ui;"><h2>CSS Preview</h2><p>Stylesheet loaded. Add HTML markup to preview custom selectors.</p><button>Sample Button</button></body></html>`;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:16px;background:#ffffff;color:#0f172a;}</style></head><body>${code}</body></html>`;
}

export function CanvasPane({
  doc,
  onChangeContent,
  onClose,
  onAskAIToRefine,
  isBusy,
}: CanvasPaneProps) {
  const canWebPreview = isPreviewableWebLanguage(doc.language, doc.content);
  const isMarkdown = ['markdown', 'md', 'text', 'txt'].includes(doc.language.toLowerCase());
  const supportsPreview = canWebPreview || isMarkdown;

  const [tab, setTab] = useState<'preview' | 'code'>(supportsPreview ? 'preview' : 'code');
  const [copied, setCopied] = useState(false);
  const [customInstruction, setCustomInstruction] = useState('');

  const srcDoc = useMemo(() => {
    if (!canWebPreview) return '';
    return buildSandboxedHtml(doc.language, doc.content);
  }, [canWebPreview, doc.language, doc.content]);

  const handleCopy = () => {
    navigator.clipboard.writeText(doc.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: 'html',
      svg: 'svg',
      markdown: 'md',
      md: 'md',
      typescript: 'ts',
      ts: 'ts',
      tsx: 'tsx',
      javascript: 'js',
      js: 'js',
      jsx: 'jsx',
      python: 'py',
      css: 'css',
      sql: 'sql',
      json: 'json',
    };
    const ext = extMap[doc.language.toLowerCase()] || 'txt';
    const blob = new Blob([doc.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexai-canvas.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden shadow-2xl">
      {/* Canvas Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-900/80 px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{doc.title}</p>
            <p className="text-[10px] font-mono text-blue-400 uppercase">{doc.language || 'text'}</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {supportsPreview && (
            <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                  tab === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('code')}
                className={`flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors ${
                  tab === 'code' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>Editor</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            title="Copy canvas contents"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Download file"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close Canvas"
            aria-label="Close Canvas"
            className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-red-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="flex-1 overflow-auto bg-[#0B0F19]">
        {tab === 'preview' && canWebPreview ? (
          <iframe
            title="ApexAI Live Canvas Preview"
            sandbox="allow-scripts"
            srcDoc={srcDoc}
            className="w-full h-full min-h-[360px] bg-white border-0"
          />
        ) : tab === 'preview' && isMarkdown ? (
          <div className="p-5 sm:p-6">
            <MarkdownRenderer content={doc.content} />
          </div>
        ) : (
          <textarea
            value={doc.content}
            onChange={(e) => onChangeContent(e.target.value)}
            spellCheck={false}
            className="w-full h-full min-h-[360px] resize-none bg-slate-950 p-4 font-mono text-xs text-slate-200 leading-relaxed focus:outline-none"
          />
        )}
      </div>

      {/* ChatGPT Canvas Quick Refinement Footer */}
      <div className="border-t border-slate-800/80 bg-slate-900/60 p-3 space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Polish & Improve', prompt: 'Polish and improve the structure, readability, and quality of this canvas content.', icon: Sparkles },
            { label: 'Make Concise', prompt: 'Shorten this canvas content while preserving all essential points.', icon: Minimize2 },
            { label: 'Fix Bugs / Edge Cases', prompt: 'Inspect this canvas code/text for bugs or edge cases and provide an improved version.', icon: RefreshCw },
          ].map((btn) => {
            const Icon = btn.icon;
            return (
              <button
                key={btn.label}
                type="button"
                disabled={isBusy}
                onClick={() => onAskAIToRefine(btn.prompt, doc.content, doc.language)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-blue-500/40 hover:text-white disabled:opacity-50"
              >
                <Icon className="h-3 w-3 text-blue-400" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customInstruction.trim() || isBusy) return;
            onAskAIToRefine(customInstruction.trim(), doc.content, doc.language);
            setCustomInstruction('');
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={customInstruction}
            onChange={(e) => setCustomInstruction(e.target.value)}
            placeholder="Ask AI to edit this canvas (e.g. 'Add dark mode' or 'Isko Urdu mein likho')..."
            className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isBusy || !customInstruction.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>Apply</span>
          </button>
        </form>
      </div>
    </div>
  );
}
