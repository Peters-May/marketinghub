import { generateObject } from "ai";
import { z } from "zod";
import { AI_NOT_CONFIGURED_MESSAGE, getHubOpenAIModel } from "@/lib/ai/openai";
import { BRAND_AI_SUMMARY } from "@/lib/brand/ai-summary";
import {
  normalizePrCoverageChannel,
  parseDomainAuthority,
  parseOptionalMetric,
} from "@/lib/pr/coverage-channel";
import { fetchCoveragePagePreview } from "@/lib/pr/fetch-coverage-page";
import { isPublicWebUrl } from "@/lib/security/safe-remote-url";
import type {
  PrCoverage,
  PrCoverageChannel,
  PrCoverageReportItem,
} from "@/lib/types";

const SYSTEM = `${BRAND_AI_SUMMARY}

You extract media coverage metadata for Peters & May PR coverage books.
Return British English outlet names when possible.
Never invent Peters & May company figures, clients, or quotes.
For publication stats (audience, estimated views, domain authority):
- Prefer null when you are not reasonably confident.
- Audience = typical publication reach (monthly unique visitors for digital, or print circulation) when publicly known for that outlet.
- Estimated views = article or post views only when the page or your knowledge supports a credible figure; otherwise null.
- Domain authority = Moz-style 0–100 only for well-known domains you can approximate; otherwise null.
Do not invent precise fake statistics for obscure sites.`;

const enrichSchema = z.object({
  title: z.string().nullable(),
  outlet: z.string().nullable(),
  published_at: z
    .string()
    .nullable()
    .describe("ISO date YYYY-MM-DD or full ISO datetime when known"),
  channel: z
    .enum(["online", "social", "linkedin", "offline"])
    .nullable(),
  audience: z.number().nullable(),
  estimated_views: z.number().nullable(),
  domain_authority: z.number().nullable(),
  notes: z
    .string()
    .describe(
      "Short note if metrics are AI estimates (e.g. 'AI estimate — verify audience'). Empty if nothing useful."
    ),
});

export type CoverageAiEnrichment = {
  title: string;
  outlet: string;
  published_at: string | null;
  channel: PrCoverageChannel;
  screenshot_url: string;
  audience: number | null;
  estimated_views: number | null;
  domain_authority: number | null;
  notes: string;
  source: "ai" | "page" | "skipped";
  error?: string;
};

function firstNonEmpty(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    const trimmed = String(value ?? "").trim();
    if (trimmed) return trimmed;
  }
  return "";
}

