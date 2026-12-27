# ApexAI — Enterprise AI Platform & Video Studio

> A modern, ChatGPT-style AI platform featuring multi-model inference (Google Gemini, OpenRouter Free, OpenAI, and ApexAI Native), subscription tiers, custom document Knowledge Studio (RAG), and an AI Video Studio.

---

## 🌟 Key Capabilities & Upgraded Architecture

### 1. Conversational Chat & Intent Detection
- **Intent-Aware Chat**: Simple greetings ("Hi", "Hello") receive warm, natural replies ("Hello! How can I help you today?"). Technical questions ("What is JavaScript?") return clear explanations with code examples. Business requests ("Build a business strategy") produce structured strategic roadmaps.
- **Live Voice Dictation & Text-to-Speech**: Click the microphone icon to speak prompts hands-free, or click **Listen** on any assistant reply for spoken audio playback.
- **File & Document Attachments**: Attach `.txt`, `.md`, `.csv`, `.pdf`, `.docx`, or image files directly in chat for document-grounded analysis.
- **Live Web Search Grounding**: Toggle **Web Search** in chat to fetch real-time web context and cite sources.
- **Executive Prompt Templates & Export**: Browse categorized strategic/marketing/coding prompt templates, search past threads, and export full threads to Markdown.
- **Global Command Palette (`Ctrl + K`)**: Instant keyboard spotlight launcher across all studios, tools, and workspace settings.
- **Live ChatGPT-Style Canvas Split-Pane (`CanvasPane`)**: Click **Canvas** in the header or **Open in Canvas** on any code block or AI response to preview live HTML/CSS/SVG/JS/Markdown, edit directly, refine via AI prompts, and export.
- **Zero Thread-Lockup**: Throttled stream rendering (40ms buffer) and layout-safe instant scrolling prevent Chrome compositor freezing.

### 2. Provider-Based Multi-Model Architecture
Select from actual frontier and open-source models with transparent provider badges:
- **Anthropic (US Flagship)**: Claude 3.5 Sonnet (`claude-3-5-sonnet-20241022`) via `ANTHROPIC_API_KEY`.
- **Google Gemini**: Gemini 1.5 Flash (1M context), Gemini 1.5 Pro (2M context), and Gemini 2.0 Flash (`GEMINI_API_KEY`).
- **OpenRouter Free Models**: Meta Llama 3.3 70B, Gemini 2.0 Flash Exp, Mistral 7B Instruct, and Qwen 2.5 Coder 32B (`OPENROUTER_API_KEY`).
- **OpenAI**: GPT-4o Mini and GPT-4o Omni (`OPENAI_API_KEY`).
- **ApexAI Native Engine**: 100% offline, zero-cost fallback with zero external dependencies.

### 3. Executive Report Architect (`/reports`)
- **Board-Level Strategic Dossiers**: Multi-section synthesis covering Executive Summaries, Problem Statements, Financial Forecast Matrices, Competitive Moats, Roadmap Milestones, and Risk Governance.
- **Export Formats**: One-click Print/PDF styling and direct Markdown file download.
- **Tone & Length Customization**: Conservative Board-Level, Balanced Strategic, or High-Growth Venture styles with Compact, Standard, or Comprehensive depths.

### 4. Voice & Audio Intelligence Studio (`/audio`)
- **Speech-to-Text Meeting Transcription**: Powered by OpenAI Whisper (`whisper-1`) with automated Executive Action-Item and Decision extraction.
- **Live Microphone Dictation**: In-browser Web Audio API recording for real-time meeting transcription.
- **Neural Voice Synthesis (TTS)**: Text-to-speech with natural American vocal models (Alloy, Echo, Fable, Onyx, Nova, Shimmer) and direct MP3 audio export.

### 5. Subscription, Team Workspace (`/workspace`) & Payment System
Three structured tiers with **Unlimited AI Conversations** across all plans:
- **FREE (Unlimited Access)**: Unlimited AI messages & conversations, access to all models, Executive Reports, 250 Video Credits/mo, and 150 Audio Minutes/mo.
- **PRO ($29/mo or $290/yr)**: Unlimited AI messages, 1,000 Video Credits/mo (1080p HD), 500 Audio Minutes/mo, priority inference routing, and team workspace access.
- **BUSINESS ($79/mo or $790/yr)**: Unlimited AI messages, 5,000 Video Credits/mo, 2,500 Audio Minutes/mo, team workspace seat & role management (`/workspace`), and dedicated SLA support.
- **Global Merchant Compliance**: Built with a multi-gateway abstraction:
  - **Lemon Squeezy** (Merchant of Record supporting Pakistan, UAE, US, UK, EU, and 135+ countries).
  - **Stripe** (For businesses with registered international entities).
  - **Sandbox Developer Gateway** for instant, safe testing of plan upgrades, invoice generation, and credit assignment without payment fraud.

