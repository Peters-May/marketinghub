import { describe, expect, it } from "vitest";
import {
  googleNewsRssUrl,
  googleNewsWhenClause,
  isWithinMonitorLookback,
  newsApiErrorMessage,
  newsApiFromDate,
  newsApiLanguageParam,
  parseGoogleNewsRss,
} from "@/lib/pr/monitor-fetch";
import { htmlToPlainText } from "@/lib/pr/mention-normalize";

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

  it("falls back to a 7-day lookback", () => {
    const now = new Date("2026-11-15T10:00:00.000Z");
    expect(newsApiFromDate(null, now)).toBe("2026-11-08T10:00:00.000Z");
  });
});

describe("monitor lookback helpers", () => {
  it("keeps recent dates and drops historic or undated items", () => {
    const cutoff = new Date("2026-12-11T00:00:00.000Z").getTime();
    expect(isWithinMonitorLookback("2026-12-15T12:00:00.000Z", cutoff)).toBe(
      true
    );
    expect(isWithinMonitorLookback("2026-11-01T12:00:00.000Z", cutoff)).toBe(
      false
    );
    expect(isWithinMonitorLookback(null, cutoff)).toBe(false);
  });

  it("uses when:7d for Google News first runs", () => {
    expect(googleNewsWhenClause(null, new Date("2026-12-15T10:00:00.000Z"))).toBe(
      "when:7d"
    );
  });
});

describe("Google News RSS", () => {
  it("builds a search RSS URL with language and a recent when: clause", () => {
    const url = googleNewsRssUrl("Peters & May", "en");
    expect(url).toContain("news.google.com/rss/search");
    expect(url).toContain("hl=en");
    expect(decodeURIComponent(url)).toContain("when:7d");
  });

  it("parses RSS items, strips source suffix, and applies exclusions", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Peters &amp; May completes yacht shipment - Boat International</title>
          <link>https://news.google.com/rss/articles/abc</link>
          <pubDate>Tue, 10 Mar 2026 08:30:00 GMT</pubDate>
          <description>&lt;a href="https://example.com"&gt;Peters &amp;amp; May completes yacht shipment&lt;/a&gt; &lt;font color="#6f6f6f"&gt;Boat International&lt;/font&gt;</description>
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
      snippet: "",
    });
    expect(items[0]?.external_id).toMatch(/^gnews:/);
  });

  it("keeps a clean plain-text excerpt when the feed has one", () => {
    const xml = `<rss><channel><item>
      <title>Peters &amp; May reports record year - Marine Industry News</title>
      <link>https://news.google.com/rss/articles/ghi</link>
      <pubDate>Wed, 07 Jan 2026 10:00:00 GMT</pubDate>
      <description>&lt;a href="https://x"&gt;Peters &amp;amp; May reports record year&lt;/a&gt; Group performance rose across forwarding.&lt;font&gt; Marine Industry News&lt;/font&gt;</description>
      <source>Marine Industry News</source>
    </item></channel></rss>`;
    const [item] = parseGoogleNewsRss(xml, {
      keywords: "Peters & May",
      exclusions: "",
      language: "en",
    });
    expect(item?.snippet).toBe("Group performance rose across forwarding.");
    expect(item?.snippet).not.toMatch(/[<>]|&amp;|href/);
  });

  it("drops loose matches such as a person named Peters with the verb may", () => {
    const xml = `<rss><channel><item>
      <title>Teen accused of killing 10-year-old cousin Lily Peters may avoid November trial - 930 WFMD Free Talk</title>
      <link>https://news.google.com/rss/articles/jkl</link>
      <pubDate>Sun, 09 Aug 2026 10:00:00 GMT</pubDate>
      <description>&lt;a href="https://x"&gt;Teen accused of killing cousin&lt;/a&gt; &lt;font&gt;930 WFMD Free Talk&lt;/font&gt;</description>
      <source>930 WFMD Free Talk</source>
    </item></channel></rss>`;
    expect(
      parseGoogleNewsRss(xml, {
        keywords: "Peters & May, Peters and May",
        exclusions: "",
        language: "en",
      })
    ).toHaveLength(0);
  });

  it("keeps title-less brand candidates for body enrichment (Prowly-style)", () => {
    const xml = `<rss><channel><item>
      <title>Waltzing off down under - Contender fleet loaded for Australia - Sail World</title>
      <link>https://www.sail-world.com/news/300550/Waltzing-off-down-under</link>
      <pubDate>Wed, 08 Oct 2026 09:56:00 GMT</pubDate>
      <description>&lt;a href="https://x"&gt;Waltzing off down under&lt;/a&gt; &lt;font&gt;Sail World&lt;/font&gt;</description>
      <source>Sail World</source>
    </item></channel></rss>`;
    const items = parseGoogleNewsRss(xml, {
      keywords: "Peters & May, Peters and May",
      exclusions: "",
      language: "en",
    });
    expect(items).toHaveLength(1);
    expect(items[0]?.title).toMatch(/Waltzing/);
  });
});

describe("htmlToPlainText", () => {
  it("removes double-escaped anchor and font markup", () => {
    expect(
      htmlToPlainText(
        '&lt;a href="https://x"&gt;Later Bookings &amp;amp; Routes&lt;/a&gt; &lt;font color="#6f6f6f"&gt;At Sea&lt;/font&gt;'
      )
    ).toBe("Later Bookings & Routes At Sea");
  });

  it("leaves plain text alone", () => {
    expect(htmlToPlainText("Peters & May")).toBe("Peters & May");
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
