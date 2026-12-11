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
  "gdelt",
  "reddit",
  "bluesky",
  "linkedin",
  "instagram",
  "facebook",
  "x",
  "youtube",
  "forum",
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

/**
 * Parse ISO, RFC 2822 (RSS), or YYYY-MM-DD date strings into a canonical ISO
 * timestamp, returning null when missing or unparseable.
 */
export function normalizePublishedAt(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? `${raw}T00:00:00.000Z`
    : raw;
  const parsed = new Date(candidate);
  const time = parsed.getTime();
  if (!Number.isFinite(time)) return null;
  return parsed.toISOString();
}

/**
 * Safe numeric timestamp for sorting mentions (published_at with created_at
 * fallback, or 0 if both are invalid). Never returns NaN.
 */
export function mentionTimestamp(
  m: Pick<PrMonitorMention, "published_at" | "created_at">
): number {
  const pub = normalizePublishedAt(m.published_at);
  if (pub) return new Date(pub).getTime();
  const created = normalizePublishedAt(m.created_at);
  if (created) return new Date(created).getTime();
  return 0;
}

/** Normalized YYYY-MM-DD key for date-range filtering. */
export function mentionDateKey(
  m: Pick<PrMonitorMention, "published_at" | "created_at">
): string {
  const iso =
    normalizePublishedAt(m.published_at) ?? normalizePublishedAt(m.created_at);
  return iso ? iso.slice(0, 10) : "";
}

/** Deterministic date comparator for mentions. */
export function compareMentionsByDate(
  a: Pick<PrMonitorMention, "id" | "published_at" | "created_at">,
  b: Pick<PrMonitorMention, "id" | "published_at" | "created_at">,
  order: "newest" | "oldest" = "newest"
): number {
  const diff = mentionTimestamp(a) - mentionTimestamp(b);
  if (diff !== 0) return order === "newest" ? -diff : diff;
  const createdA = normalizePublishedAt(a.created_at) ?? "";
  const createdB = normalizePublishedAt(b.created_at) ?? "";
  if (createdA !== createdB) {
    return order === "newest"
      ? createdB.localeCompare(createdA)
      : createdA.localeCompare(createdB);
  }
  return a.id.localeCompare(b.id);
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
    published_at: normalizePublishedAt(input.published_at),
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
    created_at:
      normalizePublishedAt(input.created_at) ?? new Date().toISOString(),
    updated_at:
      normalizePublishedAt(input.updated_at) ?? new Date().toISOString(),
  };
}
