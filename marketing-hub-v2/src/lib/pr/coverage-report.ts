import {
  coverageChannelLabel,
  COVERAGE_CHANNEL_ORDER,
  normalizePrCoverageChannel,
  parseDomainAuthority,
  parseOptionalMetric,
  resolveCoverageChannel,
} from "@/lib/pr/coverage-channel";
import { generateShareToken, isShareToken } from "@/lib/social/post-share";
import type {
  PrCoverage,
  PrCoverageChannel,
  PrCoverageReport,
  PrCoverageReportItem,
  PrCoverageReportStatus,
} from "@/lib/types";

export function coverageReportSharePath(token: string): string {
  const trimmed = token.trim();
  if (!isShareToken(trimmed)) return "";
  return `/share/coverage/${encodeURIComponent(trimmed)}`;
}

/** Drop share fields so a normal save cannot publish or rewrite the link. */
export function omitCoverageReportSharePatch(
  patch: object
): Record<string, unknown> {
  const next = { ...(patch as Record<string, unknown>) };
  delete next.share_token;
  delete next.share_enabled;
  return next;
}

export function normalizePrCoverageReportStatus(
  value: unknown
): PrCoverageReportStatus {
  return value === "published" ? "published" : "draft";
}

export function snapshotCoverageItem(
  coverage: PrCoverage,
  sortOrder: number
): PrCoverageReportItem {
  const channel = resolveCoverageChannel(coverage.channel, coverage.url);
  return {
    coverage_id: coverage.id,
    title: coverage.title,
    url: coverage.url,
    outlet: coverage.outlet,
    published_at: coverage.published_at,
    channel,
    screenshot_url: String(coverage.screenshot_url ?? "").trim(),
    audience: parseOptionalMetric(coverage.audience),
    estimated_views: parseOptionalMetric(coverage.estimated_views),
    domain_authority: parseDomainAuthority(coverage.domain_authority),
    notes: String(coverage.notes ?? ""),
    sort_order: sortOrder,
  };
}

export function normalizePrCoverageReportItem(
  item: Partial<PrCoverageReportItem> & { coverage_id?: string },
  index = 0
): PrCoverageReportItem {
  const url = String(item.url ?? "");
  const channel = resolveCoverageChannel(
    normalizePrCoverageChannel(item.channel),
    url
  );
  return {
    coverage_id: String(item.coverage_id ?? ""),
    title: String(item.title ?? "").trim() || "Untitled clip",
    url,
    outlet: String(item.outlet ?? "").trim(),
    published_at: item.published_at || null,
    channel,
    screenshot_url: String(item.screenshot_url ?? "").trim(),
    audience: parseOptionalMetric(item.audience),
    estimated_views: parseOptionalMetric(item.estimated_views),
    domain_authority: parseDomainAuthority(item.domain_authority),
    notes: String(item.notes ?? ""),
    sort_order:
      typeof item.sort_order === "number" && Number.isFinite(item.sort_order)
        ? item.sort_order
        : index,
    featured: item.featured === true,
  };
}

export function normalizePrCoverageReport(
  report: Partial<PrCoverageReport> & { id: string }
): PrCoverageReport {
  const items = Array.isArray(report.items)
    ? report.items.map((item, i) => normalizePrCoverageReportItem(item, i))
    : [];
  items.sort((a, b) => a.sort_order - b.sort_order);
  return {
    id: report.id,
    title: String(report.title ?? "").trim() || "Untitled coverage report",
    summary: String(report.summary ?? ""),
    status: normalizePrCoverageReportStatus(report.status),
    items,
    share_token: String(report.share_token ?? "").trim(),
    share_enabled: report.share_enabled === true,
    created_at: report.created_at ?? new Date().toISOString(),
    updated_at: report.updated_at ?? new Date().toISOString(),
  };
}

