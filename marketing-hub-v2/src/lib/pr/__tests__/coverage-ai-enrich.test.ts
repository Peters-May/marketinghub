import { describe, expect, it } from "vitest";
import {
  mergeCoverageEnrichment,
  needsCoverageMetricEnrichment,
  type CoverageAiEnrichment,
} from "@/lib/pr/coverage-ai-enrich";

const suggestion: CoverageAiEnrichment = {
  title: "Suggested title",
  outlet: "Boat International",
  published_at: "2026-03-01T00:00:00.000Z",
  channel: "online",
  screenshot_url: "https://example.com/og.jpg",
  audience: 120000,
  estimated_views: 4500,
  domain_authority: 72,
  notes: "AI estimate — verify audience",
  source: "ai",
};

describe("coverage AI enrich helpers", () => {
  it("fills empty fields only", () => {
    const patch = mergeCoverageEnrichment(
      {
        title: "Existing title",
        outlet: "",
        published_at: null,
        channel: "",
        screenshot_url: "",
        audience: null,
        estimated_views: 900,
        domain_authority: null,
        notes: "",
      },
      suggestion
    );
    expect(patch.title).toBeUndefined();
    expect(patch.outlet).toBe("Boat International");
    expect(patch.published_at).toBe(suggestion.published_at);
    expect(patch.audience).toBe(120000);
    expect(patch.estimated_views).toBeUndefined();
    expect(patch.domain_authority).toBe(72);
    expect(patch.notes).toContain("AI estimate");
  });

  it("detects clips that still need metrics", () => {
    expect(
      needsCoverageMetricEnrichment({
        url: "https://example.com/a",
        outlet: "Times",
        audience: 1,
        estimated_views: 1,
        domain_authority: 1,
      })
    ).toBe(false);
    expect(
      needsCoverageMetricEnrichment({
        url: "https://example.com/a",
        outlet: "",
        audience: null,
        estimated_views: null,
        domain_authority: null,
      })
    ).toBe(true);
  });
});
