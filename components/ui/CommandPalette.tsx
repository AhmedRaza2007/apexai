'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  MessageSquare,
  FileSpreadsheet,
  Mic,
  Video,
  BookOpen,
  Mail,
  Share2,
  Package,
  FileText,
  Lightbulb,
  Cpu,
  Zap,
  Bookmark,
  CreditCard,
  Users,
  ArrowRight,
  Sparkles,
  X,
} from 'lucide-react';

interface PaletteItem {
  id: string;
  category: 'Frontier Studios' | 'AI Business Tools' | 'Workspace & Settings' | 'Quick Actions';
  title: string;
  description: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
}

const COMMAND_ITEMS: PaletteItem[] = [
  // Frontier Studios
  {
    id: 'studio-reports',
    category: 'Frontier Studios',
    title: 'Executive Report Architect',
    description: 'Synthesize multi-section board-level reports with financial matrices & PDF export',
    href: '/reports',
    icon: FileSpreadsheet,
    badge: 'US Flagship',
  },
  {
    id: 'studio-audio',
    category: 'Frontier Studios',
    title: 'Voice & Audio Studio',
    description: 'Whisper meeting speech-to-text with action items & American neural voice synthesis',
    href: '/audio',
    icon: Mic,
    badge: 'Whisper-1',
  },
  {
    id: 'studio-video',
    category: 'Frontier Studios',
    title: 'AI Video Studio',
    description: 'Text & image-to-video generation with AI prompt enhancer and style presets',
    href: '/video',
    icon: Video,
    badge: 'Diffusion',
  },
  {
    id: 'studio-knowledge',
    category: 'Frontier Studios',
    title: 'Custom Knowledge Studio',
    description: 'Ingest company documents and ground your chat assistant with semantic search',
    href: '/knowledge',
    icon: BookOpen,
    badge: 'RAG',
  },

  // AI Business Tools
  {
    id: 'tool-email',
    category: 'AI Business Tools',
    title: 'Executive Email Drafter',
    description: 'Generate high-impact proposals, sales pitches, and executive follow-ups',
    href: '/tools/email',
    icon: Mail,
  },
  {
    id: 'tool-social',
    category: 'AI Business Tools',
    title: 'Social Media Captions',
    description: 'Create viral authority posts with hooks for LinkedIn and X',
    href: '/tools/social',
    icon: Share2,
  },
  {
    id: 'tool-product',
    category: 'AI Business Tools',
    title: 'Product Copywriter',
    description: 'Convert product specifications into customer benefits and value propositions',
    href: '/tools/product',
    icon: Package,
  },
  {
    id: 'tool-summarize',
    category: 'AI Business Tools',
    title: 'Executive Summarizer',
    description: 'Condense long documents, transcripts, and reports into bulleted takeaways',
    href: '/tools/summarize',
    icon: FileText,
  },
  {
    id: 'tool-brainstorm',
    category: 'AI Business Tools',
    title: 'Strategy & Brainstormer',
    description: 'Formulate growth hypotheses, ROI matrices, and marketing campaign ideas',
    href: '/tools/brainstorm',
    icon: Lightbulb,
  },

  // Quick Actions & Navigation
  {
    id: 'action-chat',
    category: 'Quick Actions',
    title: 'Launch Chat Assistant',
    description: 'Start unmetered multi-model chat with Claude 3.5 Sonnet, GPT-4o, and Gemini',
    href: '/chat',
    icon: MessageSquare,
    badge: 'Unlimited',
  },
  {
    id: 'action-library',
    category: 'Quick Actions',
    title: 'Content & Prompt Library',
    description: 'Access saved drafts, executive reports, and generated business assets',
    href: '/library',
    icon: Bookmark,
  },
  {
    id: 'action-automations',
    category: 'Quick Actions',
    title: 'Automated Workflows',
    description: 'Manage human-approval scheduled business automations',
    href: '/automations',
    icon: Zap,
  },
  {
    id: 'action-train',
    category: 'Quick Actions',
    title: 'Model Training Studio',
    description: 'Fine-tune heuristic parameters, system rules, and custom business tone',
    href: '/train',
    icon: Cpu,
  },

  // Workspace & Settings
  {
    id: 'ws-team',
    category: 'Workspace & Settings',
    title: 'Team Workspace & Members',
    description: 'Invite team members, assign enterprise roles, and share workspaces',
    href: '/workspace',
    icon: Users,
    badge: 'Enterprise',
  },
  {
    id: 'ws-sub',
    category: 'Workspace & Settings',
    title: 'Subscription & Billing',
    description: 'Manage plan tiers, invoices, receipts, and video credits',
    href: '/subscription',
    icon: CreditCard,
  },
];

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // Global keydown listener for Ctrl+K / Cmd+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isOpen) {
          setIsOpen(false);
        } else {
          setQuery('');
          setSelectedIndex(0);
          setIsOpen(true);
        }
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Filter items
  const filtered = COMMAND_ITEMS.filter((item) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  const handleSelect = useCallback(
    (item: PaletteItem) => {
      setIsOpen(false);
      router.push(item.href);
    },
    [router]
  );

  // Keyboard navigation within palette
  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[selectedIndex]) {
        handleSelect(filtered[selectedIndex]);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl rounded-2xl border border-slate-800 bg-[#0B0F19] shadow-2xl shadow-blue-500/10 overflow-hidden flex flex-col max-h-[75vh]"
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-3 border-b border-slate-800/80 px-4 py-3.5 bg-slate-950/60">
          <Search className="h-5 w-5 text-blue-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Type a command, studio, tool, or shortcut..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-700">
            ESC to close
          </kbd>
          <button
            onClick={() => setIsOpen(false)}
            aria-label="Close command palette"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white sm:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filtered.length > 0 ? (
            filtered.map((item, index) => {
              const Icon = item.icon;
              const isSelected = index === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={`group flex items-center justify-between rounded-xl px-3 py-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-blue-600/20 text-white border border-blue-500/30'
                      : 'text-slate-300 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        isSelected
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-900 text-slate-400 border-slate-800 group-hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold truncate text-white">{item.title}</span>
                        {item.badge && (
                          <span className="rounded bg-blue-500/15 px-1.5 py-0.2 text-[9px] font-semibold text-blue-300 border border-blue-500/20">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">{item.description}</p>
                    </div>
                  </div>
                  <ArrowRight
                    className={`h-4 w-4 shrink-0 transition-transform ${
                      isSelected ? 'text-blue-400 translate-x-1' : 'text-slate-600 opacity-0 group-hover:opacity-100'
                    }`}
                  />
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching commands or tools found for &ldquo;{query}&rdquo;
            </div>
          )}
        </div>

        {/* Footer Shortcut Hints */}
        <div className="flex items-center justify-between border-t border-slate-800/80 px-4 py-2 bg-slate-950/40 text-[11px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono text-slate-400">↑↓</kbd> to navigate
            </span>
            <span>
              <kbd className="font-mono text-slate-400">↵</kbd> to select
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-blue-400 font-medium">
            <Sparkles className="h-3 w-3" />
            <span>ApexAI Command Bar</span>
          </div>
        </div>
      </div>
    </div>
  );
}
