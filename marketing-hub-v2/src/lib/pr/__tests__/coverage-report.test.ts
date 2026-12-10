import { describe, expect, it } from "vitest";
import { inferCoverageChannel } from "@/lib/pr/coverage-channel";
import {
  formatCoverageDate,
  formatCoverageMetric,
  getCoverageHighlights,
  getCoverageReportDateRange,
  groupCoverageReportItemsByChannel,
  normalizePrCoverageReportItem,
  snapshotCoverageItem,
  summarizeCoverageByChannel,
  summarizeCoverageByMonth,
  summarizeCoverageReportItems,
  summarizeTopOutlets,
} from "@/lib/pr/coverage-report";
import type { PrCoverage } from "@/lib/types";

const clip = {
  id: "cov_1",
  title: "Ship move",
  url: "https://www.linkedin.com/posts/example",
  outlet: "LinkedIn",
  published_at: "2026-10-01T00:00:00.000Z",
  sentiment: "positive",
  notes: "",
  channel: "",
  screenshot_url: "https://example.com/shot.jpg",
  audience: 1000,
  estimated_views: 250,
  domain_authority: 40,
  pitch_id: null,
  content_id: null,
  event_id: null,
  monitor_mention_id: null,
  created_at: "2026-10-01T00:00:00.000Z",
  updated_at: "2026-10-01T00:00:00.000Z",
} as PrCoverage;

describe("coverage report helpers", () => {
  it("infers LinkedIn channel from URL", () => {
    expect(inferCoverageChannel(clip.url)).toBe("linkedin");
  });

  it("snapshots coverage into report items", () => {
    const item = snapshotCoverageItem(clip, 0);
    expect(item.channel).toBe("linkedin");
    expect(item.screenshot_url).toBe(clip.screenshot_url);
    expect(item.audience).toBe(1000);
  });

  it("summarises and groups items", () => {
    const items = [
      snapshotCoverageItem(clip, 0),
      snapshotCoverageItem(
        {
          ...clip,
          id: "cov_2",
          url: "https://trade.example/article",
          channel: "online",
          audience: 500,
          estimated_views: null,
          domain_authority: 50,
        },
        1
      ),
    ];
    const summary = summarizeCoverageReportItems(items);
    expect(summary.pieces).toBe(2);
    expect(summary.audience).toBe(1500);
    expect(summary.estimatedViews).toBe(250);
    expect(summary.avgDomainAuthority).toBe(45);
    expect(formatCoverageMetric(11200)).toBe("11.2K");
    const groups = groupCoverageReportItemsByChannel(items);
    expect(groups.map((g) => g.channel)).toEqual(["online", "linkedin"]);
  });

  it("normalises featured flag and selects curated vs fallback highlights", () => {
    const a = normalizePrCoverageReportItem(
      { ...snapshotCoverageItem(clip, 0), estimated_views: 100 },
      0
    );
    const b = normalizePrCoverageReportItem(
      {
        ...snapshotCoverageItem({ ...clip, id: "cov_2", outlet: "Superyacht Times" }, 1),
        estimated_views: 5000,
      },
      1
    );
    expect(a.featured).toBe(false);

    const fallback = getCoverageHighlights([a, b], 1);
    expect(fallback.curated).toBe(false);
    expect(fallback.items.map((i) => i.coverage_id)).toEqual(["cov_2"]);

    const curated = getCoverageHighlights([{ ...a, featured: true }, b], 3);
    expect(curated.curated).toBe(true);
    expect(curated.items.map((i) => i.coverage_id)).toEqual(["cov_1"]);
  });

  it("computes date range, channel mix, monthly timeline, and top outlets", () => {
    const items = [
      snapshotCoverageItem(
        {
          ...clip,
          id: "cov_1",
          url: "https://trade.example/a",
          outlet: "Boat International",
          channel: "online",
          published_at: "2026-01-12T00:00:00.000Z",
          estimated_views: 1200,
          audience: 50000,
          domain_authority: 72,
        },
        0
      ),
      snapshotCoverageItem(
        {
          ...clip,
          id: "cov_2",
          url: "https://trade.example/b",
          outlet: "Boat International",
          channel: "online",
          published_at: "2026-03-28T00:00:00.000Z",
          estimated_views: 800,
          audience: 50000,
          domain_authority: 72,
        },
        1
      ),
      snapshotCoverageItem(
        {
          ...clip,
          id: "cov_3",
          url: "https://www.linkedin.com/posts/pm",
          outlet: "LinkedIn",
          channel: "linkedin",
          published_at: null,
          estimated_views: 300,
          audience: 12000,
          domain_authority: null,
        },
        2
      ),
    ];

    expect(formatCoverageDate("2026-01-12T00:00:00.000Z")).toBe("12 Jan 2026");
    expect(getCoverageReportDateRange(items)).toBe("12 Jan – 28 Mar 2026");
    expect(getCoverageReportDateRange([])).toBeNull();

    const byChannel = summarizeCoverageByChannel(items);
    expect(byChannel[0]).toMatchObject({
      channel: "online",
      count: 2,
      sharePct: 67,
      estimatedViews: 2000,
    });

    const byMonth = summarizeCoverageByMonth(items);
    expect(byMonth.map((m) => m.key)).toEqual(["2026-01", "2026-03"]);
    expect(byMonth[0]?.label).toBe("Jan 26");

    const topOutlets = summarizeTopOutlets(items, 5);
    expect(topOutlets[0]).toMatchObject({
      outlet: "Boat International",
      count: 2,
      estimatedViews: 2000,
      maxDomainAuthority: 72,
    });
  });
});
