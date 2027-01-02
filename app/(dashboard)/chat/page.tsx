'use client';

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Send,
  Bot,
  User,
  Copy,
  Check,
  Plus,
  Trash2,
  Sparkles,
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Square,
  ChevronDown,
  Edit2,
  BookOpen,
  Crown,
  Volume2,
  VolumeX,
  Download,
  Search,
  Mic,
  MicOff,
  Paperclip,
  Globe,
  FileText,
  Image as ImageIcon,
  X,
  Lightbulb,
  Brain,
  ExternalLink,
  Wand2,
  PanelRightOpen,
  PanelRightClose,
  Menu,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { CanvasPane, type CanvasDocument } from '@/components/chat/CanvasPane';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { getCurrentUser } from '@/lib/auth';
import { PROMPT_TEMPLATES } from '@/lib/ai/prompt-templates';
import {
  getLocalConversations,
  saveLocalConversation,
  deleteLocalConversation,
  getLocalMessages,
  saveLocalMessages,
  LocalConversation,
  LocalMessage,
} from '@/lib/storage';
import { getModelDescriptor, AIProvider } from '@/lib/ai/providers';
import { getLocalKnowledgeCollections, searchKnowledgeBase } from '@/lib/ai/knowledge';
import {
  deleteScopedMemory,
  detectMemoryCandidate,
  getConversationSummary,
  getScopedMemories,
  getScopedPreferences,
  MemoryCategory,
  saveConversationSummary,
  saveScopedMemory,
  saveScopedPreferences,
  updateScopedMemory,
  UserMemoryRecord,
  compactConversationMessages,
} from '@/lib/ai/memory';
import { checkAndIncrementDailyUsage } from '@/lib/subscription';

interface SpeechRecognitionResultItem {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

export interface ChatAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  data: string;
  isImage: boolean;
}

interface WebCitation {
  title: string;
  url: string;
  sourceEngine?: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  modelUsed?: string;
  providerUsed?: string;
  isRealLLM?: boolean;
  fallbackNotice?: string;
  webSources?: WebCitation[];
  imagePreviewUrls?: string[];
  generatedImageUrl?: string;
}

