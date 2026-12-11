import { describe, expect, it } from "vitest";
import {
  compareMentionsByDate,
  mentionDateKey,
  mentionTimestamp,
  normalizeMonitorMention,
  normalizePublishedAt,
} from "@/lib/pr/mention-normalize";

describe("normalizePublishedAt", () => {
  it("normalizes ISO, RFC 2822, and YYYY-MM-DD strings to ISO timestamps", () => {
    expect(normalizePublishedAt("2026-12-11")).toBe("2026-12-11T00:00:00.000Z");
    expect(normalizePublishedAt("Fri, 11 Dec 2026 08:30:00 GMT")).toBe(
      "2026-12-11T08:30:00.000Z"
    );
    expect(normalizePublishedAt("2026-12-10T14:00:00Z")).toBe(
      "2026-12-10T14:00:00.000Z"
    );
  });

  it("returns null for empty or invalid dates", () => {
    expect(normalizePublishedAt("")).toBeNull();
    expect(normalizePublishedAt(null)).toBeNull();
    expect(normalizePublishedAt("not-a-date")).toBeNull();
  });
});

describe("compareMentionsByDate", () => {
  it("sorts newest first reliably even with RFC 2822, missing, and invalid dates", () => {
    const items = [
      {
        id: "old",
        published_at: "2026-11-01",
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "invalid",
        published_at: "not-a-date",
        created_at: "2026-12-05T00:00:00.000Z",
      },
      {
        id: "rss",
        published_at: "Fri, 11 Dec 2026 08:30:00 GMT",
        created_at: "2026-12-11T09:00:00.000Z",
      },
      {
        id: "mid",
        published_at: "2026-12-08T12:00:00.000Z",
        created_at: "2026-12-08T13:00:00.000Z",
      },
    ];

    const newest = [...items].sort((a, b) =>
      compareMentionsByDate(a, b, "newest")
    );
    expect(newest.map((x) => x.id)).toEqual(["rss", "mid", "invalid", "old"]);

    const oldest = [...items].sort((a, b) =>
      compareMentionsByDate(a, b, "oldest")
    );
    expect(oldest.map((x) => x.id)).toEqual(["old", "invalid", "mid", "rss"]);
  });

  it("never returns NaN from mentionTimestamp and produces YYYY-MM-DD date keys", () => {
    const m = normalizeMonitorMention({
      id: "1",
      query_id: "q1",
      title: "Test",
      external_id: "ext-1",
      published_at: "Fri, 11 Dec 2026 08:30:00 GMT",
      created_at: "2026-12-11T09:00:00.000Z",
    });
    expect(Number.isFinite(mentionTimestamp(m))).toBe(true);
    expect(mentionDateKey(m)).toBe("2026-12-11");
  });
});
