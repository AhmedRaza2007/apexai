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
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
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
import { getModelDescriptor } from '@/lib/ai/providers';
import { getLocalKnowledgeCollections, searchKnowledgeBase } from '@/lib/ai/knowledge';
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

interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  modelUsed?: string;
  providerUsed?: string;
}

// Memoized single message bubble to prevent re-rendering entire conversation on each stream chunk
const ChatMessageBubble = React.memo(function ChatMessageBubble({
  message,
  isLastAssistant,
  isLoading,
  copiedId,
  speakingId,
  onCopy,
  onSpeak,
  onRegenerate,
  onEdit,
}: {
  message: Message;
  isLastAssistant: boolean;
  isLoading: boolean;
  copiedId: string | null;
  speakingId: string | null;
  onCopy: (id: string, text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onRegenerate: () => void;
  onEdit?: (text: string) => void;
}) {
  const isUser = message.role === 'user';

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
        {isUser ? (
          <div className="whitespace-pre-wrap">{message.content}</div>
        ) : (
          <MarkdownRenderer content={message.content} />
        )}

        {/* User Action Bar (Edit Prompt & Copy) */}
        {isUser && onEdit && (
          <div className="mt-2 pt-1.5 flex items-center justify-end gap-2 border-t border-blue-500/30 text-xs opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={() => onEdit(message.content)}
              aria-label="Edit message"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-blue-100 hover:bg-blue-700/50 transition-colors text-[11px]"
            >
              <Edit2 className="h-3 w-3" />
              <span>Edit</span>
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

        {/* Actions Bar for Assistant Responses */}
        {!isUser && message.content && (
          <div className="mt-3 pt-2 flex items-center justify-between border-t border-slate-800/60 text-xs">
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
                    <span className="text-[11px]">Copy response</span>
                  </>
                )}
              </button>

              <button
                onClick={() => onSpeak(message.id, message.content)}
                aria-label={speakingId === message.id ? "Stop voice audio" : "Listen to response"}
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
            </div>

            {message.modelUsed && (
              <span className="text-[10px] text-slate-500 font-mono">
                {message.modelUsed}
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

export default function ChatAssistantPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Hello! I am your **ApexAI Assistant**, equipped with multi-model intelligence, custom knowledge grounding, and coding capabilities.\n\nHow can I help you today?\n- **Draft high-impact business strategies** and proposals\n- **Explain complex technical & coding concepts** with examples\n- **Analyze market expansion opportunities** and competitive moats\n- **Ground answers in your private documents** via Knowledge Studio',
      createdAt: new Date().toISOString(),
    },
  ]);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<LocalConversation[]>([]);
  const [model, setModel] = useState('apexai-native-v2');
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
  const [isListening, setIsListening] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const userScrolledUpRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const filteredConversations = useMemo(() => {
    if (!searchThreadQuery.trim()) return conversations;
    const q = searchThreadQuery.toLowerCase();
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchThreadQuery]);

  // Load knowledge collection info
  useEffect(() => {
    const timer = setTimeout(() => {
      const collections = getLocalKnowledgeCollections();
      const count = collections.reduce((acc, c) => acc + c.documents.length, 0);
      setKnowledgeDocCount(count);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Cleanup in-flight requests and voice recognition on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Load chat conversations from Supabase or LocalStorage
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

    const local = getLocalConversations();
    setConversations(local);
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
    const distanceFromBottom = scrollHeight - (scrollTop + clientHeight);
    userScrolledUpRef.current = distanceFromBottom > 120;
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

  const handleEditPrompt = useCallback((text: string) => {
    setInput(text);
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 140)}px`;
    }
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
      // Clean markdown code blocks and symbols for natural voice playback
      const cleanText = text
        .replace(/```[\s\S]*?```/g, 'Code block omitted.')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/[#*_~>]/g, '')
        .trim();

      if (!cleanText) return;

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.onend = () => setSpeakingId(null);
      utterance.onerror = () => setSpeakingId(null);

      setSpeakingId(id);
      window.speechSynthesis.speak(utterance);
    },
    [speakingId]
  );

  const handleExportChat = useCallback(() => {
    if (messages.length === 0) return;
    const activeTitle = conversations.find((c) => c.id === activeConversationId)?.title || 'ApexAI Chat Thread';
    const dateStr = new Date().toISOString().slice(0, 10);
    let md = `# ${activeTitle}\n*Exported from ApexAI Enterprise Suite on ${new Date().toLocaleString()}*\n\n---\n\n`;
    for (const msg of messages) {
      if (msg.id === 'welcome') continue;
      const roleLabel = msg.role === 'user' ? '👤 User' : `🤖 Assistant (${msg.modelUsed || model})`;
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

  // Live Speech-to-Text Dictation
  const toggleListening = useCallback(() => {
    if (typeof window === 'undefined') return;

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      alert('Live Speech Recognition is supported in Chrome, Edge, and Safari. Please use a supported browser.');
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
      };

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

      recognition.onerror = (e: unknown) => {
        console.warn('Speech recognition error:', e);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (e) {
      console.warn('Could not start speech recognition:', e);
      setIsListening(false);
    }
  }, [isListening]);

  // File & Document Attachments Handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      const isImg = file.type.startsWith('image/');
      const reader = new FileReader();

      reader.onload = () => {
        const content = (reader.result as string) || '';
        const newAtt: ChatAttachment = {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          type: file.type || (isImg ? 'image/png' : 'text/plain'),
          size: file.size,
          data: content,
          isImage: isImg,
        };
        setAttachments((prev) => [...prev, newAtt]);
      };

      if (isImg) {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const startNewConversation = () => {
    handleStopGeneration();
    setActiveConversationId(null);
    setLastFailedPrompt(null);
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Started a fresh session. How can I assist your objectives right now?',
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
    setIsLoading(true);

    if (isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('messages')
          .select('id, role, content, created_at')
          .eq('conversation_id', convId)
          .order('created_at', { ascending: true });

        if (data && data.length > 0) {
          setMessages(
            data.map((m) => ({
              id: m.id,
              role: m.role as 'user' | 'assistant' | 'system',
              content: m.content,
              createdAt: m.created_at,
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

    if (activeConversationId === convId) {
      startNewConversation();
    }

    if (isSupabaseConfigured()) {
      try {
        const supabase = createClient();
        await supabase.from('conversations').delete().eq('id', convId);
      } catch (err) {
        console.warn('Delete conversation failed:', err);
      }
    } else {
      deleteLocalConversation(convId);
    }
  };

  const sendMessage = async (textToSend: string, isRegenerate = false) => {
    const hasAttachments = !isRegenerate && attachments.length > 0;
    const effectiveText = textToSend.trim() || (hasAttachments ? 'Please analyze the attached file(s).' : '');
    if (!effectiveText || isLoading) return;

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    // Check daily message usage limit
    const usageCheck = checkAndIncrementDailyUsage();
    if (!usageCheck.allowed) {
      setLimitModalOpen(true);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setConfigError(null);
    setLastFailedPrompt(null);
    userScrolledUpRef.current = false;

    let baseMessages = messages;

    if (isRegenerate && messages[messages.length - 1]?.role === 'assistant') {
      baseMessages = messages.slice(0, -1);
    }

    const userMessage: Message = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: hasAttachments
        ? `${effectiveText}\n\n${attachments.map((a) => `📎 Attached: **${a.name}**`).join('  ')}`
        : effectiveText,
      createdAt: new Date().toISOString(),
    };

    const newMessages = isRegenerate ? baseMessages : [...baseMessages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    // Retrieve RAG context if enabled
    let knowledgeContext = '';
    if (attachKnowledge) {
      const collections = getLocalKnowledgeCollections();
      const allDocs = collections.flatMap((c) => c.documents);
      const retrieved = searchKnowledgeBase(effectiveText, allDocs, 3);
      if (retrieved.length > 0) {
        knowledgeContext = retrieved.join('\n\n---\n\n');
      }
    }

    // Ensure conversation session exists
    let convId = activeConversationId;
    if (!convId) {
      const titleSnippet = effectiveText.slice(0, 32) + (effectiveText.length > 32 ? '...' : '');

      if (isSupabaseConfigured()) {
        try {
          const supabase = createClient();
          const {
            data: { user },
          } = await supabase.auth.getUser();

          if (user) {
            const { data: conv } = await supabase
              .from('conversations')
              .insert({
                user_id: user.id,
                title: titleSnippet,
                model,
              })
              .select('id, title, model, created_at')
              .single();

            if (conv) {
              convId = conv.id;
              setActiveConversationId(conv.id);
              setConversations((prev) => [conv as LocalConversation, ...prev]);
            }
          }
        } catch (e) {
          console.warn('Could not create Supabase thread:', e);
        }
      }

      if (!convId) {
        const localConv = saveLocalConversation(titleSnippet, model);
        convId = localConv.id;
        setActiveConversationId(convId);
        setConversations((prev) => [localConv, ...prev]);
      }
    }

    const assistantId = `ast-${Date.now()}`;
    const assistantMessage: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
    };

    const currentAttachments = [...attachments];
    setAttachments([]);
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
          attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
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
        const chunk = decoder.decode(value, { stream: true });
        streamedContent += chunk;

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
        console.log('Chat generation cancelled by user.');
        return;
      }
      console.error('Chat error:', error);
      setConfigError(error.message);
      setLastFailedPrompt(textToSend);
      setMessages((prev) => prev.filter((msg) => msg.id !== assistantId || msg.content.length > 0));
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
      setTimeout(() => scrollToBottom(false), 50);
    }
  };

  const handleRegenerate = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      sendMessage(lastUser.content, true);
    }
  }, [messages]);

  const activeDescriptor = getModelDescriptor(model);

  const promptStarters = [
    'What is JavaScript?',
    'Build an enterprise business strategy',
    'Generate 5 high-converting cold email hooks',
    'Review key risks in standard SaaS SLA agreements',
  ];

  return (
    <div className="flex h-[calc(100vh-7.5rem)] flex-col lg:flex-row gap-4">
      {/* Sessions Sidebar (Desktop) */}
      <div className="hidden lg:flex w-72 flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <Button
          onClick={startNewConversation}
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
          {filteredConversations.length > 0 ? (
            filteredConversations.map((c) => (
              <div
                key={c.id}
                onClick={() => selectConversation(c.id)}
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
            ))
          ) : (
            <div className="px-2 py-4 text-center text-xs text-slate-500">
              {searchThreadQuery ? 'No matching threads found.' : 'No saved conversations yet.'}
            </div>
          )}
        </div>

        {/* Model Selector */}
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-medium text-slate-400">Inference Model</label>
            <span className="text-[10px] text-blue-400 font-semibold">{activeDescriptor.badge}</span>
          </div>

          <div className="relative">
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-blue-500 focus:outline-none appearance-none pr-7"
            >
              <optgroup label="Autonomous Engine (Offline Ready)">
                <option value="apexai-native-v2">⚡ ApexAI Native Model (Free)</option>
              </optgroup>
              <optgroup label="Anthropic (US Flagship)">
                <option value="claude-3-5-sonnet-20241022">Claude 3.5 Sonnet (Anthropic US)</option>
              </optgroup>
              <optgroup label="Google Gemini">
                <option value="gemini-1.5-flash">Gemini 1.5 Flash (Ultra-Fast)</option>
                <option value="gemini-1.5-pro">Gemini 1.5 Pro (Flagship Reasoning)</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash (Next-Gen)</option>
              </optgroup>
              <optgroup label="OpenRouter Free Models">
                <option value="meta-llama/llama-3.3-70b-instruct:free">Llama 3.3 70B (Free)</option>
                <option value="google/gemini-2.0-flash-exp:free">Gemini 2.0 Flash Exp (Free)</option>
                <option value="mistralai/mistral-7b-instruct:free">Mistral 7B (Free)</option>
                <option value="qwen/qwen-2.5-coder-32b-instruct:free">Qwen 2.5 Coder 32B (Free)</option>
              </optgroup>
              <optgroup label="OpenAI">
                <option value="gpt-4o-mini">GPT-4o Mini</option>
                <option value="gpt-4o">GPT-4o Omni (Deep Analysis)</option>
              </optgroup>
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          </div>

          {/* RAG Knowledge Attachment Toggle */}
          <div className="pt-2 border-t border-slate-800/60">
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
                <span>Attach Knowledge</span>
              </div>
              <Badge variant={attachKnowledge ? 'info' : 'default'} className="text-[10px] py-0 px-1.5">
                {attachKnowledge ? `${knowledgeDocCount} Docs` : 'Off'}
              </Badge>
            </button>
          </div>
        </div>
      </div>

      {/* Main Chat Interface */}
      <div className="flex flex-1 flex-col rounded-xl border border-slate-800 bg-slate-900/50 backdrop-blur-md overflow-hidden min-w-0">
        {/* Chat Header Bar */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 bg-slate-950/40">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">{activeDescriptor.name}</h2>
                <Badge variant="info" className="text-[10px] py-0 px-1.5">
                  {activeDescriptor.providerName}
                </Badge>
                {attachKnowledge && (
                  <Badge variant="success" className="text-[10px] py-0 px-1.5">
                    RAG Grounded
                  </Badge>
                )}
              </div>
              <p className="text-[10px] text-slate-400">
                {activeDescriptor.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              <span className="hidden sm:inline">Reset Thread</span>
              <span className="sm:hidden">Reset</span>
            </Button>
          </div>
        </div>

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
          {messages.map((message, index) => (
            <ChatMessageBubble
              key={message.id}
              message={message}
              isLastAssistant={message.role === 'assistant' && index === messages.length - 1}
              isLoading={isLoading}
              copiedId={copiedId}
              speakingId={speakingId}
              onCopy={handleCopy}
              onSpeak={handleSpeak}
              onRegenerate={handleRegenerate}
              onEdit={message.role === 'user' ? handleEditPrompt : undefined}
            />
          ))}

          {/* Streaming loading skeleton */}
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
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-red-500/50 hover:bg-red-950/30 hover:text-red-300 transition-colors shadow-sm"
              >
                <Square className="h-3 w-3 fill-current text-red-400" />
                <span>Stop Generating</span>
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Prompt Starters Suggestions */}
        {messages.length <= 1 && (
          <div className="px-4 py-2 bg-slate-950/30 border-t border-slate-800/60">
            <p className="text-[11px] text-slate-400 font-medium mb-1.5">Suggested queries:</p>
            <div className="flex flex-wrap gap-1.5">
              {promptStarters.map((starter, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setInput(starter);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1 text-xs text-slate-300 hover:border-blue-500/40 hover:text-white transition-colors disabled:opacity-50"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3 sm:p-4 bg-slate-950/60 border-t border-slate-800/80 space-y-2.5"
        >
          {/* File Attachments Preview Pill Strip */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 pb-1">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-950/40 px-2.5 py-1 text-xs text-blue-200 shadow-sm"
                >
                  {att.isImage ? (
                    <ImageIcon className="h-3.5 w-3.5 text-blue-400" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-blue-400" />
                  )}
                  <span className="max-w-[150px] truncate text-[11px] font-medium">{att.name}</span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label="Remove attachment"
                    className="ml-1 rounded p-0.5 text-blue-300 hover:bg-blue-900/60 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Voice Listening Active Notification */}
          {isListening && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs text-red-200 animate-pulse">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              <span className="font-medium">Live Dictation Active: Speak naturally into your microphone...</span>
              <button
                type="button"
                onClick={toggleListening}
                className="ml-auto text-[11px] underline font-semibold text-red-300 hover:text-white"
              >
                Stop
              </button>
            </div>
          )}

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.pdf,.txt,.md,.csv,.docx"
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
                  sendMessage(input);
                }
              }}
              placeholder={`Message ${activeDescriptor.name}... (Shift+Enter for newline)`}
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

          {/* Quick Action Toolbar (Attach, Mic, Web Search, Templates) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <div className="flex items-center gap-1.5">
              {/* Attach File Button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach documents or images"
                className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                <span className="text-[11px] hidden sm:inline">Attach</span>
              </button>

              {/* Live Mic Voice Dictation Button */}
              <button
                type="button"
                onClick={toggleListening}
                title={isListening ? 'Stop live voice dictation' : 'Speak your prompt with live voice recognition'}
                className={`flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  isListening
                    ? 'border-red-500/60 bg-red-900/40 text-red-300 shadow-md shadow-red-500/20'
                    : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-3.5 w-3.5 animate-pulse text-red-400" />
                ) : (
                  <Mic className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span className="hidden sm:inline">{isListening ? 'Listening...' : 'Voice Dictate'}</span>
              </button>

              {/* Web Search Grounding Toggle */}
              <button
                type="button"
                onClick={() => setWebSearch(!webSearch)}
                title="Ground responses with real-time web search"
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  webSearch
                    ? 'border-blue-500/50 bg-blue-600/20 text-blue-300 shadow-sm'
                    : 'border-slate-800 bg-slate-900/80 text-slate-400 hover:border-slate-700 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Globe className={`h-3.5 w-3.5 ${webSearch ? 'text-blue-400' : 'text-slate-500'}`} />
                <span>Web Search</span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    webSearch ? 'bg-blue-400 shadow-[0_0_6px_#38bdf8]' : 'bg-slate-600'
                  }`}
                />
              </button>
            </div>

            {/* Prompt Templates Library Button */}
            <button
              type="button"
              onClick={() => setTemplateModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-[11px] text-amber-300 hover:border-amber-500/40 hover:bg-slate-800 transition-colors"
            >
              <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              <span>Prompt Templates</span>
            </button>
          </div>
        </form>
      </div>

      {/* Prompt Templates Library Modal */}
      {templateModalOpen && (
        <Modal
          isOpen={templateModalOpen}
          onClose={() => setTemplateModalOpen(false)}
          title="Executive AI Prompt Templates"
          description="Select a pre-engineered prompt to accelerate strategic planning, copy generation, and technical reviews."
        >
          <div className="space-y-4 max-h-[70vh] flex flex-col">
            {/* Category Pills */}
            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-3">
              {['All', 'Strategy', 'Marketing', 'Coding', 'Sales', 'Risk'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    selectedCategory === cat
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-900 text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Templates List */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {PROMPT_TEMPLATES.filter(
                (t) => selectedCategory === 'All' || t.category === selectedCategory
              ).map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 space-y-2 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">{t.title}</h4>
                    <span className="rounded bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-400 border border-blue-500/20">
                      {t.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{t.description}</p>
                  <div className="pt-2 flex items-center justify-end">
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

      {/* Reset Thread Confirmation Modal */}
      {confirmClearModal && (
        <Modal
          isOpen={confirmClearModal}
          onClose={() => setConfirmClearModal(false)}
          title="Reset Active Conversation"
          description="Are you sure you want to clear the current messages in this thread?"
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-300">
              This will reset the visible conversation viewport. Your saved conversations in the sidebar will remain accessible.
            </p>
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
          </div>
        </Modal>
      )}

      {/* Daily Usage Limit Modal */}
      {limitModalOpen && (
        <Modal
          isOpen={limitModalOpen}
          onClose={() => setLimitModalOpen(false)}
          title="Daily Message Quota Reached"
          description="You have reached your daily message allowance for the Free tier."
        >
          <div className="space-y-4">
            <p className="text-xs text-slate-300 leading-relaxed">
              Your free quota resets at 00:00 UTC. To unlock 250 daily messages, flagship models (GPT-4o, Gemini 1.5 Pro), and AI Video Studio credits, upgrade to <strong>Pro</strong>.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <Button variant="ghost" size="sm" onClick={() => setLimitModalOpen(false)}>
                Maybe Later
              </Button>
              <Link href="/pricing">
                <Button variant="primary" size="sm" rightIcon={<Crown className="h-3.5 w-3.5" />}>
                  View Pro Plans
                </Button>
              </Link>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
