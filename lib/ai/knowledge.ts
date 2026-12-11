// ApexAI Knowledge Studio & Vector Retrieval-Augmented Generation (RAG) Engine (Phase 5.3)
// Supports chunking, deterministic cosine vector indexing + optional external embeddings, and strict source citations.

export interface KnowledgeChunk {
  text: string;
  vector?: number[];
}

export interface KnowledgeDocument {
  id: string;
  name: string;
  type: 'pdf' | 'txt' | 'docx' | 'md' | 'csv' | 'json';
  sizeBytes: number;
  content: string;
  chunks: string[];
  chunkVectors?: number[][];
  embeddingMethod?: 'local-vector' | 'openai' | 'gemini';
  tags: string[];
  uploadedAt: string;
}

export interface KnowledgeCollection {
  id: string;
  title: string;
  customInstructions: string;
  documents: KnowledgeDocument[];
  updatedAt: string;
}

const STORAGE_KEY_KNOWLEDGE = 'apexai_knowledge_collections';

export const DEFAULT_COLLECTION: KnowledgeCollection = {
  id: 'col-default',
  title: 'Enterprise Standard Operating Procedures',
  customInstructions:
    'Prioritize compliance with SOC2 Type II, GDPR Article 32, and enterprise data encryption standards. Always cite exact document sections.',
  updatedAt: new Date().toISOString(),
  documents: [
    {
      id: 'doc-sla-policy',
      name: 'Enterprise_SLA_Guidelines_2026.md',
      type: 'md',
      sizeBytes: 4200,
      embeddingMethod: 'local-vector',
      content: `# Enterprise SLA & Vendor Governance Standards 2026
## 1. System Availability Guarantees
All production SaaS workloads must adhere to a minimum 99.9% monthly uptime SLA. Planned maintenance windows must be scheduled between 02:00 UTC and 04:00 UTC on Sundays, with at least 5 business days advance notification.

## 2. Security Breach Notification
Vendors must notify the Chief Information Security Officer (CISO) within 72 hours of any confirmed or suspected unauthorized access to customer confidential data.

## 3. Remedies & Service Credits
If monthly uptime drops below 99.5%, a 10% credit applies. If uptime drops below 98.0%, customer reserves the right to terminate for cause with zero termination penalties.`,
      chunks: [
        'Enterprise SLA & Vendor Governance Standards 2026. System Availability Guarantees: All production SaaS workloads must adhere to a minimum 99.9% monthly uptime SLA. Planned maintenance windows must be scheduled between 02:00 UTC and 04:00 UTC on Sundays, with at least 5 business days advance notification.',
        'Security Breach Notification: Vendors must notify the Chief Information Security Officer (CISO) within 72 hours of any confirmed or suspected unauthorized access to customer confidential data.',
        'Remedies & Service Credits: If monthly uptime drops below 99.5%, a 10% credit applies. If uptime drops below 98.0%, customer reserves the right to terminate for cause with zero termination penalties.',
      ],
      tags: ['compliance', 'sla', 'security'],
      uploadedAt: new Date().toISOString(),
    },
  ],
};

// Split raw document text into retrievable passage chunks with overlap
export function chunkDocumentText(text: string, chunkSize: number = 650, overlap: number = 120): string[] {
  const cleanText = (text || '').replace(/\r\n/g, '\n').trim();
  if (!cleanText) return [];

  const paragraphs = cleanText.split(/\n\s*\n/);
  const chunks: string[] = [];
  let currentChunk = '';

  for (const para of paragraphs) {
    const clean = para.trim();
    if (!clean) continue;

    // Split overly long single paragraphs (e.g., CSV or dense PDF text)
    if (clean.length > chunkSize) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
        currentChunk = '';
      }
      let idx = 0;
      while (idx < clean.length) {
        chunks.push(clean.slice(idx, idx + chunkSize).trim());
        idx += Math.max(100, chunkSize - overlap);
      }
      continue;
    }

    if ((currentChunk + ' ' + clean).length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      currentChunk = currentChunk.slice(-overlap) + ' ' + clean;
    } else {
      currentChunk += (currentChunk ? '\n\n' : '') + clean;
    }
  }

  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }

  return chunks.length > 0 ? chunks : [cleanText.slice(0, chunkSize)];
}

// Deterministic 128-dimension normalized hashed feature vector (for fast local vector cosine search)
const VECTOR_DIM = 128;

export function computeLocalVector(text: string): number[] {
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  const tokens = (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const hash = fnv1aHash(token);
    const bucket = Math.abs(hash) % VECTOR_DIM;
    vec[bucket] += 1;

    // Bigram hashing for phrase context
    if (i + 1 < tokens.length) {
      const bigramHash = fnv1aHash(`${token}_${tokens[i + 1]}`);
      vec[Math.abs(bigramHash) % VECTOR_DIM] += 0.75;
    }
  }

  // L2 normalize
  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) vec[i] /= norm;
  }
  return vec;
}

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash | 0;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export interface SearchHit {
  docName: string;
  chunkIndex: number;
  text: string;
  score: number;
}

export function searchKnowledgeHits(query: string, documents: KnowledgeDocument[], topK: number = 4): SearchHit[] {
  const qVec = computeLocalVector(query);
  const terms = query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2);

  if (terms.length === 0 && !query.trim()) return [];

  const hits: SearchHit[] = [];

  for (const doc of documents) {
    for (let idx = 0; idx < doc.chunks.length; idx++) {
      const chunk = doc.chunks[idx];
      const lower = chunk.toLowerCase();

      // Lexical score
      let lexicalScore = 0;
      for (const term of terms) {
        if (lower.includes(term)) {
          lexicalScore += 1.5;
          const matches = lower.split(term).length - 1;
          lexicalScore += Math.min(2, matches * 0.4);
        }
      }

      // Vector cosine similarity score
      const chunkVec = doc.chunkVectors?.[idx] || computeLocalVector(chunk);
      const cosScore = cosineSimilarity(qVec, chunkVec);

      const combinedScore = cosScore * 4 + lexicalScore;
      if (combinedScore > 0.35) {
        hits.push({
          docName: doc.name,
          chunkIndex: idx + 1,
          text: chunk,
          score: Number(combinedScore.toFixed(2)),
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, topK);
}

// Retrieve formatted RAG context chunks with explicit citation headers
export function searchKnowledgeBase(query: string, documents: KnowledgeDocument[], topK: number = 3): string[] {
  return searchKnowledgeHits(query, documents, topK).map(
    (hit) => `[Source: ${hit.docName} | Passage #${hit.chunkIndex} | Relevance: ${hit.score}]\n${hit.text}`
  );
}

export function getLocalKnowledgeCollections(): KnowledgeCollection[] {
  if (typeof window === 'undefined') return [DEFAULT_COLLECTION];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_KNOWLEDGE);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Could not read knowledge collections:', e);
  }
  return [DEFAULT_COLLECTION];
}

export function saveLocalKnowledgeCollections(collections: KnowledgeCollection[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_KNOWLEDGE, JSON.stringify(collections));
  } catch (e) {
    console.warn('Could not save knowledge collections:', e);
  }
}
