import { describe, expect, it } from "vitest";
import {
  aggregateNewsroomEvents,
  normalizeReferrerHost,
  type NewsroomEventRow,
} from "../newsroom-tracking";

describe("newsroom tracking aggregation", () => {
  it("normalizes referrer hostnames", () => {
    expect(normalizeReferrerHost("https://www.linkedin.com/feed/")).toBe(
      "linkedin.com"
    );
    expect(normalizeReferrerHost("https://petersandmay.com/news")).toBe(
      "petersandmay.com"
    );
    expect(normalizeReferrerHost("")).toBeNull();
  });

  it("aggregates views, unique visitors, releases, topics, actions and referrers", () => {
    const rows: NewsroomEventRow[] = [
      {
        id: "1",
        event_type: "page_view",
        path: "/newsroom",
        release_id: null,
        release_title: null,
        label: null,
        target_url: null,
        referrer: "https://www.linkedin.com/posts/123",
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        visitor_id: "v1",
        created_at: "2026-12-10T10:00:00.000Z",
      },
      {
        id: "2",
        event_type: "release_view",
        path: "/newsroom/rel-1",
        release_id: "rel-1",
        release_title: "Superyacht Transport Update",
        label: null,
        target_url: null,
        referrer: null,
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "dec",
        visitor_id: "v1",
        created_at: "2026-12-10T10:05:00.000Z",
      },
      {
        id: "3",
        event_type: "topic_filter",
        path: "/newsroom",
        release_id: null,
        release_title: null,
        label: "Yacht Transport",
        target_url: null,
        referrer: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        visitor_id: "v2",
        created_at: "2026-12-10T11:00:00.000Z",
      },
      {
        id: "4",
        event_type: "press_office_click",
        path: "/newsroom",
        release_id: null,
        release_title: null,
        label: "Media desk email",
        target_url: "mailto:media@petersandmay.com",
        referrer: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        visitor_id: "v2",
        created_at: "2026-12-10T11:01:00.000Z",
      },
      {
        id: "5",
        event_type: "asset_download",
        path: "/newsroom",
        release_id: null,
        release_title: null,
        label: "Brand guidelines (PDF)",
        target_url: "/brand-guidelines.pdf",
        referrer: null,
        utm_source: null,
        utm_medium: null,
        utm_campaign: null,
        visitor_id: "v2",
        created_at: "2026-12-10T11:02:00.000Z",
      },
    ];

    const summary = aggregateNewsroomEvents(rows, 30);
    expect(summary.totals).toEqual({
      page_views: 1,
      release_views: 1,
      total_views: 2,
      unique_visitors: 2,
      topic_filters: 1,
      press_office_clicks: 1,
      asset_downloads: 1,
    });
    expect(summary.top_releases).toEqual([
      {
        release_id: "rel-1",
        release_title: "Superyacht Transport Update",
        views: 1,
      },
    ]);
    expect(summary.top_topics).toEqual([{ label: "Yacht Transport", count: 1 }]);
    expect(summary.top_referrers).toEqual([
      { source: "linkedin.com", count: 1 },
      { source: "newsletter", count: 1 },
    ]);
    expect(summary.top_actions).toHaveLength(2);
  });
});
