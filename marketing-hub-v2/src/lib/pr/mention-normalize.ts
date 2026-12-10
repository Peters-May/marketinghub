import type {
  PrCoverageSentiment,
  PrMonitorMention,
  PrMonitorMentionSource,
  PrMonitorMentionStatus,
} from "@/lib/types";

const SENTIMENTS = new Set<PrCoverageSentiment>([
  "positive",
  "neutral",
  "negative",
  "",
]);

const SOURCES = new Set<PrMonitorMentionSource>([
  "newsapi",
  "import",
  "manual",
]);

export function normalizeSentiment(value: unknown): PrCoverageSentiment {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  if (raw === "pos" || raw === "positive") return "positive";
  if (raw === "neg" || raw === "negative") return "negative";
  if (raw === "neu" || raw === "neutral") return "neutral";
  return SENTIMENTS.has(raw as PrCoverageSentiment)
    ? (raw as PrCoverageSentiment)
    : "";
}

export function normalizeMentionSource(value: unknown): PrMonitorMentionSource {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase();
  return SOURCES.has(raw as PrMonitorMentionSource)
    ? (raw as PrMonitorMentionSource)
    : "newsapi";
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number(dec))
    )
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const decoded = NAMED_ENTITIES[name.toLowerCase()];
      return decoded ?? match;
    });
}

/**
 * Turn feed HTML (for example Google News RSS descriptions such as
 * `<a href="...">Headline</a> <font color="#6f6f6f">Outlet</font>`) into
 * plain readable text. Entities are decoded before and after tag removal so
 * double-escaped markup is also cleaned.
 */
export function htmlToPlainText(raw: string): string {
  const cdataUnwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const decodedOnce = decodeHtmlEntities(cdataUnwrapped);
  const tagsRemoved = decodedOnce.replace(/<[^>]*>/g, " ");
  return decodeHtmlEntities(tagsRemoved).replace(/\s+/g, " ").trim();
}

/** Fill defaults so older store rows remain usable after schema extension. */
export function normalizeMonitorMention(
  input: Partial<PrMonitorMention> &
    Pick<PrMonitorMention, "id" | "query_id" | "title" | "external_id">
): PrMonitorMention {
  const status = (input.status as PrMonitorMentionStatus) || "new";
  return {
    id: input.id,
    query_id: input.query_id,
    title: htmlToPlainText(String(input.title ?? "")),
    url: String(input.url ?? "").trim(),
    outlet: htmlToPlainText(String(input.outlet ?? "")),
    published_at: input.published_at ?? null,
    snippet: htmlToPlainText(String(input.snippet ?? "")),
    status:
      status === "promoted" || status === "dismissed" || status === "new"
        ? status
        : "new",
    sentiment: normalizeSentiment(input.sentiment),
    language: String(input.language ?? "").trim(),
    country: String(input.country ?? "").trim(),
    favorite: Boolean(input.favorite),
    source: normalizeMentionSource(input.source),
    external_id: String(input.external_id ?? "").trim(),
    created_at: input.created_at || new Date().toISOString(),
    updated_at: input.updated_at || new Date().toISOString(),
  };
}
