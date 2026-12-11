// ApexAI Secure Real-Time Web Research Engine (Phase 5.4)
// Supports Tavily, Brave Search, DuckDuckGo, and Wikipedia open APIs.
// NEVER fabricates search results or citations when offline.

import { neutralizeUntrustedContext } from '@/lib/security';

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  sourceEngine: 'tavily' | 'brave' | 'duckduckgo' | 'wikipedia';
}

export interface WebSearchResponse {
  query: string;
  results: WebSearchResult[];
  sourceStatus: 'live' | 'offline' | 'empty';
  errorReason?: string;
  uncertaintyNote?: string;
  summary: string;
}

export async function searchWebIntelligence(query: string): Promise<WebSearchResponse> {
  const cleanQuery = query.trim().slice(0, 200);
  if (!cleanQuery) {
    return {
      query,
      results: [],
      sourceStatus: 'empty',
      summary: '',
    };
  }

  const results: WebSearchResult[] = [];
  let networkError: string | undefined;

  // 1. Optional Tavily Search API (if TAVILY_API_KEY configured)
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (tavilyKey && !tavilyKey.includes('your-tavily')) {
    try {
      const r = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(5000),
        body: JSON.stringify({
          api_key: tavilyKey,
          query: cleanQuery,
          max_results: 5,
          search_depth: 'basic',
        }),
      });
      if (r.ok) {
        const data = await r.json();
        if (Array.isArray(data.results)) {
          for (const item of data.results) {
            if (item.url && item.content) {
              results.push({
                title: neutralizeUntrustedContext(item.title || cleanQuery, 140),
                url: item.url,
                snippet: neutralizeUntrustedContext(item.content, 500),
                sourceEngine: 'tavily',
              });
            }
          }
        }
      }
    } catch (e) {
      networkError = (e as Error).message;
    }
  }

  // 2. Optional Brave Search API (if BRAVE_SEARCH_API_KEY configured)
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (results.length < 3 && braveKey && !braveKey.includes('your-brave')) {
    try {
      const r = await fetch(
        `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(cleanQuery)}&count=5`,
        {
          headers: {
            Accept: 'application/json',
            'X-Subscription-Token': braveKey,
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (r.ok) {
        const data = await r.json();
        const webResults = data?.web?.results || [];
        for (const item of webResults) {
          if (item.url && item.description) {
            results.push({
              title: neutralizeUntrustedContext(item.title || cleanQuery, 140),
              url: item.url,
              snippet: neutralizeUntrustedContext(item.description, 500),
              sourceEngine: 'brave',
            });
          }
        }
      }
    } catch (e) {
      networkError = (e as Error).message;
    }
  }

  // 3. DuckDuckGo Instant Answer + HTML Fallback (Free, no key required)
  if (results.length < 3) {
    try {
      const ddgRes = await fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQuery)}&format=json&no_html=1&skip_disambig=1`,
        {
          signal: AbortSignal.timeout(4000),
          headers: { 'User-Agent': 'ApexAI-WebResearch/2.0' },
        }
      );
      if (ddgRes.ok) {
        const data = await ddgRes.json().catch(() => null);
        if (data?.AbstractText && data?.AbstractURL) {
          results.push({
            title: neutralizeUntrustedContext(data.Heading || cleanQuery, 120),
            url: data.AbstractURL,
            snippet: neutralizeUntrustedContext(data.AbstractText, 500),
            sourceEngine: 'duckduckgo',
          });
        }
        if (Array.isArray(data?.RelatedTopics)) {
          for (const topic of data.RelatedTopics.slice(0, 3)) {
            if (topic.Text && topic.FirstURL) {
              results.push({
                title: neutralizeUntrustedContext(topic.Text.split(' - ')[0] || cleanQuery, 100),
                url: topic.FirstURL,
                snippet: neutralizeUntrustedContext(topic.Text, 400),
                sourceEngine: 'duckduckgo',
              });
            }
          }
        }
      }
    } catch (e) {
      networkError = (e as Error).message;
    }
  }

  // 4. DuckDuckGo HTML public search snippets
  if (results.length < 3) {
    try {
      const htmlRes = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(cleanQuery)}`, {
        signal: AbortSignal.timeout(4500),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36',
        },
      });
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const snippetMatches = [...html.matchAll(/<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/gi)];
        const urlMatches = [...html.matchAll(/<a class="result__url[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)];
        const titleMatches = [...html.matchAll(/<a class="result__title[^>]*>([\s\S]*?)<\/a>/gi)];

        for (let i = 0; i < Math.min(4, snippetMatches.length); i++) {
          const cleanSnippet = (snippetMatches[i]?.[1] || '').replace(/<[^>]*>/g, '').trim();
          const cleanTitle = (titleMatches[i]?.[1] || cleanQuery).replace(/<[^>]*>/g, '').trim();
          const rawUrl = urlMatches[i]?.[1] || '';

          if (cleanSnippet && rawUrl.startsWith('http') && !results.some((r) => r.url === rawUrl)) {
            results.push({
              title: neutralizeUntrustedContext(cleanTitle, 140),
              url: rawUrl,
              snippet: neutralizeUntrustedContext(cleanSnippet, 500),
              sourceEngine: 'duckduckgo',
            });
          }
        }
      }
    } catch (e) {
      networkError = networkError || (e as Error).message;
    }
  }

  // 5. Wikipedia REST summary supplement for factual / entity queries
  if (results.length < 2) {
    try {
      const wikiSearch = await fetch(
        `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(cleanQuery)}&limit=2&format=json`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (wikiSearch.ok) {
        const data = (await wikiSearch.json()) as [string, string[], string[], string[]];
        const titles = data?.[1] || [];
        const descs = data?.[2] || [];
        const urls = data?.[3] || [];
        for (let i = 0; i < titles.length; i++) {
          if (urls[i]) {
            results.push({
              title: neutralizeUntrustedContext(titles[i], 120),
              url: urls[i],
              snippet: neutralizeUntrustedContext(descs[i] || `Wikipedia reference article for ${titles[i]}.`, 450),
              sourceEngine: 'wikipedia',
            });
          }
        }
      }
    } catch (e) {
      networkError = networkError || (e as Error).message;
    }
  }

  // Honest offline/empty handling — NEVER fabricate fake search results!
  if (results.length === 0) {
    return {
      query: cleanQuery,
      results: [],
      sourceStatus: networkError ? 'offline' : 'empty',
      errorReason: networkError || 'No public search results matched this query.',
      uncertaintyNote:
        'Live web research could not retrieve verified external results. Any answer without live results should be treated as general knowledge and verified independently.',
      summary: '',
    };
  }

  const formattedSummary = results
    .map((r, i) => `[Web Source ${i + 1} - ${r.sourceEngine}]: "${r.title}"\nURL: ${r.url}\nExcerpt: ${r.snippet}`)
    .join('\n\n');

  return {
    query: cleanQuery,
    results,
    sourceStatus: 'live',
    uncertaintyNote:
      results.length < 2
        ? 'Limited source coverage (1 source returned). Cross-verify critical facts.'
        : undefined,
    summary: formattedSummary,
  };
}