### 4. AI Video Studio (`/video`)
- **Text-to-Video & Image-to-Video**: Generate dynamic video clips from natural text prompts or reference image URLs.
- **AI Prompt Enhancer**: Click "✨ Enhance with AI" to automatically append cinematographic camera directions, lighting details, and lens specifications.
- **Visual Styles**: Cinematic Movie, Hyper-Realistic, 3D Octane/Pixar, Cyberpunk Neon, Studio Anime, and Corporate Minimal.
- **Formats**: 16:9 Landscape, 9:16 Vertical (Reels/TikTok), 1:1 Square. Durations: 3s, 5s, 10s. Resolutions: 720p HD and 1080p Full HD.
- **Credit Metering**: Transparent credit costs (3-12 credits) displayed before submission.
- **Video Preview Player**: Embedded HTML5 player with play/pause, loop, fullscreen, and direct MP4 download.
- **Generation History**: Revisit and replay previously rendered video projects.

### 5. Custom AI Knowledge Studio & RAG (`/knowledge`)
- **Document Ingestion**: Upload Markdown, TXT, CSV, DOCX, or paste guidelines directly.
- **Intelligent Chunking & Semantic RAG**: Splits documents into passages and scores relevance using term-frequency semantic retrieval.
- **Chat Grounding**: Enable the "Attach Knowledge Base" toggle in Chat to ground responses in uploaded company guidelines with source citations.
- **Honest Educational Disclosure**: The studio clearly informs users that document uploading injects retrieval context at inference time (RAG) and does not modify the weights of foundation models. (For heuristic parameter tuning, use the Model Training Studio at `/train`).

### 6. Dynamic AI Business Tools
- **Email Drafter**: Tailors subject line options and email copy using exact recipient, tone, and key points.
- **Social Captions**: Produces platform-optimized posts with hooks, whitespace formatting, CTAs, and hashtags.
- **Product Copy**: Transforms specifications into customer benefits, taglines, and conversion CTAs.
- **Document Summarizer**: Generates 1-sentence executive summaries, key takeaways, and ownership matrices.
- **Strategy Brainstorming**: Provides structured blueprints with implementation timelines and ROI horizon tables.

---

## 🛠️ Tech Stack

- **Framework**: Next.js 16 (App Router with Webpack)
- **Language**: TypeScript (Strict type checking, zero emit errors)
- **Styling**: Tailwind CSS v4 (Dark Navy `#0B0F19`, Slate `#111827`, Electric Blue `#2563EB`)
- **Icons**: Lucide React
- **AI Providers**: OpenAI SDK, Anthropic Claude, Google Gemini, Groq Cloud, OpenRouter, Ollama Local, Custom OpenAI-Compatible, plus an honest Rule-Based Fallback.
- **Database & Auth**: Supabase SSR PostgreSQL with strict Row Level Security (`001_initial_schema.sql` & `002_intelligence_and_memory.sql`) + User-Scoped Local Mode.

---

## 🚀 Getting Started

### 1. Installation

```bash
pnpm install
```

### 2. Development Server

```bash
pnpm dev
```
Open [http://localhost:3000](http://localhost:3000) to access the platform.

### 3. Environment Variables

Copy `.env.example` to `.env.local` and configure any AI providers you want active:

```bash
cp .env.example .env.local
```

Key server-side environment variables:
- `GEMINI_API_KEY`: Google Gemini API key (`gemini-2.0-flash`, `gemini-1.5-pro`)
- `GROQ_API_KEY`: Groq Cloud API key (`llama-3.3-70b-versatile`)
- `OPENAI_API_KEY`: OpenAI API key (`gpt-4o`, `gpt-4o-mini`, Whisper, TTS, DALL-E 3)
- `ANTHROPIC_API_KEY`: Anthropic Claude API key (`claude-3-5-sonnet-20241022`)
- `OPENROUTER_API_KEY`: OpenRouter API key (free open-weights models)
- `OLLAMA_ENABLED=true` / `OLLAMA_BASE_URL`: Connect local Ollama LLMs
- `TAVILY_API_KEY` / `BRAVE_SEARCH_API_KEY`: Optional enhanced web research (DuckDuckGo/Wikipedia work without keys)
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Supabase Auth & PostgreSQL RLS (`supabase/migrations/001_initial_schema.sql` + `002_intelligence_and_memory.sql`)

### 4. Verification, Tests & Production Build

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm run build
```
