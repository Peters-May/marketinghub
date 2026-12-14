/**
 * Find which monitoring keywords appear in a mention title or excerpt.
 * Phrase hits ("Peters & May") are preferred. Separate words are reported
 * so a loose match such as "Peters" plus the verb "may" is visible.
 */

const STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "that",
  "this",
]);

/** ASCII &, fullwidth ＆, small ﹠, and HTML &amp; / &#38; / &#x26;. */
const AMP_OR_AND = String.raw`(?:&amp;|&#(?:x0*26|0*38);|[&\uFF06\uFE60]|and)`;

export type MentionMatchKind = "phrase" | "word" | "none";

export type MentionMatch = {
  kind: MentionMatchKind;
  phrases: string[];
  words: string[];
};

export type HighlightPart = {
  text: string;
  match: boolean;
};

export function splitKeywordTerms(raw: string): string[] {
  return raw
    .split(/[,;\n]+/)
    .map((term) =>
      term
        .trim()
        // Users often paste NewsAPI / Google style quoted phrases.
        .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")
        .trim()
    )
    .filter(Boolean);
}

/**
 * Normalize text for brand matching: decode entities, unify ampersands and
 * unicode spaces, collapse whitespace, lowercase.
 */
export function foldBrandText(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(Number(dec))
    )
    .replace(/&amp;/gi, "&")
    .replace(/[\uFF06\uFE60]/g, "&")
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function phraseVariants(phrase: string): string[] {
  const cleaned = foldBrandText(phrase).replace(/\s+/g, " ").trim();
  const variants = new Set<string>([cleaned]);
  if (/&/.test(cleaned) || /\band\b/i.test(cleaned)) {
    variants.add(cleaned.replace(/\s*&\s*/g, " and ").replace(/\s+/g, " ").trim());
    variants.add(
      cleaned.replace(/\s+and\s+/gi, " & ").replace(/\s+/g, " ").trim()
    );
    variants.add(
      cleaned
        .replace(/\s*&\s*/g, " ")
        .replace(/\band\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
  }
  return [...variants].filter(Boolean);
}

function containsVariant(text: string, variant: string): boolean {
  const hay = foldBrandText(text);
  const needle = foldBrandText(variant);
  if (!needle) return false;
  if (!/\s/.test(needle) && !needle.includes("&")) {
    return new RegExp(`\\b${escapeRegExp(needle)}\\b`, "i").test(hay);
  }
  // Allow & / and interchangeably even when the needle is a specific form.
  const flexible = needle
    .split(/\s*(?:&|and)\s*/i)
    .map((part) => escapeRegExp(part.trim()))
    .filter(Boolean)
    .join(`\\s*${AMP_OR_AND}\\s*`);
  const re = new RegExp(`(?<![a-z0-9])${flexible}(?![a-z0-9])`, "gi");
  const verbMay = !/&|\band\b/.test(needle) && needle.endsWith(" may");
  for (const found of hay.matchAll(re)) {
    if (verbMay) {
      const after = hay.slice((found.index ?? 0) + found[0].length).trimStart();
      if (/^(not|be|have|been|never)\b/.test(after)) continue;
    }
    return true;
  }
  return false;
}

export function analyseMentionText(
  text: string,
  keywords: string
): MentionMatch {
  const phrases = splitKeywordTerms(keywords);
  const foundPhrases = phrases.filter((phrase) =>
    phraseVariants(phrase).some((variant) => containsVariant(text, variant))
  );
  if (foundPhrases.length) {
    return { kind: "phrase", phrases: foundPhrases, words: [] };
  }

  const words: string[] = [];
  for (const phrase of phrases) {
    for (const word of phrase.split(/[^A-Za-z0-9]+/)) {
      if (word.length < 3) continue;
      if (STOP_WORDS.has(word.toLowerCase())) continue;
      if (words.some((existing) => existing.toLowerCase() === word.toLowerCase())) {
        continue;
      }
      if (containsVariant(text, word)) words.push(word);
    }
  }
  return {
    kind: words.length ? "word" : "none",
    phrases: [],
    words,
  };
}

export function textContainsKeywordPhrase(
  text: string,
  keywords: string
): boolean {
  return analyseMentionText(text, keywords).kind === "phrase";
}

function keywordsLookLikePetersAndMay(keywords: string): boolean {
  const folded = foldBrandText(keywords);
  return (
    /peters/.test(folded) &&
    (/\bmay\b/.test(folded) || /p\s*&\s*m/.test(folded) || /p&m/.test(folded))
  );
}

/**
 * Strict gate used when importing mentions from a feed. Only the full brand
 * phrase counts, with "&" and "and" interchangeable (for example
 * "Peters & May" or "Peters and May"). Also accepts the short form "P&M" when
 * the query is a Peters & May brand search. Loose forms such as "Peters May"
 * and "Peters ... may" as a verb are rejected.
 */
export function containsStrictBrandPhrase(
  text: string,
  keywords: string
): boolean {
  const hay = foldBrandText(text);
  if (keywordsLookLikePetersAndMay(keywords)) {
    if (/(?<![a-z0-9])p\s*&\s*m(?![a-z0-9])/i.test(hay)) return true;
  }
  const phrases = splitKeywordTerms(keywords);
  return phrases.some((phrase) => {
    const words = foldBrandText(phrase)
      .split(/\s*(?:&|and)\s*/i)
      .map((part) => part.trim())
      .filter(Boolean);
    if (words.length < 2) return false;
    const body = words
      .map((part) => escapeRegExp(part))
      .join(`\\s*${AMP_OR_AND}\\s*`);
    const re = new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, "i");
    return re.test(hay);
  });
}

/**
 * True when the article URL slug clearly points at the brand (common in
 * trade press: /peters-may-..., /petersandmay-...).
 */
export function urlSuggestsBrand(url: string, keywords: string): boolean {
  if (!url || !keywordsLookLikePetersAndMay(keywords)) return false;
  try {
    const path = new URL(url).pathname.toLowerCase();
    return (
      path.includes("peters-may") ||
      path.includes("petersandmay") ||
      path.includes("peters_and_may")
    );
  } catch {
    const lowered = url.toLowerCase();
    return (
      lowered.includes("peters-may") ||
      lowered.includes("petersandmay") ||
      lowered.includes("peters_and_may")
    );
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function needlesFor(match: MentionMatch): string[] {
  const raw =
    match.kind === "phrase"
      ? match.phrases.flatMap(phraseVariants)
      : match.words;
  return [...new Set(raw.map((item) => item.trim()).filter(Boolean))].sort(
    (a, b) => b.length - a.length
  );
}

function highlightPatternForNeedle(needle: string): string {
  const folded = foldBrandText(needle);
  if (!folded) return "";
  if (!/\s/.test(folded) && !folded.includes("&")) {
    return `\\b${escapeRegExp(folded)}\\b`;
  }
  const parts = folded
    .split(/\s*(?:&|and)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const body = parts
      .map((part) => escapeRegExp(part))
      .join(`\\s*${AMP_OR_AND}\\s*`);
    return `(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`;
  }
  return `(?<![A-Za-z0-9])${escapeRegExp(folded)}(?![A-Za-z0-9])`;
}

export function highlightParts(text: string, keywords: string): HighlightPart[] {
  if (!text) return [];
  const needles = needlesFor(analyseMentionText(text, keywords));
  if (!needles.length) return [{ text, match: false }];

  const pattern = needles
    .map((needle) => highlightPatternForNeedle(needle))
    .filter(Boolean)
    .join("|");
  if (!pattern) return [{ text, match: false }];
  // Match against original text with flexible &/and connectors (case-insensitive).
  const re = new RegExp(pattern, "gi");
  const parts: HighlightPart[] = [];
  let last = 0;
  for (const found of text.matchAll(re)) {
    const index = found.index ?? 0;
    if (index > last) {
      parts.push({ text: text.slice(last, index), match: false });
    }
    parts.push({ text: found[0], match: true });
    last = index + found[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), match: false });
  return parts.length ? parts : [{ text, match: false }];
}

export function mentionMatchNote(
  keywords: string,
  title: string,
  snippet: string
): string | null {
  const terms = splitKeywordTerms(keywords);
  if (!terms.length) return null;
  const match = analyseMentionText(`${title}\n${snippet}`, keywords);
  if (match.kind === "phrase") return null;
  const label = terms.map((term) => `“${term}”`).join(" or ");
  if (match.kind === "word") {
    return `Highlighted: ${match.words.join(", ")}. ${label} does not appear together in this title or excerpt.`;
  }
  return `${label} does not appear in this title or excerpt. The article was matched in text that is not shown here.`;
}