const ChatMessageBubble = React.memo(function ChatMessageBubble({
  message,
  isLastAssistant,
  isLoading,
  copiedId,
  speakingId,
  editingMessageId,
  editingDraft,
  onStartEdit,
  onCancelEdit,
  onChangeEditDraft,
  onSaveEditAndResend,
  onCopy,
  onSpeak,
  onRegenerate,
  onOpenCanvas,
}: {
  message: Message;
  isLastAssistant: boolean;
  isLoading: boolean;
  copiedId: string | null;
  speakingId: string | null;
  editingMessageId: string | null;
  editingDraft: string;
  onStartEdit: (id: string, text: string) => void;
  onCancelEdit: () => void;
  onChangeEditDraft: (val: string) => void;
  onSaveEditAndResend: (id: string) => void;
  onCopy: (id: string, text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onRegenerate: () => void;
  onOpenCanvas: (code: string, language: string, title?: string) => void;
}) {
  const isUser = message.role === 'user';
  const isEditing = isUser && editingMessageId === message.id;

  return (
    <div className={`flex gap-3.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm shadow-blue-500/20">
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={`group relative max-w-3xl rounded-2xl p-4 text-sm leading-relaxed ${
          isUser
            ? 'bg-blue-600 text-white shadow-md shadow-blue-600/15'
            : 'border border-slate-800 bg-slate-950/80 text-slate-200'
        }`}
      >
        {/* User Uploaded Image Thumbnails */}
        {isUser && message.imagePreviewUrls && message.imagePreviewUrls.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {message.imagePreviewUrls.map((src, idx) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={idx}
                src={src}
                alt={`Attached preview ${idx + 1}`}
                className="h-24 w-24 rounded-lg object-cover border border-white/20"
              />
            ))}
          </div>
        )}

        {/* Generated Image Output */}
        {!isUser && message.generatedImageUrl && (
          <div className="mb-3 space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={message.generatedImageUrl}
              alt="AI Generated Visual"
              className="max-h-96 w-auto rounded-xl border border-slate-700"
            />
            <a
              href={message.generatedImageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-blue-400 hover:underline"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Open / Download Image</span>
            </a>
          </div>
        )}

        {isEditing ? (
          <div className="space-y-2 min-w-[260px] sm:min-w-[380px]">
            <textarea
              rows={3}
              value={editingDraft}
              onChange={(e) => onChangeEditDraft(e.target.value)}
              className="w-full rounded-lg border border-blue-400/50 bg-blue-950/60 p-2.5 text-sm text-white focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onCancelEdit}
                className="rounded px-2.5 py-1 text-xs bg-blue-900/60 text-blue-100 hover:bg-blue-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onSaveEditAndResend(message.id)}
                disabled={!editingDraft.trim()}
                className="rounded px-2.5 py-1 text-xs font-semibold bg-white text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                Save &amp; Resend
              </button>
            </div>
          </div>
        ) : isUser ? (
          <div className="whitespace-pre-wrap">{message.content}</div>
        ) : (
          <MarkdownRenderer
            content={message.content}
            onOpenCanvas={(code, lang) => onOpenCanvas(code, lang, `${lang.toUpperCase()} Snippet`)}
          />
        )}

        {/* Web Search Clickable Citations */}
        {!isUser && message.webSources && message.webSources.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-slate-800/60 space-y-1.5">
            <p className="text-[11px] font-semibold text-blue-400 flex items-center gap-1">
              <Globe className="h-3 w-3" /> Verified Web Sources ({message.webSources.length}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {message.webSources.map((src, i) => (
                <a
                  key={i}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-300 hover:border-blue-500/50 hover:text-white transition-colors"
                >
                  <span className="truncate max-w-[200px]">{src.title}</span>
                  <ExternalLink className="h-2.5 w-2.5 text-blue-400 shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Honest Fallback Notice inside Bubble */}
        {!isUser && message.fallbackNotice && (
          <div className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
            {message.fallbackNotice}
          </div>
        )}

        {/* User Action Bar */}
        {isUser && !isEditing && message.id !== 'welcome' && (
          <div className="mt-2 pt-1.5 flex items-center justify-end gap-2 border-t border-blue-500/30 text-xs opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onStartEdit(message.id, message.content)}
              aria-label="Edit and resend message"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-blue-100 hover:bg-blue-700/50 transition-colors text-[11px]"
            >
              <Edit2 className="h-3 w-3" />
              <span>Edit &amp; Resend</span>
            </button>
            <button
              onClick={() => onCopy(message.id, message.content)}
              aria-label="Copy prompt"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-blue-100 hover:bg-blue-700/50 transition-colors text-[11px]"
            >
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </button>
          </div>
        )}

        {/* Assistant Actions Bar */}
        {!isUser && message.content && (
          <div className="mt-3 pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/60 text-xs">
            <div className="flex items-center gap-2">
              <button
                onClick={() => onCopy(message.id, message.content)}
                aria-label="Copy assistant answer"
                className="flex items-center gap-1 rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
              >
                {copiedId === message.id ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-400 text-[11px]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span className="text-[11px]">Copy</span>
                  </>
                )}
              </button>

              <button
                onClick={() => onSpeak(message.id, message.content)}
                aria-label={speakingId === message.id ? 'Stop voice audio' : 'Listen to response'}
                className={`flex items-center gap-1 rounded px-2 py-1 transition-colors ${
                  speakingId === message.id
                    ? 'bg-blue-600/30 text-blue-400 border border-blue-500/40'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {speakingId === message.id ? (
                  <>
                    <VolumeX className="h-3.5 w-3.5 animate-pulse text-blue-400" />
                    <span className="text-[11px]">Stop audio</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="h-3.5 w-3.5" />
                    <span className="text-[11px]">Listen</span>
                  </>
                )}
              </button>

              {isLastAssistant && !isLoading && (
                <button
                  onClick={onRegenerate}
                  aria-label="Regenerate response"
                  className="flex items-center gap-1 rounded px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span className="text-[11px]">Regenerate</span>
                </button>
              )}

              <button
                onClick={() => onOpenCanvas(message.content, 'markdown', 'Assistant Draft')}
                aria-label="Open response in Canvas"
                className="flex items-center gap-1 rounded px-2 py-1 text-slate-400 hover:bg-blue-950/50 hover:text-blue-300 transition-colors"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
                <span className="text-[11px]">Canvas</span>
              </button>
            </div>

            {message.modelUsed && (
              <span className="text-[10px] text-slate-500 font-mono">
                {message.modelUsed} {message.isRealLLM === false ? '(Fallback)' : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {isUser && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700 text-slate-200">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
});

const DEFAULT_CANVAS_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0f19; color: #f8fafc; margin: 0; padding: 2rem; }
    .card { max-width: 520px; margin: 0 auto; background: #111827; border: 1px solid #1e293b; border-radius: 16px; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 1.25rem; color: #60a5fa; }
    p { margin: 0; color: #94a3b8; line-height: 1.6; font-size: 0.95rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>ApexAI Live Canvas</h1>
    <p>Edit HTML, CSS, SVG, JS, or Markdown here — or click <strong>Open in Canvas</strong> on any AI code block or reply to preview &amp; refine interactively.</p>
  </div>
</body>
</html>`;

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hello! I am **ApexAI** — your multilingual general-purpose AI assistant.\n\nAap mujh se **English, Urdu, Roman Urdu, ya Hindi** mein baat kar sakte hain. How can I help you today?\n- **Coding & Debugging** (TypeScript, React, Next.js, Node.js, Python, SQL)\n- **Natural Conversations & Follow-ups** (*"Aur ideas do"*, *"Isko short karo"*, *"Bhai ye code samjhao"*)\n- **Knowledge Studio (RAG)** & **Live Web Research** with clickable citations\n- **Vision & Business Strategy** tailored to your saved memories',
      createdAt: new Date().toISOString(),
    },
  ]);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<LocalConversation[]>([]);
  const [visibleThreadsCount, setVisibleThreadsCount] = useState(15);
  const [model, setModel] = useState('auto');
  const [providerStatusMap, setProviderStatusMap] = useState<Partial<Record<AIProvider, boolean>>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [confirmClearModal, setConfirmClearModal] = useState(false);
  const [limitModalOpen, setLimitModalOpen] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [attachKnowledge, setAttachKnowledge] = useState(false);
  const [knowledgeDocCount, setKnowledgeDocCount] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [searchThreadQuery, setSearchThreadQuery] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [webSearch, setWebSearch] = useState(false);
  const [responseMode, setResponseMode] = useState<'short' | 'balanced' | 'detailed'>('balanced');
  const [speechLang, setSpeechLang] = useState<'en-US' | 'ur-PK' | 'hi-IN'>('en-US');
  const [isListening, setIsListening] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Edit & Resend state
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');

  // Memory state (strictly user-scoped)
  const [userScopeId, setUserScopeId] = useState<string>('guest');
  const [memories, setMemories] = useState<UserMemoryRecord[]>([]);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCategory, setNewMemoryCategory] = useState<MemoryCategory>('general');
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [proposedMemory, setProposedMemory] = useState<{ content: string; category: MemoryCategory } | null>(null);

  // Image Generation modal state
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [imagePrompt, setImagePrompt] = useState('');
  const [imageSize, setImageSize] = useState<'1024x1024' | '1792x1024' | '1024x1792'>('1024x1024');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  // Canvas & Mobile Drawer state
  const [canvasDoc, setCanvasDoc] = useState<CanvasDocument | null>(null);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const userScrolledUpRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const pendingCanvasSyncRef = useRef<{ language: string; title: string } | null>(null);

  const filteredConversations = useMemo(() => {
    if (!searchThreadQuery.trim()) return conversations;
    const q = searchThreadQuery.toLowerCase();
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchThreadQuery]);

  // Initial load: User Scope, Provider Status, Knowledge Docs, Preferences & Memories
  useEffect(() => {
    let active = true;
    const init = async () => {
      // 1. Determine user scope
      let scope = getCurrentUser()?.id || 'guest';
      if (isSupabaseConfigured()) {
        try {
          const supabase = createClient();
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (user?.id) scope = user.id;
        } catch {}
      }
      if (!active) return;
      setUserScopeId(scope);

      // 2. Load preferences & memories
      const prefs = getScopedPreferences(scope);
      setResponseMode(prefs.responseMode);
      setMemories(getScopedMemories(scope));

      if (isSupabaseConfigured()) {
        try {
          const memRes = await fetch('/api/memory');
          if (memRes.ok) {
            const memData = await memRes.json();
            if (memData.authenticated && Array.isArray(memData.memories)) {
              setMemories(
                memData.memories.map((m: Record<string, unknown>) => ({
                  id: String(m.id),
                  userId: String(m.user_id),
                  conversationId: m.conversation_id ? String(m.conversation_id) : null,
                  category: (m.category as MemoryCategory) || 'general',
                  content: String(m.content),
                  approved: Boolean(m.approved),
                  createdAt: String(m.created_at),
                  updatedAt: String(m.updated_at),
                }))
              );
            }
          }
        } catch {}
      }

      // 3. Knowledge doc count
      const collections = getLocalKnowledgeCollections();
      setKnowledgeDocCount(collections.reduce((acc, c) => acc + c.documents.length, 0));

      // 4. Provider health/status & recommended default model
      try {
        const statusRes = await fetch('/api/ai/status');
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          if (statusData.ai?.providers) {
            setProviderStatusMap(statusData.ai.providers);
          }
          if (statusData.ai?.recommendedModel) {
            setModel(statusData.ai.recommendedModel);
          }
        }
      } catch {}
    };

    void init();
    return () => {
      active = false;
    };
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const loadConversations = useCallback(async () => {
    if (isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          const { data } = await supabase
            .from('conversations')
            .select('id, title, model, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false });

          if (data && data.length > 0) {
            setConversations(data as LocalConversation[]);
            return;
          }
        }
      } catch (e) {
        console.warn('Could not load from Supabase:', e);
      }
    }

    setConversations(getLocalConversations());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConversations();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConversations]);

  const handleScroll = () => {
    if (!messagesContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
    userScrolledUpRef.current = scrollHeight - (scrollTop + clientHeight) > 120;
  };

  const scrollToBottom = useCallback((instant = false) => {
    if (userScrolledUpRef.current) return;
    const container = messagesContainerRef.current;
    if (!container) return;

    if (instant) {
      container.scrollTop = container.scrollHeight;
    } else {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    scrollToBottom(isLoading);
  }, [messages, isLoading, scrollToBottom]);

  const handleCopy = useCallback((id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }, []);

  const handleStopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
  }, []);

  const handleSpeak = useCallback(
    (id: string, text: string) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;

      if (speakingId === id) {
        window.speechSynthesis.cancel();
        setSpeakingId(null);
        return;
      }

      window.speechSynthesis.cancel();
      const cleanText = text
        .replace(/```[\s\S]*?```/g, 'Code block omitted.')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[#*_~>]/g, '')
        .trim();

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = speechLang;
      utterance.rate = 1.0;
      utterance.onend = () => setSpeakingId(null);
      utterance.onerror = () => setSpeakingId(null);

      setSpeakingId(id);
      window.speechSynthesis.speak(utterance);
    },
    [speakingId, speechLang]
  );

  const handleExportChat = useCallback(() => {
    if (messages.length === 0) return;
    const activeTitle = conversations.find((c) => c.id === activeConversationId)?.title || 'ApexAI Chat Thread';
    const dateStr = new Date().toISOString().slice(0, 10);
    let md = `# ${activeTitle}\n*Exported from ApexAI on ${new Date().toLocaleString()}*\n\n---\n\n`;
    for (const msg of messages) {
      if (msg.id === 'welcome') continue;
      const roleLabel = msg.role === 'user' ? 'User' : `Assistant (${msg.modelUsed || model})`;
      md += `### ${roleLabel}\n*${new Date(msg.createdAt).toLocaleString()}*\n\n${msg.content}\n\n---\n\n`;
    }

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `apexai-chat-${dateStr}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [messages, conversations, activeConversationId, model]);

  // Multilingual Live Speech-to-Text Dictation
  const toggleListening = useCallback(() => {
    if (typeof window === 'undefined') return;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      alert('Live Speech Recognition is supported in Chrome, Edge, and Safari.');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = speechLang;

      recognition.onstart = () => setIsListening(true);
      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          }
        }
        const cleaned = finalTranscript.trim();
        if (cleaned) {
          setInput((prev) => (prev ? `${prev.trimEnd()} ${cleaned}` : cleaned));
        }
      };
      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  }, [isListening, speechLang]);

  // File & Image Attachment Handler (Routes PDF/DOCX through server extractor!)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (const file of Array.from(files)) {
      const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
      const isBinaryDoc = /\.(pdf|docx)$/i.test(file.name);

      if (isImg) {
        if (file.size > 4 * 1024 * 1024) {
          setConfigError(`Image "${file.name}" exceeds the 4 MB limit.`);
          continue;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const content = (reader.result as string) || '';
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              type: file.type || 'image/png',
              size: file.size,
              data: content,
              isImage: true,
            },
          ]);
        };
        reader.readAsDataURL(file);
      } else if (isBinaryDoc) {
        try {
          const formData = new FormData();
          formData.append('file', file);
          const res = await fetch('/api/knowledge/extract', { method: 'POST', body: formData });
          const json = await res.json();
          if (!res.ok || !json.document) {
            setConfigError(json.error || `Could not extract text from ${file.name}.`);
            continue;
          }
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              type: file.type || 'application/octet-stream',
              size: file.size,
              data: json.document.content,
              isImage: false,
            },
          ]);
        } catch (err) {
          setConfigError((err as Error).message);
        }
      } else {
        if (file.size > 5 * 1024 * 1024) {
          setConfigError(`File "${file.name}" exceeds the 5 MB limit.`);
          continue;
        }
        const reader = new FileReader();
        reader.onload = () => {
          setAttachments((prev) => [
            ...prev,
            {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              type: file.type || 'text/plain',
              size: file.size,
              data: (reader.result as string) || '',
              isImage: false,
            },
          ]);
        };
        reader.readAsText(file);
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const startNewConversation = () => {
    handleStopGeneration();
    setActiveConversationId(null);
    setLastFailedPrompt(null);
    setEditingMessageId(null);
    setProposedMemory(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Started a fresh session. How can I assist you right now? (English, Urdu, Roman Urdu, Hindi supported)',
        createdAt: new Date().toISOString(),
      },
    ]);
    setConfigError(null);
  };

  const selectConversation = async (convId: string) => {
    handleStopGeneration();
    setActiveConversationId(convId);
    setLastFailedPrompt(null);
    setConfigError(null);
    setEditingMessageId(null);
    setIsLoading(true);

    if (isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('messages')
          .select('id, role, content, created_at, model_used, provider_used')
          .eq('conversation_id', convId)
          .order('created_at', { ascending: true });

        if (data && data.length > 0) {
          setMessages(
            data.map((m) => ({
              id: m.id,
              role: m.role as 'user' | 'assistant' | 'system',
              content: m.content,
              createdAt: m.created_at,
              modelUsed: m.model_used || undefined,
              providerUsed: m.provider_used || undefined,
            }))
          );
          setIsLoading(false);
          return;
        }
      } catch (e) {
        console.warn('Failed loading Supabase messages:', e);
      }
    }

    const localMsgs = getLocalMessages(convId);
    if (localMsgs.length > 0) {
      setMessages(localMsgs);
    } else {
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: 'Session loaded. Ask anything to continue this thread.',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setIsLoading(false);
  };

  const handleDeleteConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConversationId === convId) startNewConversation();

    if (isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        await supabase.from('conversations').delete().eq('id', convId);
      } catch {}
    } else {
      deleteLocalConversation(convId);
    }
  };

  // Memory Management Helpers
  const handleAddMemory = async (contentText: string, cat: MemoryCategory) => {
    setMemoryError(null);
    const localRes = saveScopedMemory(userScopeId, contentText, cat, activeConversationId);
    if (!localRes.success) {
      setMemoryError(localRes.error || 'Could not save memory.');
      return false;
    }

    if (isSupabaseConfigured()) {
      try {
        const res = await fetch('/api/memory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: contentText, category: cat, conversationId: activeConversationId }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMemoryError(data.error);
          return false;
        }
      } catch {}
    }

    setMemories(getScopedMemories(userScopeId));
    setNewMemoryText('');
    return true;
  };

  const handleDeleteMemoryItem = async (id: string) => {
    deleteScopedMemory(userScopeId, id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (isSupabaseConfigured()) {
      try {
        await fetch(`/api/memory?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {}
    }
  };

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imagePrompt.trim() || isGeneratingImage) return;
    setIsGeneratingImage(true);
    setImageError(null);

    try {
      const res = await fetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: imagePrompt, size: imageSize }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Image generation failed.');
      }

      const now = new Date().toISOString();
      setMessages((prev) => [
        ...prev,
        {
          id: `usr-img-${Date.now()}`,
          role: 'user',
          content: `Generate image: ${imagePrompt}`,
          createdAt: now,
        },
        {
          id: `ast-img-${Date.now() + 1}`,
          role: 'assistant',
          content: `Generated image using **${data.modelUsed}**.\n\n*Prompt used*: ${data.revisedPrompt}`,
          generatedImageUrl: data.url,
          modelUsed: data.modelUsed,
          providerUsed: 'openai',
          isRealLLM: true,
          createdAt: now,
        },
      ]);
      setImageModalOpen(false);
      setImagePrompt('');
    } catch (err) {
      setImageError((err as Error).message);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const sendMessage = useCallback(
    async (textToSend: string, isRegenerate = false, overrideHistory?: Message[]) => {
      const hasAttachments = !isRegenerate && !overrideHistory && attachments.length > 0;
      const effectiveText = textToSend.trim() || (hasAttachments ? 'Please analyze the attached file(s).' : '');
      if (!effectiveText || isLoading) return;

      if (isListening && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        setIsListening(false);
      }

      checkAndIncrementDailyUsage();

      if (abortControllerRef.current) abortControllerRef.current.abort();
      const abortController = new AbortController();
      abortControllerRef.current = abortController;

      setConfigError(null);
      setLastFailedPrompt(null);
      userScrolledUpRef.current = false;

      // Check for consent-based memory suggestion
      if (!isRegenerate) {
        const candidate = detectMemoryCandidate(effectiveText);
        setProposedMemory(candidate);
      }

      let baseMessages = overrideHistory || messages;
      if (isRegenerate && baseMessages[baseMessages.length - 1]?.role === 'assistant') {
        baseMessages = baseMessages.slice(0, -1);
      }

      const imagePreviews = hasAttachments
        ? attachments.filter((a) => a.isImage).map((a) => a.data)
        : undefined;

      const userMessage: Message = {
        id: `usr-${Date.now()}`,
        role: 'user',
        content: hasAttachments
          ? `${effectiveText}\n\n${attachments.map((a) => `📎 Attached: **${a.name}**`).join('  ')}`
          : effectiveText,
        imagePreviewUrls: imagePreviews && imagePreviews.length > 0 ? imagePreviews : undefined,
        createdAt: new Date().toISOString(),
      };

      const newMessages = isRegenerate ? baseMessages : [...baseMessages, userMessage];
      setMessages(newMessages);
      if (!overrideHistory) setInput('');
      setIsLoading(true);

      if (textareaRef.current) textareaRef.current.style.height = 'auto';

      // Retrieve Knowledge Studio RAG context if enabled
      let knowledgeContext = '';
      if (attachKnowledge) {
        const collections = getLocalKnowledgeCollections();
        const allDocs = collections.flatMap((c) => c.documents);
        const retrieved = searchKnowledgeBase(effectiveText, allDocs, 4);
        if (retrieved.length > 0) {
          knowledgeContext = retrieved.join('\n\n---\n\n');
        }
      }

      // Ensure conversation session exists
      let convId = activeConversationId;
      if (!convId) {
        const titleSnippet = effectiveText.slice(0, 36) + (effectiveText.length > 36 ? '...' : '');
        if (isSupabaseConfigured()) {
          try {
            const supabase = createClient();
            const {
              data: { user },
            } = await supabase.auth.getUser();
            if (user) {
              const { data: conv } = await supabase
                .from('conversations')
                .insert({ user_id: user.id, title: titleSnippet, model })
                .select('id, title, model, created_at')
                .single();
              if (conv) {
                convId = conv.id;
                setActiveConversationId(conv.id);
                setConversations((prev) => [conv as LocalConversation, ...prev]);
              }
            }
          } catch {}
        }

        if (!convId) {
          const localConv = saveLocalConversation(titleSnippet, model);
          convId = localConv.id;
          setActiveConversationId(convId);
          setConversations((prev) => [localConv, ...prev]);
        }
      }

      const existingSummary = convId ? getConversationSummary(userScopeId, convId) : '';
      const compacted = compactConversationMessages(newMessages, existingSummary, 10);
      if (convId && compacted.summary && compacted.summary !== existingSummary) {
        saveConversationSummary(userScopeId, convId, compacted.summary);
      }

      const assistantId = `ast-${Date.now()}`;
      const assistantMessage: Message = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toISOString(),
      };

      const currentAttachments = hasAttachments ? [...attachments] : [];
      if (hasAttachments) setAttachments([]);
      setMessages([...newMessages, assistantMessage]);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortController.signal,
          body: JSON.stringify({
            messages: newMessages
              .filter((m) => m.id !== 'welcome')
              .map((m) => ({ role: m.role, content: m.content })),
            conversationId: convId,
            model,
            knowledgeContext: knowledgeContext || undefined,
            webSearch: webSearch || undefined,
            responseMode,
            attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
            memories: memories.slice(0, 30),
            conversationSummary: compacted.summary || undefined,
          }),
        });

        if (!response.ok) {
          const errJson = await response.json().catch(() => ({}));
          throw new Error(errJson.error || `Server returned error status ${response.status}`);
        }

        if (!response.body) {
          throw new Error('Streaming response body is unavailable.');
        }

        const modelUsedHeader = response.headers.get('X-Model-Name') || model;
        const providerUsedHeader = response.headers.get('X-Provider-Used') || 'ai';
        const isRealLLMHeader = response.headers.get('X-Is-Real-LLM') !== 'false';
        const fallbackTriggered = response.headers.get('X-Fallback-Triggered') === 'true';
        const fallbackReasonRaw = response.headers.get('X-Fallback-Reason') || '';
        const fallbackReason = fallbackReasonRaw ? decodeURIComponent(fallbackReasonRaw) : '';
        const visionStatus = response.headers.get('X-Vision-Status') || 'none';
        const webSourcesRaw = response.headers.get('X-Web-Sources') || '';
        let parsedWebSources: WebCitation[] = [];
        if (webSourcesRaw) {
          try {
            parsedWebSources = JSON.parse(decodeURIComponent(webSourcesRaw));
          } catch {}
        }

        let noticeText = '';
        if (fallbackTriggered) {
          noticeText = `Switched to ${modelUsedHeader}${fallbackReason ? `: ${fallbackReason}` : ''}`;
        }
        if (visionStatus === 'unsupported_by_model') {
          noticeText += `${noticeText ? ' • ' : ''}Active model does not support Vision image inspection. Select GPT-4o, Claude 3.5 Sonnet, or Gemini to inspect images.`;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let streamedContent = '';
        let lastFlushTime = 0;
        let scheduledFlush: ReturnType<typeof setTimeout> | null = null;

        const flushUpdate = (isFinal = false) => {
          const contentSnapshot = streamedContent;
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantId
                ? {
                    ...msg,
                    content: contentSnapshot,
                    modelUsed: modelUsedHeader,
                    providerUsed: providerUsedHeader,
                    isRealLLM: isRealLLMHeader,
                    fallbackNotice: noticeText || undefined,
                    webSources: parsedWebSources.length > 0 ? parsedWebSources : undefined,
                  }
                : msg
            )
          );
          lastFlushTime = Date.now();
          if (isFinal && scheduledFlush) {
            clearTimeout(scheduledFlush);
            scheduledFlush = null;
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          streamedContent += decoder.decode(value, { stream: true });

          const now = Date.now();
          if (now - lastFlushTime >= 40) {
            flushUpdate();
          } else if (!scheduledFlush) {
            scheduledFlush = setTimeout(() => {
              scheduledFlush = null;
              flushUpdate();
            }, 40);
          }
        }

        flushUpdate(true);

        if (pendingCanvasSyncRef.current && streamedContent.trim()) {
          const pending = pendingCanvasSyncRef.current;
          pendingCanvasSyncRef.current = null;
          const codeMatch = streamedContent.match(/```(?:[\w+-]*)\r?\n([\s\S]*?)```/);
          const extracted =
            pending.language !== 'markdown' && codeMatch?.[1]
              ? codeMatch[1].trim()
              : streamedContent.trim();
          setCanvasDoc((prev) =>
            prev
              ? { ...prev, content: extracted }
              : { title: pending.title, language: pending.language, content: extracted }
          );
        }

        if (convId && !isSupabaseConfigured()) {
          const updatedList: LocalMessage[] = [
            ...newMessages,
            { ...assistantMessage, content: streamedContent, modelUsed: modelUsedHeader },
          ];
          saveLocalMessages(convId, updatedList);
        }
      } catch (err: unknown) {
        const error = err as Error;
        if (error.name === 'AbortError' || abortController.signal.aborted) {
          return;
        }
        console.error('Chat error:', error);
        setConfigError(error.message);
        setLastFailedPrompt(effectiveText);
        setMessages((prev) => prev.filter((msg) => msg.id !== assistantId || msg.content.length > 0));
      } finally {
        pendingCanvasSyncRef.current = null;
        setIsLoading(false);
        abortControllerRef.current = null;
        setTimeout(() => scrollToBottom(false), 50);
      }
    },
    [
      attachments,
      isLoading,
      isListening,
      messages,
      attachKnowledge,
      activeConversationId,
      model,
      userScopeId,
      webSearch,
      responseMode,
      memories,
      scrollToBottom,
    ]
  );

  const handleRegenerate = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      void sendMessage(lastUser.content, true);
    }
  }, [messages, sendMessage]);

  const handleSaveEditAndResend = useCallback(
    (msgId: string) => {
      if (!editingDraft.trim()) return;
      const idx = messages.findIndex((m) => m.id === msgId);
      if (idx === -1) return;
      const priorHistory = messages.slice(0, idx);
      setEditingMessageId(null);
      const updatedText = editingDraft.trim();
      setEditingDraft('');
      void sendMessage(updatedText, false, priorHistory);
    },
    [editingDraft, messages, sendMessage]
  );

  const handleOpenCanvas = useCallback((code: string, language: string, title?: string) => {
    setCanvasDoc({
      title: title || `${(language || 'text').toUpperCase()} Canvas`,
      language: language || 'markdown',
      content: code,
    });
  }, []);

  const handleAskAIToRefine = useCallback(
    (instruction: string, currentCode: string, language: string) => {
      pendingCanvasSyncRef.current = {
        language,
        title: canvasDoc?.title || `${language.toUpperCase()} Canvas`,
      };
      const prompt = `[Canvas Refinement — ${language}]\nInstruction: ${instruction}\n\nCurrent Canvas Content:\n\`\`\`${language}\n${currentCode}\n\`\`\`\n\nReturn the updated ${language} output cleanly.`;
      void sendMessage(prompt);
    },
    [canvasDoc?.title, sendMessage]
  );

  const activeDescriptor = getModelDescriptor(model);
  const hasAnyExternal = Object.entries(providerStatusMap).some(
    ([provider, configured]) => provider !== 'native' && Boolean(configured)
  );
  const isSelectedProviderConfigured =
    model === 'auto' ? hasAnyExternal : providerStatusMap[activeDescriptor.provider] ?? true;

  const welcomeStarterCards = [
    {
      title: 'Live Interactive UI',
      subtitle: 'Build a dark-mode SaaS pricing card in HTML & CSS',
      prompt: 'Create a responsive dark-mode SaaS pricing card widget in clean HTML and CSS with hover states so I can preview it in Canvas.',
    },
    {
      title: 'Multilingual Chat',
      subtitle: 'Roman Urdu / Urdu mein startup growth ideas',
      prompt: 'Aur ideas do for growing a B2B SaaS startup in Pakistan & globally (reply in crisp Roman Urdu).',
    },
    {
      title: 'Code Explanation',
      subtitle: 'React useEffect cleanup & AbortController pattern',
      prompt: 'Explain React useEffect cleanup and AbortController with a TypeScript example.',
    },
    {
      title: 'Executive Strategy',
      subtitle: 'Review SaaS SLA risks & GTM KPIs',
      prompt: 'Review key risks in standard SaaS SLA agreements and list 5 GTM KPIs to track.',
    },
  ];

  const displayedThreads = filteredConversations.slice(0, visibleThreadsCount);

  const renderSidebarContent = (onAfterSelect?: () => void) => (
    <>
      <Button
        onClick={() => {
          startNewConversation();
          onAfterSelect?.();
        }}
        variant="primary"
        size="sm"
        className="w-full justify-start"
        leftIcon={<Plus className="h-4 w-4" />}
      >
        New Conversation
      </Button>

      {/* Thread Search */}
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
        <input
          type="text"
          value={searchThreadQuery}
          onChange={(e) => setSearchThreadQuery(e.target.value)}
          placeholder="Search threads..."
          className="w-full rounded-lg border border-slate-800 bg-slate-950 pl-8 pr-2.5 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-blue-500 focus:outline-none"
        />
      </div>

      <div className="mt-3 flex-1 overflow-y-auto space-y-1">
        <p className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          Recent Threads ({filteredConversations.length})
        </p>
        {displayedThreads.length > 0 ? (
          <>
            {displayedThreads.map((c) => (
              <div
                key={c.id}
                onClick={() => {
                  void selectConversation(c.id);
                  onAfterSelect?.();
                }}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors cursor-pointer ${
                  activeConversationId === c.id
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="truncate pr-2">{c.title}</span>
                <button
                  onClick={(e) => handleDeleteConversation(c.id, e)}
                  aria-label="Delete thread"
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-500 hover:text-red-400 transition-opacity"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {filteredConversations.length > visibleThreadsCount && (
              <button
                type="button"
                onClick={() => setVisibleThreadsCount((n) => n + 15)}
                className="w-full py-1.5 text-[11px] text-blue-400 hover:underline text-center"
              >
                Load more threads ({filteredConversations.length - visibleThreadsCount} more)
              </button>
            )}
          </>
        ) : (
          <div className="px-2 py-4 text-center text-xs text-slate-500">
            {searchThreadQuery ? 'No matching threads found.' : 'No saved conversations yet.'}
          </div>
        )}
      </div>

      {/* Model Selector & Memory Controls */}
      <div className="pt-3 border-t border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-medium text-slate-400">AI Model</label>
          <span className={`text-[10px] font-semibold ${isSelectedProviderConfigured ? 'text-blue-400' : 'text-amber-400'}`}>
            {isSelectedProviderConfigured ? activeDescriptor.badge : 'Key Missing'}
          </span>
        </div>

        <div className="relative">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none appearance-none pr-7"
          >
            <optgroup label="Intelligent Routing">
              <option value="auto">ApexAI Auto (Smart Router) {hasAnyExternal ? '✓' : '(Fallback Ready)'}</option>
            </optgroup>
            <optgroup label="Google Gemini">
              <option value="gemini-2.0-flash">Gemini 2.0 Flash {providerStatusMap.google ? '✓' : '(Key Needed)'}</option>
              <option value="gemini-1.5-flash">Gemini 1.5 Flash</option>
              <option value="gemini-1.5-pro">Gemini 1.5 Pro</option>
            </optgroup>
            <optgroup label="Groq Cloud (Fast Open Weights)">
              <option value="llama-3.3-70b-versatile">Llama 3.3 70B {providerStatusMap.groq ? '✓' : '(Key Needed)'}</option>
              <option value="llama-3.1-8b-instant">Llama 3.1 8B Instant</option>
            </optgroup>
            <optgroup label="OpenAI">
              <option value="gpt-4o-mini">GPT-4o Mini {providerStatusMap.openai ? '✓' : '(Key Needed)'}</option>
              <option value="gpt-4o">GPT-4o Omni (Vision)</option>
            </optgroup>
            <optgroup label="Anthropic Claude">
              <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet {providerStatusMap.anthropic ? '✓' : '(Key Needed)'}</option>
              <option value="claude-3-5-haiku-20241022">Claude 3.5 Haiku</option>
            </optgroup>
            <optgroup label="OpenRouter Free Models">
              <option value="meta-llama/llama-3.3-70b-instruct:free">Llama 3.3 70B (Free)</option>
              <option value="qwen/qwen-2.5-coder-32b-instruct:free">Qwen 2.5 Coder 32B (Free)</option>
              <option value="mistralai/mistral-7b-instruct:free">Mistral 7B (Free)</option>
            </optgroup>
            <optgroup label="Ollama & Custom Local">
              <option value="ollama:llama3.2">Ollama Llama 3.2 (Local)</option>
              <option value="ollama:qwen2.5-coder">Ollama Qwen 2.5 Coder</option>
              <option value="custom:default">Custom OpenAI-Compatible</option>
            </optgroup>
            <optgroup label="Offline Fallback">
              <option value="apexai-native-v2">Rule-Based Fallback (Not an LLM)</option>
            </optgroup>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
        </div>

        {/* RAG Knowledge Toggle */}
        <button
          type="button"
          onClick={() => setAttachKnowledge(!attachKnowledge)}
          className={`w-full flex items-center justify-between rounded-lg p-2 text-xs border transition-colors ${
            attachKnowledge
              ? 'border-blue-500/50 bg-blue-600/15 text-blue-300'
              : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-3.5 w-3.5" />
            <span>Knowledge RAG</span>
          </div>
          <Badge variant={attachKnowledge ? 'info' : 'default'} className="text-[10px] py-0 px-1.5">
            {attachKnowledge ? `${knowledgeDocCount} Docs` : 'Off'}
          </Badge>
        </button>

        {/* Saved Memories Modal Trigger */}
        <button
          type="button"
          onClick={() => {
            setMemoryModalOpen(true);
            onAfterSelect?.();
          }}
          className="w-full flex items-center justify-between rounded-lg p-2 text-xs border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Brain className="h-3.5 w-3.5 text-purple-400" />
            <span>Saved Memories</span>
          </div>
          <Badge variant="default" className="text-[10px] py-0 px-1.5">
            {memories.length}
          </Badge>
        </button>
      </div>
    </>
  );

  return (
    <div className="relative flex h-[calc(100vh-8rem)] flex-col lg:flex-row gap-4">
      {/* Desktop Sessions Sidebar */}
      <div
        className={`hidden ${
          canvasDoc ? '2xl:flex' : 'lg:flex'
        } w-72 shrink-0 flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-4`}
      >
        {renderSidebarContent()}
      </div>

      {/* Mobile & Split-Pane Drawer */}
      {mobileThreadsOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileThreadsOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-80 max-w-[85vw] flex-col border-r border-slate-800 bg-slate-950 p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Threads &amp; Models
              </span>
              <button
                type="button"
                onClick={() => setMobileThreadsOpen(false)}
                aria-label="Close threads drawer"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent(() => setMobileThreadsOpen(false))}
          </div>
        </div>
      )}

      {/* Main Chat Interface */}
      <div className="flex flex-1 flex-col rounded-xl border border-slate-800 bg-slate-900/50 backdrop-blur-md overflow-hidden min-w-0">
        {/* Chat Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3 bg-slate-950/40">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileThreadsOpen(true)}
              aria-label="Open threads and model selector"
              className={`${
                canvasDoc ? '2xl:hidden' : 'lg:hidden'
              } flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700 hover:text-white transition-colors`}
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-white truncate">{activeDescriptor.name}</h2>
                <Badge variant={activeDescriptor.isRealLLM && isSelectedProviderConfigured ? 'info' : 'warning'} className="text-[10px] py-0 px-1.5">
                  {activeDescriptor.providerName}
                </Badge>
                {attachKnowledge && (
                  <Badge variant="success" className="text-[10px] py-0 px-1.5">
                    RAG Active
                  </Badge>
                )}
              </div>
              <p className="text-[10px] text-slate-400 truncate">{activeDescriptor.description}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Response Depth Selector */}
            <select
              value={responseMode}
              onChange={(e) => {
                const mode = e.target.value as 'short' | 'balanced' | 'detailed';
                setResponseMode(mode);
                saveScopedPreferences(userScopeId, { responseMode: mode });
              }}
              aria-label="Response length mode"
              className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-slate-300 focus:border-blue-500 focus:outline-none"
            >
              <option value="short">Short Mode</option>
              <option value="balanced">Balanced</option>
              <option value="detailed">Detailed Mode</option>
            </select>

            <Button
              onClick={() =>
                setCanvasDoc((prev) =>
                  prev
                    ? null
                    : {
                        title: 'Interactive Canvas',
                        language: 'html',
                        content: DEFAULT_CANVAS_HTML,
                      }
                )
              }
              variant={canvasDoc ? 'primary' : 'outline'}
              size="sm"
              leftIcon={
                canvasDoc ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />
              }
              title="Toggle ChatGPT-style Live Canvas Split-Pane"
            >
              <span className="hidden sm:inline">Canvas</span>
            </Button>

            <Button
              onClick={() => setMemoryModalOpen(true)}
              variant="outline"
              size="sm"
              className="lg:hidden"
              leftIcon={<Brain className="h-3.5 w-3.5 text-purple-400" />}
            >
              Memory
            </Button>

            <Button
              onClick={handleExportChat}
              variant="outline"
              size="sm"
              leftIcon={<Download className="h-3.5 w-3.5" />}
              title="Export Conversation to Markdown"
            >
              <span className="hidden sm:inline">Export</span>
            </Button>

            <Button
              onClick={() => setConfirmClearModal(true)}
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              <span className="hidden sm:inline">Reset</span>
            </Button>
          </div>
        </div>

        {/* Consent-Based Memory Proposal Bar */}
        {proposedMemory && (
          <div className="mx-4 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/40 bg-purple-950/30 px-3.5 py-2 text-xs text-purple-100">
            <div className="flex items-center gap-2 min-w-0">
              <Brain className="h-4 w-4 text-purple-400 shrink-0" />
              <span className="truncate">
                Save to your long-term memory? <strong>&ldquo;{proposedMemory.content}&rdquo;</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                className="h-6 px-2.5 text-[11px]"
                onClick={async () => {
                  await handleAddMemory(proposedMemory.content, proposedMemory.category);
                  setProposedMemory(null);
                }}
              >
                Approve &amp; Save
              </Button>
              <button
                type="button"
                onClick={() => setProposedMemory(null)}
                className="text-[11px] text-slate-400 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Error Notice */}
        {configError && (
          <div className="m-4 flex items-start gap-3 rounded-xl border border-amber-600/40 bg-amber-950/40 p-3 text-xs text-amber-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div className="space-y-1 flex-1 min-w-0">
              <p className="text-amber-200/90 leading-relaxed">{configError}</p>
              {lastFailedPrompt && (
                <Button
                  onClick={() => sendMessage(lastFailedPrompt)}
                  size="sm"
                  variant="primary"
                  className="text-xs py-1 h-7 mt-1.5"
                  leftIcon={<RefreshCw className="h-3 w-3" />}
                >
                  Retry Prompt
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Messages Stream Container */}
        <div
          ref={messagesContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5"
        >
          {messages.length === 1 && messages[0].id === 'welcome' ? (
            <div className="flex min-h-full flex-col items-center justify-center py-6 sm:py-10">
              <div className="w-full max-w-2xl space-y-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 shadow-lg shadow-blue-600/10">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-2">
                  <h1 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                    How can I help you today?
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
                    Chat naturally in <span className="text-slate-200 font-medium">English, Urdu, Roman Urdu, or Hindi</span> — write code, preview live HTML/CSS in <span className="text-blue-400 font-medium">Canvas</span>, search the web, or plan business strategy.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {welcomeStarterCards.map((card, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={isLoading}
                      onClick={() => void sendMessage(card.prompt)}
                      className="group rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 hover:border-blue-500/50 hover:bg-slate-900/90 transition-all disabled:opacity-50"
                    >
                      <p className="text-xs font-semibold text-white group-hover:text-blue-300 transition-colors">
                        {card.title}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">{card.subtitle}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((message, index) => (
              <ChatMessageBubble
                key={message.id}
                message={message}
                isLastAssistant={message.role === 'assistant' && index === messages.length - 1}
                isLoading={isLoading}
                copiedId={copiedId}
                speakingId={speakingId}
                editingMessageId={editingMessageId}
                editingDraft={editingDraft}
                onStartEdit={(id, text) => {
                  setEditingMessageId(id);
                  setEditingDraft(text);
                }}
                onCancelEdit={() => {
                  setEditingMessageId(null);
                  setEditingDraft('');
                }}
                onChangeEditDraft={setEditingDraft}
                onSaveEditAndResend={handleSaveEditAndResend}
                onCopy={handleCopy}
                onSpeak={handleSpeak}
                onRegenerate={handleRegenerate}
                onOpenCanvas={handleOpenCanvas}
              />
            ))
          )}

          {isLoading && (
            <div className="flex gap-3.5 items-center justify-between text-slate-400 text-xs pl-1 py-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600/30 text-blue-400 animate-pulse">
                  <Sparkles className="h-4 w-4 animate-spin" />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce" />
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce [animation-delay:0.2s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce [animation-delay:0.4s]" />
                  <span className="ml-2 font-medium text-slate-300">
                    Generating response via {activeDescriptor.name}...
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleStopGeneration}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:bg-red-950/30 hover:text-red-300 transition-colors"
              >
                <Square className="h-3 w-3 fill-current text-red-400" />
                <span>Stop</span>
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-3 sm:p-4 bg-slate-950/60 border-t border-slate-800/80 space-y-2.5"
        >
          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-950/40 px-2.5 py-1 text-xs text-blue-200"
                >
                  {att.isImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={att.data} alt={att.name} className="h-6 w-6 rounded object-cover" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-blue-400" />
                  )}
                  <span className="max-w-[150px] truncate text-[11px] font-medium">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label="Remove attachment"
                    className="rounded p-0.5 text-blue-300 hover:bg-blue-900/60 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {isListening && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs text-red-200 animate-pulse">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              <span className="font-medium">Listening ({speechLang})... speak now.</span>
              <button type="button" onClick={toggleListening} className="ml-auto text-[11px] underline text-red-300">
                Stop
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.md,.csv,.json,.docx"
            onChange={handleFileUpload}
            className="hidden"
          />

          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder={`Message ${activeDescriptor.name} (English, Urdu, Roman Urdu, Hindi)...`}
              className="flex-1 max-h-36 min-h-[44px] resize-none rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />

            {isLoading ? (
              <Button
                type="button"
                size="md"
                variant="outline"
                onClick={handleStopGeneration}
                aria-label="Stop generation"
                className="h-11 px-4 shrink-0 border-red-500/40 text-red-400 hover:bg-red-950/30"
              >
                <Square className="h-4 w-4 fill-current" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="md"
                variant="primary"
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className="h-11 px-4 shrink-0"
              >
                <Send className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-slate-300 hover:border-slate-700 hover:text-white transition-colors"
              >
                <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[11px] hidden sm:inline">Attach File / Image</span>
              </button>

              <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900/80 overflow-hidden">
                <button
                  type="button"
                  onClick={toggleListening}
                  className={`flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                    isListening ? 'bg-red-900/50 text-red-300' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {isListening ? <MicOff className="h-3.5 w-3.5 text-red-400" /> : <Mic className="h-3.5 w-3.5 text-slate-400" />}
                  <span className="hidden sm:inline">{isListening ? 'Stop' : 'Voice'}</span>
                </button>
                <select
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value as 'en-US' | 'ur-PK' | 'hi-IN')}
                  aria-label="Voice language"
                  className="border-l border-slate-800 bg-slate-950 px-1.5 py-1.5 text-[10px] text-slate-400 focus:outline-none"
                >
                  <option value="en-US">EN</option>
                  <option value="ur-PK">UR</option>
                  <option value="hi-IN">HI</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => setWebSearch(!webSearch)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  webSearch
                    ? 'border-blue-500/50 bg-blue-600/20 text-blue-300'
                    : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className={`h-3.5 w-3.5 ${webSearch ? 'text-blue-400' : 'text-slate-500'}`} />
                <span>Web Research</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setImageError(null);
                  setImageModalOpen(true);
                }}
                className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-slate-300 hover:border-purple-500/40 hover:text-white transition-colors"
              >
                <ImageIcon className="h-3.5 w-3.5 text-purple-400" />
                <span className="hidden sm:inline">Create Image</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-amber-300 hover:border-amber-500/40 transition-colors"
            >
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              <span>Templates</span>
            </button>
          </div>
        </form>
      </div>

      {/* ChatGPT-Style Live Canvas Split-Pane */}
      {canvasDoc && (
        <>
          <div className="hidden lg:flex lg:w-[48%] xl:w-1/2 shrink-0 flex-col min-w-0">
            <CanvasPane
              doc={canvasDoc}
              onChangeContent={(next) =>
                setCanvasDoc((prev) => (prev ? { ...prev, content: next } : null))
              }
              onClose={() => setCanvasDoc(null)}
              onAskAIToRefine={handleAskAIToRefine}
              isBusy={isLoading}
            />
          </div>
          <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 p-3 backdrop-blur-sm lg:hidden">
            <CanvasPane
              doc={canvasDoc}
              onChangeContent={(next) =>
                setCanvasDoc((prev) => (prev ? { ...prev, content: next } : null))
              }
              onClose={() => setCanvasDoc(null)}
              onAskAIToRefine={handleAskAIToRefine}
              isBusy={isLoading}
            />
          </div>
        </>
      )}

      {/* Memory Manager Modal */}
      {memoryModalOpen && (
        <Modal
          isOpen={memoryModalOpen}
          onClose={() => setMemoryModalOpen(false)}
          title="Long-Term Conversation Memories"
          description="Manage user-approved facts and preferences. Strictly isolated to your account; credentials are never stored."
        >
          <div className="space-y-4 max-h-[70vh] flex flex-col">
            <div className="space-y-2 border-b border-slate-800 pb-3">
              <div className="flex gap-2">
                <select
                  value={newMemoryCategory}
                  onChange={(e) => setNewMemoryCategory(e.target.value as MemoryCategory)}
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
                >
                  <option value="general">General</option>
                  <option value="preference">Preference</option>
                  <option value="business">Business</option>
                  <option value="project">Project</option>
                  <option value="coding">Coding</option>
                </select>
                <input
                  type="text"
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="e.g. I prefer TypeScript + Next.js App Router examples"
                  className="flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void handleAddMemory(newMemoryText, newMemoryCategory)}
                >
                  Add
                </Button>
              </div>
              {memoryError && <p className="text-xs text-red-400">{memoryError}</p>}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2">
              {memories.length > 0 ? (
                memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs"
                  >
                    <div className="space-y-1">
                      <Badge variant="info" className="text-[10px]">
                        {mem.category}
                      </Badge>
                      <p className="text-slate-200">{mem.content}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const updated = prompt('Edit saved memory:', mem.content);
                          if (updated && updated.trim()) {
                            updateScopedMemory(userScopeId, mem.id, updated.trim(), mem.category);
                            setMemories(getScopedMemories(userScopeId));
                          }
                        }}
                        className="text-slate-400 hover:text-blue-400"
                        title="Edit memory"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteMemoryItem(mem.id)}
                        className="text-slate-400 hover:text-red-400"
                        title="Delete memory"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500 text-center py-6">
                  No saved memories yet. Say &ldquo;Remember that...&rdquo; in chat or add one above.
                </p>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Image Generation Modal */}
      {imageModalOpen && (
        <Modal
          isOpen={imageModalOpen}
          onClose={() => setImageModalOpen(false)}
          title="AI Image Generation (DALL-E 3)"
          description="Generate visuals when OPENAI_API_KEY is configured on the server."
        >
          <form onSubmit={handleGenerateImage} className="space-y-4">
            <textarea
              rows={3}
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              placeholder="Describe the visual you want to generate..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-white focus:border-blue-500 focus:outline-none"
            />
            <select
              value={imageSize}
              onChange={(e) => setImageSize(e.target.value as typeof imageSize)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-200"
            >
              <option value="1024x1024">Square (1024x1024)</option>
              <option value="1792x1024">Landscape (1792x1024)</option>
              <option value="1024x1792">Portrait (1024x1792)</option>
            </select>

            {imageError && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200">
                {imageError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setImageModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isGeneratingImage || !imagePrompt.trim()} leftIcon={<Wand2 className="h-3.5 w-3.5" />}>
                {isGeneratingImage ? 'Generating...' : 'Generate Image'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Prompt Templates Modal */}
      {templateModalOpen && (
        <Modal
          isOpen={templateModalOpen}
          onClose={() => setTemplateModalOpen(false)}
          title="Executive AI Prompt Templates"
          description="Select a template for strategy, marketing, coding, sales, or risk audits."
        >
          <div className="space-y-4 max-h-[70vh] flex flex-col">
            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-3">
              {['All', 'Strategy', 'Marketing', 'Coding', 'Sales', 'Risk'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedCategory === cat ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {PROMPT_TEMPLATES.filter((t) => selectedCategory === 'All' || t.category === selectedCategory).map((t) => (
                <div key={t.id} className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">{t.title}</h4>
                    <Badge variant="info" className="text-[10px]">
                      {t.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-400">{t.description}</p>
                  <div className="pt-1 flex justify-end">
                    <Button
                      size="sm"
                      variant="primary"
                      className="text-xs py-1 h-7"
                      onClick={() => {
                        setInput(t.prompt);
                        setTemplateModalOpen(false);
                        textareaRef.current?.focus();
                      }}
                    >
                      Use Template
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* Reset Thread Modal */}
      {confirmClearModal && (
        <Modal
          isOpen={confirmClearModal}
          onClose={() => setConfirmClearModal(false)}
          title="Reset Active Conversation"
          description="Clear the visible conversation viewport and start a new thread?"
        >
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
            <Button variant="ghost" size="sm" onClick={() => setConfirmClearModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                startNewConversation();
                setConfirmClearModal(false);
              }}
            >
              Confirm Reset
            </Button>
          </div>
        </Modal>
      )}

      {/* Quota Modal */}
      {limitModalOpen && (
        <Modal
          isOpen={limitModalOpen}
          onClose={() => setLimitModalOpen(false)}
          title="Plan Quota Notice"
          description="Manage your active plan or add server API keys."
        >
          <div className="flex justify-end gap-3 pt-3">
            <Button variant="ghost" size="sm" onClick={() => setLimitModalOpen(false)}>
              Close
            </Button>
            <Link href="/pricing">
              <Button variant="primary" size="sm" rightIcon={<Crown className="h-3.5 w-3.5" />}>
                View Plans
              </Button>
            </Link>
          </div>
        </Modal>
      )}
    </div>
  );
}
