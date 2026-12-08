// ApexAI Executive Prompt Templates Collection

export interface PromptTemplate {
  id: string;
  category: 'Strategy' | 'Marketing' | 'Coding' | 'Sales' | 'Risk';
  title: string;
  description: string;
  prompt: string;
}

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  // 1. Strategy & Leadership
  {
    id: 'strat-1',
    category: 'Strategy',
    title: 'Board-Level Executive Strategy Memo',
    description: 'Structure an executive memo with problem diagnosis, competitive moat analysis, and ROI matrix.',
    prompt:
      'Please act as an Elite Strategic Consultant. Formulate a comprehensive Executive Strategy Memo for [INSERT PRODUCT/COMPANY]. Include:\n1. Executive Summary & Root Problem Diagnosis\n2. Three Strategic Pillar Initiatives with 12-Month Milestones\n3. Financial & ROI Sensitivity Matrix\n4. Competitive Moats & Defensibility (Network effects, switching costs)\n5. Key Risk Mitigation Governance Table.',
  },
  {
    id: 'strat-2',
    category: 'Strategy',
    title: 'Unit Economics & SaaS Growth Model',
    description: 'Break down CAC, LTV, payback period, and expansion revenue loops.',
    prompt:
      'Analyze the unit economics for a B2B SaaS platform targeting mid-market enterprises. Model the CAC, ACV ($15k/yr), Gross Margin (82%), and LTV:CAC ratio. Provide actionable recommendations to reduce churn from 1.5% to sub-0.8% and accelerate Net Revenue Retention (NRR) past 125%.',
  },

  // 2. Marketing & Growth
  {
    id: 'mkt-1',
    category: 'Marketing',
    title: 'Viral B2B Thought Leadership Thread',
    description: 'Craft a high-converting LinkedIn/X authority post with hooks and whitespace.',
    prompt:
      'Write a 5-part B2B Thought Leadership breakdown about [INSERT INDUSTRY SHIFT/AI REVOLUTION]. Structure with a counter-intuitive hook, high-density actionable insights, bulleted frameworks, and a conversational CTA that drives qualified demo inquiries.',
  },
  {
    id: 'mkt-2',
    category: 'Marketing',
    title: 'High-Converting SaaS Landing Page Copy',
    description: 'Draft headline, subheadline, benefit stack, social proof, and objection handlers.',
    prompt:
      'Write complete high-converting landing page copy for [INSERT PRODUCT]. Include:\n- Above-the-fold H1 Hook & H2 Value Proposition\n- 3 Core Benefit Sections (Outcome-oriented, not features)\n- Interactive Demo / Value Showcase Section\n- FAQ addressing the top 4 enterprise objections.',
  },

  // 3. Coding & Architecture
  {
    id: 'code-1',
    category: 'Coding',
    title: 'Full-Stack Architecture & Security Audit',
    description: 'Inspect code snippets or architecture for security vulnerabilities and bottlenecks.',
    prompt:
      'Review the following architecture or code snippet for production readiness, OWASP Top 10 security vulnerabilities, latency bottlenecks, and state hydration issues. Provide refactored TypeScript code with strict typing and unit test recommendations:\n\n[PASTE CODE HERE]',
  },
  {
    id: 'code-2',
    category: 'Coding',
    title: 'Next.js App Router API & Cache Optimization',
    description: 'Optimize Next.js routes with streaming, parallel queries, and ISR caching.',
    prompt:
      'Explain how to optimize a high-traffic Next.js 16 App Router application. Detail best practices for Server Components, dynamic streaming with Suspense, caching tags (`revalidateTag`), and database connection pooling using Supabase and Prisma.',
  },

  // 4. Sales & Copywriting
  {
    id: 'sales-1',
    category: 'Sales',
    title: 'Cold Enterprise Outbound Sequence',
    description: '3-stage hyper-personalized cold outreach sequence for C-level executives.',
    prompt:
      'Draft a 3-touch hyper-personalized cold outbound email sequence targeting VP/C-level decision makers at [TARGET COMPANIES]. Keep each under 110 words, focus on acute pain points rather than feature pitching, and use soft call-to-actions (e.g., "Worth exploring?").',
  },

  // 5. Risk & Legal Review
  {
    id: 'risk-1',
    category: 'Risk',
    title: 'Vendor Contract & SLA Risk Audit',
    description: 'Identify indemnification traps, auto-renewal gotchas, and data liability clauses.',
    prompt:
      'Audit the following contract or terms for legal and financial liabilities. Highlight: 1) Uncapped indemnification clauses, 2) Data sovereignty and IP assignment risks, 3) Auto-renewal or lock-in penalties, and 4) SLA remedy limitations with recommended redlines:\n\n[PASTE TERMS HERE]',
  },
];
