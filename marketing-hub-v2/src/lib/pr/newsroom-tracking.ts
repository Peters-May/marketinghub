export const NEWSROOM_EVENT_TYPES = [
  "page_view",
  "release_view",
  "topic_filter",
  "press_office_click",
  "asset_download",
] as const;

export type NewsroomEventType = (typeof NEWSROOM_EVENT_TYPES)[number];

export type NewsroomEventRow = {
  id: string;
  event_type: NewsroomEventType;
  path: string;
  release_id: string | null;
  release_title: string | null;
  label: string | null;
  target_url: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  visitor_id: string | null;
  created_at: string;
};

export type NewsroomAnalyticsSummary = {
  days: number;
  totals: {
    page_views: number;
    release_views: number;
    total_views: number;
    unique_visitors: number;
    topic_filters: number;
    press_office_clicks: number;
    asset_downloads: number;
  };
  top_releases: {
    release_id: string;
    release_title: string;
    views: number;
  }[];
  top_topics: {
    label: string;
    count: number;
  }[];
  top_actions: {
    event_type: NewsroomEventType;
    label: string;
    count: number;
  }[];
  top_referrers: {
    source: string;
    count: number;
  }[];
  daily_views: {
    date: string;
    views: number;
  }[];
  recent_events: {
    id: string;
    event_type: NewsroomEventType;
    path: string;
    release_id: string | null;
    release_title: string | null;
    label: string | null;
    referrer: string | null;
    utm_source: string | null;
    created_at: string;
  }[];
};

export function normalizeReferrerHost(raw?: string | null): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return trimmed.slice(0, 120);
  }
}

export function aggregateNewsroomEvents(
  rows: NewsroomEventRow[],
  days: number
): NewsroomAnalyticsSummary {
  let pageViews = 0;
  let releaseViews = 0;
  let topicFilters = 0;
  let pressOfficeClicks = 0;
  let assetDownloads = 0;

  const visitors = new Set<string>();
  const releaseCounts = new Map<string, { title: string; views: number }>();
  const topicCounts = new Map<string, number>();
  const actionCounts = new Map<
    string,
    { event_type: NewsroomEventType; label: string; count: number }
  >();
  const referrerCounts = new Map<string, number>();
  const dailyMap = new Map<string, number>();

  for (const row of rows) {
    if (row.visitor_id) visitors.add(row.visitor_id);

    if (row.event_type === "page_view" || row.event_type === "release_view") {
      if (row.event_type === "page_view") pageViews += 1;
      if (row.event_type === "release_view") {
        releaseViews += 1;
        if (row.release_id) {
          const prev = releaseCounts.get(row.release_id);
          releaseCounts.set(row.release_id, {
            title: row.release_title || prev?.title || row.release_id,
            views: (prev?.views ?? 0) + 1,
          });
        }
      }
      const dayKey = row.created_at.slice(0, 10);
      dailyMap.set(dayKey, (dailyMap.get(dayKey) ?? 0) + 1);

      const source =
        (row.utm_source && row.utm_source.trim()) ||
        normalizeReferrerHost(row.referrer) ||
        "Direct";
      referrerCounts.set(source, (referrerCounts.get(source) ?? 0) + 1);
    } else if (row.event_type === "topic_filter") {
      topicFilters += 1;
      const label = (row.label ?? "").trim();
      if (label) {
        topicCounts.set(label, (topicCounts.get(label) ?? 0) + 1);
      }
    } else if (
      row.event_type === "press_office_click" ||
      row.event_type === "asset_download"
    ) {
      if (row.event_type === "press_office_click") pressOfficeClicks += 1;
      if (row.event_type === "asset_download") assetDownloads += 1;
      const label = (row.label ?? row.target_url ?? "Unknown").trim();
      const key = `${row.event_type}::${label}`;
      const prev = actionCounts.get(key);
      actionCounts.set(key, {
        event_type: row.event_type,
        label,
        count: (prev?.count ?? 0) + 1,
      });
    }
  }

  const top_releases = Array.from(releaseCounts.entries())
    .map(([release_id, info]) => ({
      release_id,
      release_title: info.title,
      views: info.views,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, 10);

  const top_topics = Array.from(topicCounts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const top_actions = Array.from(actionCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const top_referrers = Array.from(referrerCounts.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const daily_views = Array.from(dailyMap.entries())
    .map(([date, views]) => ({ date, views }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const recent_events = rows.slice(0, 20).map((r) => ({
    id: r.id,
    event_type: r.event_type,
    path: r.path,
    release_id: r.release_id,
    release_title: r.release_title,
    label: r.label,
    referrer: normalizeReferrerHost(r.referrer),
    utm_source: r.utm_source,
    created_at: r.created_at,
  }));

  return {
    days,
    totals: {
      page_views: pageViews,
      release_views: releaseViews,
      total_views: pageViews + releaseViews,
      unique_visitors: visitors.size,
      topic_filters: topicFilters,
      press_office_clicks: pressOfficeClicks,
      asset_downloads: assetDownloads,
    },
    top_releases,
    top_topics,
    top_actions,
    top_referrers,
    daily_views,
    recent_events,
  };
}
