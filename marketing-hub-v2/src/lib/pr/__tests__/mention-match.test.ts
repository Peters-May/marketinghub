import { describe, expect, it } from "vitest";
import {
  analyseMentionText,
  containsStrictBrandPhrase,
  highlightParts,
  mentionMatchNote,
  textContainsKeywordPhrase,
  urlSuggestsBrand,
} from "@/lib/pr/mention-match";
import { newsApiExternalId, newsApiKeywordQuery } from "@/lib/pr/monitor-fetch";

const keywords = "Peters & May, Peters and May";

describe("analyseMentionText", () => {
  it("treats the brand name as one phrase", () => {
    const match = analyseMentionText(
      "Peters and May moved the yacht from Genoa.",
      keywords
    );
    expect(match.kind).toBe("phrase");
    expect(match.phrases).toContain("Peters and May");
  });

  it("accepts an ampersand as the same phrase", () => {
    expect(
      textContainsKeywordPhrase(
        "Coverage of Peters & May in the trade press.",
        keywords
      )
    ).toBe(true);
  });

  it("treats quoted keyword terms as the brand phrase", () => {
    const quoted = '"Peters & May", "Peters and May"';
    const title =
      "Later Bookings, Larger Yachts and Shifting Routes: Peters & May on What 2027 Holds for Specialist Logistics";
    expect(analyseMentionText(title, quoted).kind).toBe("phrase");
    expect(containsStrictBrandPhrase(title, quoted)).toBe(true);
    expect(mentionMatchNote(quoted, title, "")).toBeNull();
  });

  it("accepts HTML and unicode ampersands in titles", () => {
    expect(
      containsStrictBrandPhrase(
        "Peters &amp; May reports increased group performance",
        keywords
      )
    ).toBe(true);
    expect(
      containsStrictBrandPhrase(
        "Peters \uFF06 May reports increased group performance",
        keywords
      )
    ).toBe(true);
    expect(
      textContainsKeywordPhrase(
        "Peters\u00a0&\u00a0May on specialist logistics",
        keywords
      )
    ).toBe(true);
  });

  it("keeps a NewsAPI hit that wrote the name without an ampersand", () => {
    expect(
      textContainsKeywordPhrase("Peters May moved the yacht from Genoa.", keywords)
    ).toBe(true);
  });

  it("does not treat a longer name as the brand", () => {
    expect(
      textContainsKeywordPhrase("Peters & Mayfair opened a shop.", keywords)
    ).toBe(false);
  });

  it("does not treat Peters plus the verb may as the brand", () => {
    const match = analyseMentionText(
      "There are several reasons why Peters may not be the next Foreign Minister.",
      keywords
    );
    expect(match.kind).toBe("word");
    expect(match.words.map((word) => word.toLowerCase())).toEqual([
      "peters",
      "may",
    ]);
  });
});

describe("highlightParts", () => {
  it("marks the whole brand name", () => {
    const parts = highlightParts("Peters & May opened a route.", keywords);
    expect(parts.filter((part) => part.match).map((part) => part.text)).toEqual([
      "Peters & May",
    ]);
  });

  it("marks the separate words that caused a loose match", () => {
    const parts = highlightParts(
      "Peters may not be the next Foreign Minister.",
      keywords
    );
    expect(parts.filter((part) => part.match).map((part) => part.text)).toEqual([
      "Peters",
      "may",
    ]);
  });
});

describe("mentionMatchNote", () => {
  it("stays quiet when the brand name is visible", () => {
    expect(
      mentionMatchNote(keywords, "Peters & May", "A logistics note.")
    ).toBeNull();
  });

  it("explains a loose word match", () => {
    expect(
      mentionMatchNote(
        keywords,
        "If it’s not Winston Peters, then who?",
        "Peters may not be the next Foreign Minister."
      )
    ).toMatch(/does not appear together/);
  });

  it("keeps two articles on the same site", () => {
    const first = newsApiExternalId("https://www.tradewindsnews.com/story-one");
    const second = newsApiExternalId("https://www.tradewindsnews.com/story-two");
    expect(first).not.toBe(second);
    expect(first.startsWith("newsapi:")).toBe(true);
  });

  it("searches the brand name with & and and, but not the loose 'Peters May' form", () => {
    expect(newsApiKeywordQuery(keywords)).toBe(
      '"Peters & May" OR "Peters and May"'
    );
  });

  it("rejects loose person and verb matches in the strict feed gate", () => {
    expect(
      containsStrictBrandPhrase(
        "Teen accused of killing 10-year-old cousin Lily Peters may avoid November trial",
        keywords
      )
    ).toBe(false);
    expect(
      containsStrictBrandPhrase(
        "Winston Peters may seek to regurgitate monetary policy",
        keywords
      )
    ).toBe(false);
    expect(
      containsStrictBrandPhrase("Peters May moved the yacht", keywords)
    ).toBe(false);
  });

  it("accepts the brand name with & or and in the strict feed gate", () => {
    expect(
      containsStrictBrandPhrase("Peters & May completes shipment", keywords)
    ).toBe(true);
    expect(
      containsStrictBrandPhrase("Peters and May completes shipment", keywords)
    ).toBe(true);
    expect(
      containsStrictBrandPhrase("Peters&May completes shipment", keywords)
    ).toBe(true);
    expect(
      containsStrictBrandPhrase("Interview with P&M on yacht shipping", keywords)
    ).toBe(true);
  });

  it("treats peters-may URL slugs as brand evidence", () => {
    expect(
      urlSuggestsBrand(
        "https://www.sail-world.com/news/peters-may-loads-contender-fleet",
        keywords
      )
    ).toBe(true);
    expect(
      urlSuggestsBrand("https://www.example.com/unrelated-shipping", keywords)
    ).toBe(false);
  });

  it("explains when nothing visible matched", () => {
    expect(
      mentionMatchNote(
        keywords,
        "NETFLIX Ax Is Coming as Stock Languishes",
        "Reports have suggested cuts in the 5 percent range."
      )
    ).toMatch(/not shown here/);
  });
});