export function ensureCoverageReportShareToken(
  prevToken: string | undefined
): string {
  return isShareToken(prevToken ?? "")
    ? (prevToken as string)
    : generateShareToken();
}

export type CoverageReportSummaryMetrics = {
  pieces: number;
  estimatedViews: number | null;
  audience: number | null;
  avgDomainAuthority: number | null;
};

export function summarizeCoverageReportItems(
  items: PrCoverageReportItem[]
): CoverageReportSummaryMetrics {
  const pieces = items.length;
  let viewsSum = 0;
  let viewsCount = 0;
  let audienceSum = 0;
  let audienceCount = 0;
  let daSum = 0;
  let daCount = 0;
  for (const item of items) {
    if (item.estimated_views != null) {
      viewsSum += item.estimated_views;
      viewsCount += 1;
    }
    if (item.audience != null) {
      audienceSum += item.audience;
      audienceCount += 1;
    }
    if (item.domain_authority != null) {
      daSum += item.domain_authority;
      daCount += 1;
    }
  }
  return {
    pieces,
    estimatedViews: viewsCount ? viewsSum : null,
    audience: audienceCount ? audienceSum : null,
    avgDomainAuthority: daCount ? Math.round(daSum / daCount) : null,
  };
}

export function groupCoverageReportItemsByChannel(
  items: PrCoverageReportItem[]
): { channel: Exclude<PrCoverageChannel, "">; label: string; items: PrCoverageReportItem[] }[] {
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order);
  const buckets = new Map<
    Exclude<PrCoverageChannel, "">,
    PrCoverageReportItem[]
  >();
  for (const item of sorted) {
    const channel = resolveCoverageChannel(item.channel, item.url);
    const list = buckets.get(channel) ?? [];
    list.push(item);
    buckets.set(channel, list);
  }
  return COVERAGE_CHANNEL_ORDER.filter((channel) => buckets.has(channel)).map(
    (channel) => ({
      channel,
      label: coverageChannelLabel(channel),
      items: buckets.get(channel) ?? [],
    })
  );
}

function formatCompact(value: number, suffix: string): string {
  const rounded = Number(value.toFixed(1));
  const label = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1);
  return `${label}${suffix}`;
}

export function formatCoverageMetric(value: number | null): string {
  if (value === null) return "—";
  if (value >= 1_000_000) {
    return formatCompact(value / 1_000_000, "M");
  }
  if (value >= 1_000) {
    return formatCompact(value / 1_000, "K");
  }
  return String(Math.round(value));
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function parseIsoDateParts(
  iso: string | null | undefined
): { year: number; month: number; day: number; ms: number } | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return { year, month, day, ms: Date.UTC(year, month, day) };
    }
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    ms: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  };
}

export function formatCoverageDate(iso: string | null | undefined): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return "";
  return `${parts.day} ${SHORT_MONTHS[parts.month]} ${parts.year}`;
}

export function getCoverageReportDateRange(
  items: PrCoverageReportItem[]
): string | null {
  const parsed = items
    .map((item) => parseIsoDateParts(item.published_at))
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => a.ms - b.ms);
  if (parsed.length === 0) return null;
  const first = parsed[0]!;
  const last = parsed[parsed.length - 1]!;
  if (first.ms === last.ms) {
    return `${first.day} ${SHORT_MONTHS[first.month]} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${first.day} ${SHORT_MONTHS[first.month]} – ${last.day} ${SHORT_MONTHS[last.month]} ${last.year}`;
  }
  return `${first.day} ${SHORT_MONTHS[first.month]} ${first.year} – ${last.day} ${SHORT_MONTHS[last.month]} ${last.year}`;
}

export type CoverageHighlightsResult = {
  items: PrCoverageReportItem[];
  curated: boolean;
};