function normalizePublishedAt(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/** Merge AI/page suggestions into empty fields only. */
export function mergeCoverageEnrichment<
  T extends {
    title?: string;
    outlet?: string;
    published_at?: string | null;
    channel?: PrCoverageChannel | string;
    screenshot_url?: string;
    audience?: number | null;
    estimated_views?: number | null;
    domain_authority?: number | null;
    notes?: string;
  },
>(
  current: T,
  suggestion: CoverageAiEnrichment
): Partial<T> {
  const patch: Partial<T> = {};
  if (!String(current.title ?? "").trim() && suggestion.title) {
    patch.title = suggestion.title as T[keyof T] & string;
  }
  if (!String(current.outlet ?? "").trim() && suggestion.outlet) {
    patch.outlet = suggestion.outlet as T[keyof T] & string;
  }
  if (!current.published_at && suggestion.published_at) {
    patch.published_at = suggestion.published_at as T[keyof T] & string;
  }
  if (!normalizePrCoverageChannel(current.channel) && suggestion.channel) {
    patch.channel = suggestion.channel as T[keyof T] & PrCoverageChannel;
  }
  if (!String(current.screenshot_url ?? "").trim() && suggestion.screenshot_url) {
    patch.screenshot_url = suggestion.screenshot_url as T[keyof T] & string;
  }
  if (current.audience == null && suggestion.audience != null) {
    patch.audience = suggestion.audience as T[keyof T] & number;
  }
  if (current.estimated_views == null && suggestion.estimated_views != null) {
    patch.estimated_views = suggestion.estimated_views as T[keyof T] & number;
  }
  if (current.domain_authority == null && suggestion.domain_authority != null) {
    patch.domain_authority = suggestion.domain_authority as T[keyof T] & number;
  }
  const note = suggestion.notes.trim();
  if (note) {
    const existing = String(current.notes ?? "").trim();
    if (!existing.includes(note)) {
      patch.notes = (existing ? `${existing}\n${note}` : note) as T[keyof T] &
        string;
    }
  }
  return patch;
}

export function needsCoverageMetricEnrichment(item: {
  url?: string;
  outlet?: string;
  audience?: number | null;
  estimated_views?: number | null;
  domain_authority?: number | null;
}): boolean {
  if (!String(item.url ?? "").trim()) return false;
  return (
    !String(item.outlet ?? "").trim() ||
    item.audience == null ||
    item.estimated_views == null ||
    item.domain_authority == null
  );
}

export async function extractCoverageMetricsFromUrl(input: {
  url: string;
  title?: string;
  outlet?: string;
}): Promise<CoverageAiEnrichment> {
  const url = String(input.url ?? "").trim();
  if (!isPublicWebUrl(url)) {
    return {
      title: "",
      outlet: "",
      published_at: null,
      channel: "",
      screenshot_url: "",
      audience: null,
      estimated_views: null,
      domain_authority: null,
      notes: "",
      source: "skipped",
      error: "A public http(s) URL is required",
    };
  }

  let page;
  try {
    page = await fetchCoveragePagePreview(url);
  } catch (e) {
    return {
      title: "",
      outlet: "",
      published_at: null,
      channel: "",
      screenshot_url: "",
      audience: null,
      estimated_views: null,
      domain_authority: null,
      notes: "",
      source: "skipped",
      error: e instanceof Error ? e.message : "Could not fetch URL",
    };
  }

  try {
    const { object } = await generateObject({
      model: await getHubOpenAIModel(),
      system: SYSTEM,
      prompt: `Extract coverage metadata for this clip.

Known title: ${input.title || "(none)"}
Known outlet: ${input.outlet || "(none)"}
URL: ${url}
Final URL: ${page.final_url}
Open Graph title: ${page.title || "(none)"}
Open Graph outlet: ${page.outlet || "(none)"}
Published hint: ${page.published_hint || "(none)"}

Page text excerpt:
${page.text || "(empty)"}`,
      schema: enrichSchema,
    });

    return {
      title: firstNonEmpty(object.title, page.title),
      outlet: firstNonEmpty(object.outlet, page.outlet),
      published_at: normalizePublishedAt(
        object.published_at || page.published_hint
      ),
      channel: normalizePrCoverageChannel(object.channel),
      screenshot_url: page.image,
      audience: parseOptionalMetric(object.audience),
      estimated_views: parseOptionalMetric(object.estimated_views),
      domain_authority: parseDomainAuthority(object.domain_authority),
      notes: String(object.notes ?? "").trim(),
      source: "ai",
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "AI enrich failed";
    if (/not configured/i.test(message)) {
      throw new Error(AI_NOT_CONFIGURED_MESSAGE);
    }
    // Page fetch succeeded — still return OG fields without metrics.
    return {
      title: page.title,
      outlet: page.outlet,
      published_at: normalizePublishedAt(page.published_hint),
      channel: "",
      screenshot_url: page.image,
      audience: null,
      estimated_views: null,
      domain_authority: null,
      notes: "",
      source: "page",
      error: message,
    };
  }
}

export async function draftCoverageReportSummary(input: {
  title: string;
  items: Array<Pick<PrCoverageReportItem, "title" | "outlet" | "channel">>;
}): Promise<string> {
  if (input.items.length === 0) return "";
  const lines = input.items
    .slice(0, 40)
    .map(
      (item, i) =>
        `${i + 1}. ${item.outlet || "Unknown outlet"} — ${item.title}`
    )
    .join("\n");
  const { object } = await generateObject({
    model: await getHubOpenAIModel(),
    system: SYSTEM,
    prompt: `Write a short executive summary (2–3 sentences) for a media coverage book.

Book title: ${input.title || "Coverage book"}
Clips:
${lines}

Do not invent results, sentiment, or audience figures. Describe the spread of coverage only from the titles and outlets listed.`,
    schema: z.object({ summary: z.string() }),
  });
  return String(object.summary ?? "").trim();
}

export type EnrichCoverageReportResult = {
  patches: Array<{
    coverage_id: string;
    patch: Partial<PrCoverageReportItem>;
    sourcePatch: Partial<PrCoverage>;
  }>;
  summary: string | null;
  enriched: number;
  skipped: number;
  errors: string[];
};

export async function buildCoverageReportEnrichmentPlan(input: {
  title: string;
  summary: string;
  items: PrCoverageReportItem[];
  onlyMissing?: boolean;
}): Promise<EnrichCoverageReportResult> {
  const onlyMissing = input.onlyMissing !== false;
  const errors: string[] = [];
  const patches: EnrichCoverageReportResult["patches"] = [];
  let enriched = 0;
  let skipped = 0;

  for (const item of input.items) {
    if (onlyMissing && !needsCoverageMetricEnrichment(item)) {
      skipped += 1;
      continue;
    }
    if (!String(item.url ?? "").trim()) {
      skipped += 1;
      continue;
    }

    const suggestion = await extractCoverageMetricsFromUrl({
      url: item.url,
      title: item.title,
      outlet: item.outlet,
    });
    if (suggestion.error && suggestion.source === "skipped") {
      errors.push(`${item.title || item.url}: ${suggestion.error}`);
      skipped += 1;
      continue;
    }
    if (suggestion.error) {
      errors.push(`${item.title || item.url}: ${suggestion.error}`);
    }

    const patch = mergeCoverageEnrichment(item, suggestion);
    if (Object.keys(patch).length === 0) {
      skipped += 1;
      continue;
    }
    enriched += 1;
    patches.push({
      coverage_id: item.coverage_id,
      patch,
      sourcePatch: {
        title: patch.title,
        outlet: patch.outlet,
        published_at: patch.published_at,
        channel: patch.channel,
        screenshot_url: patch.screenshot_url,
        audience: patch.audience,
        estimated_views: patch.estimated_views,
        domain_authority: patch.domain_authority,
        notes: patch.notes,
      },
    });
  }

  let summary: string | null = null;
  if (!String(input.summary ?? "").trim() && input.items.length > 0) {
    try {
      summary = await draftCoverageReportSummary({
        title: input.title,
        items: input.items,
      });
    } catch (e) {
      errors.push(
        e instanceof Error ? e.message : "Could not draft report summary"
      );
    }
  }

  return { patches, summary, enriched, skipped, errors };
}
