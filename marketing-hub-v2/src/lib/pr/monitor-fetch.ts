import { createHash } from "node:crypto";
import {
  containsStrictBrandPhrase,
  splitKeywordTerms,
  urlSuggestsBrand,
} from "@/lib/pr/mention-match";
import { htmlToPlainText } from "@/lib/pr/mention-normalize";
import type { PrMonitorMentionSource } from "@/lib/types";

/**
 * Fetch news, social, and web mentions for a monitoring query.
 * Uses Google News RSS, GDELT global press, Reddit, and Bluesky by default,
 * plus NewsAPI when NEWS_API_KEY is set.
 */

export type MonitorFetchResult = {
  title: string;
  url: string;
  outlet: string;
  published_at: string | null;
  snippet: string;
  language: string;
  external_id: string;
  source?: PrMonitorMentionSource;
};

const PAGE_SIZE = 100;
/** Developer plans often reject page 2+; keep fetching until empty or plan limit. */
const MAX_PAGES = 3;
/** First-run lookback across all channels (days). Keeps the inbox recent. */
const FIRST_RUN_LOOKBACK_DAYS = 7;
const RUN_OVERLAP_MS = 48 * 60 * 60 * 1000;

function splitTerms(raw: string): string[] {
  return splitKeywordTerms(raw);
}

/**
 * Quoted phrases for the search API. "&" and "and" are both searched. The
 * ampersand-less form ("Peters May") is deliberately not searched because it
 * matches unrelated people and verbs ("Lily Peters may avoid...").
 */
export function newsApiKeywordQuery(keywords: string): string {
  const clauses = splitTerms(keywords).flatMap((phrase) => {
    const clean = phrase.replace(/"/g, "").replace(/\s+/g, " ").trim();
    if (!clean) return [];
    const forms = new Set<string>([
      clean,
      clean.replace(/\s*&\s*/g, " and ").replace(/\s+/g, " ").trim(),
      clean.replace(/\s+and\s+/gi, " & ").replace(/\s+/g, " ").trim(),
    ]);
    return [...forms].filter(Boolean).map((form) => `"${form}"`);
  });
  return [...new Set(clauses)].join(" OR ");
}

/** Full-URL hash so two articles on the same site stay distinct. */
export function newsApiExternalId(link: string): string {
  return `newsapi:${createHash("sha256").update(link).digest("hex")}`;
}

/** First language code from a comma-separated list, or empty for all languages. */
export function newsApiLanguageParam(languages: string): string {
  const first = languages
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase())
    .find(Boolean);
  return first && /^[a-z]{2}$/.test(first) ? first : "";
}

/**
 * Shared cutoff ISO for every monitoring channel. Uses last_run_at minus a
 * 48-hour overlap so delayed articles are not skipped between runs, or a
 * 7-day lookback on the first run (historic archives stay out of the inbox).
 */
export function newsApiFromDate(
  lastRunAt: string | null | undefined,
  now = new Date()
): string {
  if (lastRunAt) {
    const parsed = new Date(lastRunAt);
    if (!Number.isNaN(parsed.getTime())) {
      const overlap = new Date(parsed.getTime() - RUN_OVERLAP_MS);
      return overlap.toISOString();
    }
  }
  const lookback = new Date(
    now.getTime() - FIRST_RUN_LOOKBACK_DAYS * 24 * 60 * 60 * 1000
  );
  return lookback.toISOString();
}

/** Millisecond cutoff matching {@link newsApiFromDate}. */
export function monitorCutoffMs(
  lastRunAt: string | null | undefined,
  now = new Date()
): number {
  return new Date(newsApiFromDate(lastRunAt, now)).getTime();
}

/**
 * Keep only mentions published on or after the lookback cutoff.
 * Undated items are dropped so historic undated feed noise cannot flood the inbox.
 */
export function isWithinMonitorLookback(
  publishedAt: string | null | undefined,
  cutoffMs: number
): boolean {
  if (!publishedAt) return false;
  const t = new Date(publishedAt).getTime();
  return Number.isFinite(t) && t >= cutoffMs;
}