export function getCoverageHighlights(
  items: PrCoverageReportItem[],
  fallbackLimit = 3
): CoverageHighlightsResult {
  const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order);
  const pinned = sorted.filter((item) => item.featured === true);
  if (pinned.length > 0) {
    return { items: pinned, curated: true };
  }
  const ranked = [...sorted]
    .sort((a, b) => {
      const viewsDiff = (b.estimated_views ?? -1) - (a.estimated_views ?? -1);
      if (viewsDiff !== 0) return viewsDiff;
      const audDiff = (b.audience ?? -1) - (a.audience ?? -1);
      if (audDiff !== 0) return audDiff;
      const daDiff = (b.domain_authority ?? -1) - (a.domain_authority ?? -1);
      if (daDiff !== 0) return daDiff;
      return a.sort_order - b.sort_order;
    })
    .slice(0, fallbackLimit);
  return { items: ranked, curated: false };
}

export type CoverageChannelBreakdown = {
  channel: Exclude<PrCoverageChannel, "">;
  label: string;
  count: number;
  sharePct: number;
  estimatedViews: number;
  audience: number;
};

export function summarizeCoverageByChannel(
  items: PrCoverageReportItem[]
): CoverageChannelBreakdown[] {
  const total = items.length;
  if (total === 0) return [];
  const groups = groupCoverageReportItemsByChannel(items);
  return groups.map((group) => {
    let estimatedViews = 0;
    let audience = 0;
    for (const item of group.items) {
      if (item.estimated_views != null) estimatedViews += item.estimated_views;
      if (item.audience != null) audience += item.audience;
    }
    return {
      channel: group.channel,
      label: group.label,
      count: group.items.length,
      sharePct: Math.round((group.items.length / total) * 100),
      estimatedViews,
      audience,
    };
  });
}

export type CoverageMonthBucket = {
  key: string;
  label: string;
  count: number;
  estimatedViews: number;
};

export function summarizeCoverageByMonth(
  items: PrCoverageReportItem[]
): CoverageMonthBucket[] {
  const map = new Map<string, CoverageMonthBucket>();
  for (const item of items) {
    const parts = parseIsoDateParts(item.published_at);
    if (!parts) continue;
    const key = `${parts.year}-${String(parts.month + 1).padStart(2, "0")}`;
    const existing = map.get(key) ?? {
      key,
      label: `${SHORT_MONTHS[parts.month]} ${String(parts.year).slice(-2)}`,
      count: 0,
      estimatedViews: 0,
    };
    existing.count += 1;
    if (item.estimated_views != null) {
      existing.estimatedViews += item.estimated_views;
    }
    map.set(key, existing);
  }
  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export type CoverageTopOutlet = {
  outlet: string;
  count: number;
  estimatedViews: number;
  audience: number;
  maxDomainAuthority: number | null;
};

export function summarizeTopOutlets(
  items: PrCoverageReportItem[],
  limit = 5
): CoverageTopOutlet[] {
  const map = new Map<string, CoverageTopOutlet>();
  for (const item of items) {
    const outlet = item.outlet.trim() || "Unspecified outlet";
    const key = outlet.toLowerCase();
    const existing = map.get(key) ?? {
      outlet,
      count: 0,
      estimatedViews: 0,
      audience: 0,
      maxDomainAuthority: null,
    };
    existing.count += 1;
    if (item.estimated_views != null) {
      existing.estimatedViews += item.estimated_views;
    }
    if (item.audience != null) {
      existing.audience += item.audience;
    }
    if (item.domain_authority != null) {
      existing.maxDomainAuthority =
        existing.maxDomainAuthority == null
          ? item.domain_authority
          : Math.max(existing.maxDomainAuthority, item.domain_authority);
    }
    map.set(key, existing);
  }
  return Array.from(map.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.estimatedViews !== a.estimatedViews) {
        return b.estimatedViews - a.estimatedViews;
      }
      if (b.audience !== a.audience) return b.audience - a.audience;
      return a.outlet.localeCompare(b.outlet);
    })
    .slice(0, limit);
}
