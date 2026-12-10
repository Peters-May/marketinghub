import { describe, expect, it } from "vitest";
import {
  googleNewsRssUrl,
  newsApiErrorMessage,
  newsApiFromDate,
  newsApiLanguageParam,
  parseGoogleNewsRss,
} from "@/lib/pr/monitor-fetch";

describe("newsApiLanguageParam", () => {
  it("returns the first valid language code", () => {
    expect(newsApiLanguageParam("en,nl")).toBe("en");
    expect(newsApiLanguageParam(" NL ")).toBe("nl");
  });

  it("returns empty for all-languages / invalid input", () => {
    expect(newsApiLanguageParam("")).toBe("");
    expect(newsApiLanguageParam("english")).toBe("");
  });
});

describe("newsApiFromDate", () => {
  it("uses last_run_at with a 48-hour overlap when valid", () => {
    expect(newsApiFromDate("2026-10-03T12:00:00.000Z")).toBe(
      "2026-10-01T12:00:00.000Z"
    );
  });

  it("falls back to a 14-day lookback", () => {
    const now = new Date("2026-11-15T10:00:00.000Z");
    expect(newsApiFromDate(null, now)).toBe("2026-11-01T10:00:00.000Z");
  });
});

describe("Google News RSS", () => {
  it("builds a search RSS URL with language", () => {
    const url = googleNewsRssUrl("Peters & May", "en");
    expect(url).toContain("news.google.com/rss/search");
    expect(url).toContain("hl=en");
  });

  it("parses RSS items, strips source suffix, and applies exclusions", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Peters &amp; May completes yacht shipment - Boat International</title>
          <link>https://news.google.com/rss/articles/abc</link>
          <pubDate>Tue, 10 Mar 2026 08:30:00 GMT</pubDate>
          <description>&lt;a href="https://example.com"&gt;Peters &amp;amp; May&lt;/a&gt; transported a 45m yacht.</description>
          <source url="https://www.boatinternational.com">Boat International</source>
        </item>
        <item>
          <title>Peters &amp; May job vacancy - Excluded Site</title>
          <link>https://news.google.com/rss/articles/def</link>
          <pubDate>Tue, 10 Mar 2026 09:00:00 GMT</pubDate>
          <description>Hiring now for Peters &amp; May.</description>
          <source>Excluded Site</source>
        </item>
      </channel></rss>`;

    const items = parseGoogleNewsRss(xml, {
      keywords: "Peters & May",
      exclusions: "vacancy",
      language: "en",
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "Peters & May completes yacht shipment",
      outlet: "Boat International",
      published_at: "2026-03-10T08:30:00.000Z",
    });
    expect(items[0]?.external_id).toMatch(/^gnews:/);
  });
});

describe("newsApiErrorMessage", () => {
  it("treats plan page limits as a soft stop", () => {
    const result = newsApiErrorMessage(426, {
      code: "maximumResultsReached",
      message: "You have requested too many results.",
    });
    expect(result.softStop).toBe(true);
  });

  it("flags developer / production plan blocks", () => {
    const result = newsApiErrorMessage(401, {
      code: "apiKeyInvalid",
    });
    expect(result.softStop).toBe(false);
    expect(result.message).toMatch(/invalid/i);
  });
});