/** Google News `when:` clause capped at 7 days. */
export function googleNewsWhenClause(
  lastRunAt: string | null | undefined,
  now = new Date()
): string {
  const cutoffMs = monitorCutoffMs(lastRunAt, now);
  const days = Math.max(
    1,
    Math.ceil((now.getTime() - cutoffMs) / (24 * 60 * 60 * 1000))
  );
  if (days <= 1) return "when:1d";
  return "when:7d";
}

export function googleNewsExternalId(link: string): string {
  return `gnews:${createHash("sha256").update(link).digest("hex")}`;
}

export function googleNewsRssUrl(
  keywords: string,
  languages = "",
  lastRunAt?: string | null
): string {
  const q = newsApiKeywordQuery(keywords);
  const when = googleNewsWhenClause(lastRunAt);
  const lang = newsApiLanguageParam(languages) || "en";
  const url = new URL("https://news.google.com/rss/search");
  url.searchParams.set("q", `${q} ${when}`.trim());
  url.searchParams.set("hl", lang);
  url.searchParams.set("gl", "GB");
  url.searchParams.set("ceid", `GB:${lang}`);
  return url.toString();
}

function extractXmlTag(block: string, tag: string): string {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i").exec(
    block
  );
  return match ? htmlToPlainText(match[1] ?? "") : "";
}

/** Parse Google News RSS XML into normalised MonitorFetchResult items. */
export function parseGoogleNewsRss(
  xml: string,
  input: { keywords: string; exclusions: string; language?: string }
): MonitorFetchResult[] {
  const exclusions = splitTerms(input.exclusions).map((e) => e.toLowerCase());
  const language = newsApiLanguageParam(input.language ?? "") || "en";
  const out: MonitorFetchResult[] = [];
  const seen = new Set<string>();

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1] ?? "";
    const rawTitle = extractXmlTag(block, "title");
    const link = extractXmlTag(block, "link");
    if (!rawTitle || !link) continue;

    const outlet = extractXmlTag(block, "source");
    const title =
      outlet && rawTitle.endsWith(` - ${outlet}`)
        ? rawTitle.slice(0, -(` - ${outlet}`.length)).trim()
        : rawTitle;

    const externalId = googleNewsExternalId(link);
    if (seen.has(externalId)) continue;

    // The description repeats the headline and outlet, so keep only a real excerpt.
    let description = extractXmlTag(block, "description");
    if (description.startsWith(title)) {
      description = description.slice(title.length).trim();
    }
    if (outlet && description.endsWith(outlet)) {
      description = description.slice(0, -outlet.length).trim();
    }

    const hay = `${title} ${description}`;
    if (exclusions.some((ex) => hay.toLowerCase().includes(ex))) continue;
    const visibleBrand = containsStrictBrandPhrase(hay, input.keywords);
    const urlBrand = urlSuggestsBrand(link, input.keywords);
    if (!visibleBrand && !urlBrand) {
      const hasPeters = /\bpeters\b/i.test(hay);
      const hasMay = /\bmay\b/i.test(hay);
      // Drop person+verb false positives ("Lily Peters may…"). Keep titles
      // with neither word so fetchGoogleNewsRss can confirm a body mention.
      if (hasPeters && hasMay) continue;
    }

    const pubDateRaw = extractXmlTag(block, "pubDate");
    let publishedAt: string | null = null;
    if (pubDateRaw) {
      const parsed = new Date(pubDateRaw);
      if (!Number.isNaN(parsed.getTime())) {
        publishedAt = parsed.toISOString();
      }
    }

    seen.add(externalId);
    out.push({
      title,
      url: link,
      outlet,
      published_at: publishedAt,
      snippet: description,
      language,
      external_id: externalId,
    });
  }

  return out;
}

const MAX_BODY_CHECKS = 20;

async function enrichGoogleNewsBodyMatches(
  items: MonitorFetchResult[],
  keywords: string
): Promise<MonitorFetchResult[]> {
  const kept: MonitorFetchResult[] = [];
  let bodyChecks = 0;

  for (const item of items) {
    const hay = `${item.title} ${item.snippet}`;
    if (
      containsStrictBrandPhrase(hay, keywords) ||
      urlSuggestsBrand(item.url, keywords)
    ) {
      if (
        !containsStrictBrandPhrase(hay, keywords) &&
        urlSuggestsBrand(item.url, keywords) &&
        !item.snippet
      ) {
        kept.push({
          ...item,
          snippet:
            (await fetchPageBrandExcerpt(item.url, keywords)) ||
            `Matched brand in article URL.`,
        });
      } else {
        kept.push(item);
      }
      continue;
    }

    if (bodyChecks >= MAX_BODY_CHECKS) continue;
    bodyChecks += 1;
    const excerpt = await fetchPageBrandExcerpt(item.url, keywords);
    if (excerpt) {
      kept.push({ ...item, snippet: excerpt });
    }
  }

  return kept;
}

async function fetchGoogleNewsRss(input: {
  keywords: string;
  exclusions: string;
  languages?: string;
  last_run_at?: string | null;
  cutoffMs: number;
}): Promise<MonitorFetchResult[]> {
  const url = googleNewsRssUrl(
    input.keywords,
    input.languages,
    input.last_run_at
  );
  const res = await fetch(url, {
    headers: {
      "User-Agent": "PetersAndMayMarketingHub/1.0 (+https://www.petersandmay.com)",
      Accept: "application/rss+xml, application/xml, text/xml",
    },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Google News RSS returned ${res.status}`);
  }
  const xml = await res.text();
  const parsed = parseGoogleNewsRss(xml, {
    keywords: input.keywords,
    exclusions: input.exclusions,
    language: input.languages,
  }).filter((item) => isWithinMonitorLookback(item.published_at, input.cutoffMs));
  return enrichGoogleNewsBodyMatches(parsed, input.keywords);
}

type NewsApiArticle = {
  title?: string;
  url?: string;
  description?: string;
  content?: string;
  publishedAt?: string;
  source?: { name?: string };
};

type NewsApiPageResult =
  | { ok: true; articles: NewsApiArticle[] }
  | { ok: false; softStop: boolean; message: string };

type NewsApiResponseBody = {
  status?: string;
  code?: string;
  message?: string;
  articles?: NewsApiArticle[];
};

/** Map NewsAPI error codes to short staff-facing messages. */
export function newsApiErrorMessage(
  status: number,
  body: { code?: string; message?: string } | null
): { softStop: boolean; message: string } {
  const code = String(body?.code ?? "").toLowerCase();
  if (
    code === "maximumresultsreached" ||
    code === "pagerequired" ||
    /maximum results|page.*not allowed|developer accounts/i.test(
      String(body?.message ?? "")
    )
  ) {
    return { softStop: true, message: "NewsAPI page limit reached" };
  }
  if (code === "ratelimited" || status === 429) {
    return {
      softStop: false,
      message: "NewsAPI rate limit hit — try again in a minute.",
    };
  }
  if (code === "apikeyinvalid" || code === "apikeymissing" || status === 401) {
    return {
      softStop: false,
      message: "NEWS_API_KEY is invalid — check the key on newsapi.org.",
    };
  }
  if (code === "apikeydisabled") {
    return {
      softStop: false,
      message: "NEWS_API_KEY is disabled on newsapi.org.",
    };
  }
  if (
    code === "apikeyexhausted" ||
    /upgrade|paid plans only|production/i.test(String(body?.message ?? ""))
  ) {
    return {
      softStop: false,
      message:
        "NewsAPI plan cannot run this request from the Hub server. A paid NewsAPI plan is required for production monitoring.",
    };
  }
  if (status === 426 || status === 403) {
    return {
      softStop: false,
      message:
        "NewsAPI blocked this request — developer keys cannot be used from production servers. Upgrade the NewsAPI plan or use a server-capable key.",
    };
  }
  return {
    softStop: false,
    message: "News monitoring is unavailable right now.",
  };
}

async function fetchNewsApiPage(input: {
  apiKey: string;
  q: string;
  language: string;
  from: string;
  page: number;
}): Promise<NewsApiPageResult> {
  const url = new URL("https://newsapi.org/v2/everything");
  url.searchParams.set("q", input.q);
  url.searchParams.set("sortBy", "publishedAt");
  url.searchParams.set("pageSize", String(PAGE_SIZE));
  url.searchParams.set("page", String(input.page));
  url.searchParams.set("from", input.from);
  if (input.language) {
    url.searchParams.set("language", input.language);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      headers: { "X-Api-Key": input.apiKey },
      signal: AbortSignal.timeout(12_000),
      cache: "no-store",
    });
  } catch (error) {
    console.error("[pr/monitor] NewsAPI request failed", error);
    throw new Error("News monitoring is unavailable right now.");
  }

  const text = await res.text().catch(() => "");
  let parsed: NewsApiResponseBody | null = null;
  try {
    parsed = text ? (JSON.parse(text) as NewsApiResponseBody) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok || parsed?.status === "error") {
    console.error(
      "[pr/monitor] NewsAPI error",
      res.status,
      text.slice(0, 200)
    );
    const mapped = newsApiErrorMessage(res.status, parsed);
    if (mapped.softStop) {
      return { ok: false, softStop: true, message: mapped.message };
    }
    throw new Error(mapped.message);
  }

  return { ok: true, articles: parsed?.articles ?? [] };
}

export async function fetchMentionsForQuery(input: {
  keywords: string;
  exclusions: string;
  languages?: string;
  last_run_at?: string | null;
}): Promise<MonitorFetchResult[]> {
  const apiKey = process.env.NEWS_API_KEY?.trim();
  const keywords = splitTerms(input.keywords);
  if (!keywords.length) return [];

  const exclusions = splitTerms(input.exclusions).map((e) => e.toLowerCase());
  const cutoffMs = monitorCutoffMs(input.last_run_at);
  const out: MonitorFetchResult[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  let rssError: Error | null = null;

  // 1. Primary source: Google News RSS (free, works in production, indexes trade press)
  try {
    const rssItems = await fetchGoogleNewsRss({
      keywords: input.keywords,
      exclusions: input.exclusions,
      languages: input.languages,
      last_run_at: input.last_run_at,
      cutoffMs,
    });
    for (const item of rssItems) {
      const urlKey = item.url.toLowerCase();
      const titleKey = item.title.toLowerCase();
      if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
      seenUrls.add(urlKey);
      seenTitles.add(titleKey);
      out.push(item);
    }
  } catch (error) {
    rssError = error instanceof Error ? error : new Error("Google News RSS failed");
    console.error("[pr/monitor] Google News RSS failed", error);
  }

  // 2. Optional secondary source: NewsAPI (when NEWS_API_KEY is configured)
  if (apiKey) {
    const q = newsApiKeywordQuery(input.keywords);
    const language = newsApiLanguageParam(input.languages ?? "");
    const from = newsApiFromDate(input.last_run_at);
    try {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const pageResult = await fetchNewsApiPage({
          apiKey,
          q,
          language,
          from,
          page,
        });
        if (!pageResult.ok) {
          if (pageResult.softStop) break;
          throw new Error(pageResult.message);
        }
        const articles = pageResult.articles;
        if (!articles.length) break;

        for (const article of articles) {
          const title = (article.title || "").trim();
          const link = (article.url || "").trim();
          if (!title || !link) continue;
          const urlKey = link.toLowerCase();
          const titleKey = title.toLowerCase();
          if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
          const description = (article.description || "").trim();
          const hay = `${title} ${description} ${article.content || ""}`;
          if (exclusions.some((ex) => hay.toLowerCase().includes(ex))) continue;
          if (!containsStrictBrandPhrase(hay, input.keywords)) {
            continue;
          }
          const publishedAt = article.publishedAt || null;
          if (!isWithinMonitorLookback(publishedAt, cutoffMs)) continue;
          const snippet =
            description && containsStrictBrandPhrase(description, input.keywords)
              ? description
              : extractBrandExcerpt(article.content || "", input.keywords) ||
                description;
          seenUrls.add(urlKey);
          seenTitles.add(titleKey);
          out.push({
            title,
            url: link,
            outlet: article.source?.name?.trim() || "",
            published_at: publishedAt,
            snippet,
            language,
            external_id: newsApiExternalId(link),
          });
        }

        if (articles.length < PAGE_SIZE) break;
      }
    } catch (error) {
      console.warn("[pr/monitor] NewsAPI supplementary fetch failed", error);
      // Only fail the whole run if Google News RSS also failed.
      if (rssError) {
        throw error;
      }
    }
  } else if (rssError) {
    throw rssError;
  }

  // Supplementary free channels: Reddit, Bluesky, and GDELT global press/web.
  // Run in parallel as best-effort so a timeout on one never fails the run.
  const suppLanguage = newsApiLanguageParam(input.languages ?? "") || "en";
  const supplementary = await Promise.allSettled([
    fetchRedditMentions(input.keywords, exclusions, suppLanguage, cutoffMs),
    fetchBlueskyMentions(input.keywords, exclusions, suppLanguage, cutoffMs),
    fetchGdeltMentions(
      input.keywords,
      exclusions,
      suppLanguage,
      cutoffMs,
      input.last_run_at
    ),
  ]);

  for (const res of supplementary) {
    if (res.status !== "fulfilled") continue;
    for (const item of res.value) {
      const urlKey = item.url.toLowerCase();
      const titleKey = item.title.toLowerCase();
      if (seenUrls.has(urlKey) || seenTitles.has(titleKey)) continue;
      if (!isWithinMonitorLookback(item.published_at, cutoffMs)) continue;
      seenUrls.add(urlKey);
      seenTitles.add(titleKey);
      out.push(item);
    }
  }

  return out.filter((item) =>
    isWithinMonitorLookback(item.published_at, cutoffMs)
  );
}

async function fetchRedditMentions(
  keywords: string,
  exclusions: string[],
  language: string,
  cutoffMs: number
): Promise<MonitorFetchResult[]> {
  const q = newsApiKeywordQuery(keywords);
  if (!q) return [];
  const url = new URL("https://www.reddit.com/search.json");
  url.searchParams.set("q", q);
  url.searchParams.set("sort", "new");
  url.searchParams.set("limit", "40");
  url.searchParams.set("raw_json", "1");

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent": "PetersAndMayMarketingHub/1.0 (PR monitoring)",
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    data?: {
      children?: {
        data?: {
          id?: string;
          title?: string;
          selftext?: string;
          permalink?: string;
          subreddit_name_prefixed?: string;
          created_utc?: number;
        };
      }[];
    };
  };

  const results: MonitorFetchResult[] = [];
  for (const child of data.data?.children ?? []) {
    const post = child.data;
    if (!post?.title || !post.permalink) continue;
    const title = htmlToPlainText(post.title);
    const snippet = htmlToPlainText(post.selftext ?? "").slice(0, 320);
    const hay = `${title} ${snippet}`;
    if (exclusions.some((ex) => hay.toLowerCase().includes(ex))) continue;
    if (!containsStrictBrandPhrase(hay, keywords)) continue;

    const link = `https://www.reddit.com${post.permalink}`;
    const publishedAt =
      typeof post.created_utc === "number"
        ? new Date(post.created_utc * 1000).toISOString()
        : null;
    if (!isWithinMonitorLookback(publishedAt, cutoffMs)) continue;

    results.push({
      title,
      url: link,
      outlet: post.subreddit_name_prefixed || "Reddit",
      published_at: publishedAt,
      snippet,
      language,
      source: "reddit",
      external_id: `reddit:${post.id || createHash("sha256").update(link).digest("hex")}`,
    });
  }
  return results;
}

async function fetchBlueskyMentions(
  keywords: string,
  exclusions: string[],
  language: string,
  cutoffMs: number
): Promise<MonitorFetchResult[]> {
  const phrases = splitTerms(keywords);
  if (phrases.length === 0) return [];
  const primary = phrases[0];
  const url = new URL(
    "https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts"
  );
  url.searchParams.set("q", `"${primary}"`);
  url.searchParams.set("sort", "latest");
  url.searchParams.set("limit", "40");

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    posts?: {
      uri?: string;
      author?: { handle?: string; displayName?: string };
      record?: { text?: string; createdAt?: string };
    }[];
  };

  const results: MonitorFetchResult[] = [];
  for (const post of data.posts ?? []) {
    const text = htmlToPlainText(post.record?.text ?? "");
    if (!text) continue;
    if (exclusions.some((ex) => text.toLowerCase().includes(ex))) continue;
    if (!containsStrictBrandPhrase(text, keywords)) continue;

    const handle = post.author?.handle || "";
    const rkey = post.uri?.split("/").pop() || "";
    const link =
      handle && rkey
        ? `https://bsky.app/profile/${handle}/post/${rkey}`
        : "";
    if (!link) continue;

    const title = text.length > 110 ? `${text.slice(0, 107).trimEnd()}…` : text;
    const publishedAt = post.record?.createdAt
      ? new Date(post.record.createdAt).toISOString()
      : null;
    if (!isWithinMonitorLookback(publishedAt, cutoffMs)) continue;

    results.push({
      title,
      url: link,
      outlet: handle ? `@${handle}` : "Bluesky",
      published_at: publishedAt,
      snippet: text.length > 110 ? text.slice(0, 320) : "",
      language,
      source: "bluesky",
      external_id: `bsky:${createHash("sha256").update(post.uri || link).digest("hex")}`,
    });
  }
  return results;
}

async function fetchGdeltMentions(
  keywords: string,
  exclusions: string[],
  language: string,
  cutoffMs: number,
  lastRunAt?: string | null
): Promise<MonitorFetchResult[]> {
  const q = newsApiKeywordQuery(keywords);
  if (!q) return [];
  const url = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  url.searchParams.set("query", `(${q})`);
  url.searchParams.set("mode", "artlist");
  url.searchParams.set("format", "json");
  url.searchParams.set("maxrecords", "40");
  url.searchParams.set("sort", "datedesc");
  // GDELT STARTDATETIME is YYYYMMDDHHMMSS — restrict to the shared lookback window.
  const start = newsApiFromDate(lastRunAt)
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/[-:TZ]/g, "")
    .slice(0, 14);
  if (/^\d{14}$/.test(start)) {
    url.searchParams.set("STARTDATETIME", start);
  }

  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    articles?: {
      url?: string;
      title?: string;
      domain?: string;
      seendate?: string;
      language?: string;
    }[];
  };

  const results: MonitorFetchResult[] = [];
  for (const article of (data.articles ?? []).slice(0, 25)) {
    const title = htmlToPlainText(article.title ?? "");
    const link = (article.url ?? "").trim();
    if (!title || !link) continue;
    if (exclusions.some((ex) => title.toLowerCase().includes(ex))) continue;

    let snippet = "";
    if (!containsStrictBrandPhrase(title, keywords)) {
      // GDELT matched the exact quoted phrase in the article body; try to pull
      // the surrounding sentence so the mention is visible in the inbox.
      snippet =
        (await fetchPageBrandExcerpt(link, keywords)) ||
        `Matched "${splitTerms(keywords)[0] || "Peters & May"}" in article text.`;
    }

    let publishedAt: string | null = null;
    if (article.seendate && /^\d{8}T\d{6}Z$/.test(article.seendate)) {
      const s = article.seendate;
      const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}Z`;
      const parsed = new Date(iso);
      if (!Number.isNaN(parsed.getTime())) publishedAt = parsed.toISOString();
    }
    if (!isWithinMonitorLookback(publishedAt, cutoffMs)) continue;

    results.push({
      title,
      url: link,
      outlet: article.domain || "Web",
      published_at: publishedAt,
      snippet,
      language: article.language?.slice(0, 2).toLowerCase() || language,
      source: "gdelt",
      external_id: `gdelt:${createHash("sha256").update(link).digest("hex")}`,
    });
  }
  return results;
}

function extractBrandExcerpt(raw: string, keywords: string): string {
  const plain = htmlToPlainText(raw);
  if (!plain) return "";
  const phrases = splitTerms(keywords);
  for (const phrase of phrases) {
    const words = phrase
      .replace(/\s+/g, " ")
      .trim()
      .split(/\s*&\s*|\s+and\s+/i)
      .map((p) => p.trim())
      .filter(Boolean);
    if (words.length < 2) continue;
    const body = words
      .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s*(?:&|and)\\s*");
    const match = new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`, "i").exec(
      plain
    );
    if (match && match.index !== undefined) {
      const start = Math.max(0, match.index - 90);
      const end = Math.min(plain.length, match.index + match[0].length + 140);
      const prefix = start > 0 ? "…" : "";
      const suffix = end < plain.length ? "…" : "";
      return `${prefix}${plain.slice(start, end).trim()}${suffix}`;
    }
  }
  return "";
}

async function fetchPageBrandExcerpt(
  url: string,
  keywords: string
): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "PetersAndMayMarketingHub/1.0 (PR monitoring)",
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return "";
    const html = (await res.text()).slice(0, 120_000);
    const cleaned = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ");
    return extractBrandExcerpt(cleaned, keywords);
  } catch {
    return "";
  }
}
