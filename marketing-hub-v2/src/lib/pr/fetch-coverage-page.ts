import {
  assertResolvesToPublicIp,
  isPublicWebUrl,
} from "@/lib/security/safe-remote-url";

function pickMetaContent(html: string, prop: string): string | null {
  const re = new RegExp(
    `(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']|content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`,
    "i"
  );
  const m = html.match(re);
  return m?.[1] || m?.[2] || null;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function absoluteUrl(base: string, maybeRelative: string | null): string {
  if (!maybeRelative) return "";
  try {
    return new URL(maybeRelative, base).toString();
  } catch {
    return maybeRelative;
  }
}

export async function fetchPublicPage(start: string): Promise<Response> {
  let current = start;
  for (let hop = 0; hop < 4; hop += 1) {
    if (!isPublicWebUrl(current)) {
      throw new Error("URL is not a public web address");
    }
    const host = new URL(current).hostname;
    if (!(await assertResolvesToPublicIp(host))) {
      throw new Error("URL is not a public web address");
    }
    const response = await fetch(current, {
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent":
          "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      },
      signal: AbortSignal.timeout(10000),
      redirect: "manual",
      next: { revalidate: 0 },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Redirect had no destination");
      current = new URL(location, current).toString();
      continue;
    }
    return response;
  }
  throw new Error("Too many redirects");
}

export function hostAsOutlet(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Strip tags and collapse whitespace for AI / preview text. */
export function htmlToPlainText(html: string, maxChars = 6000): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  const text = withoutScripts
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, maxChars);
}

export type CoveragePagePreview = {
  title: string;
  image: string;
  outlet: string;
  final_url: string;
  text: string;
  published_hint: string;
};

/** Fetch a public coverage URL and extract Open Graph + body text. */
export async function fetchCoveragePagePreview(
  url: string
): Promise<CoveragePagePreview> {
  if (!isPublicWebUrl(url)) {
    throw new Error("A public http(s) URL is required");
  }
  const pageRes = await fetchPublicPage(url);
  if (!pageRes.ok) {
    throw new Error(`Could not fetch URL (${pageRes.status})`);
  }
  const html = await pageRes.text();
  const finalUrl = pageRes.url || url;
  const title =
    decodeEntities(
      pickMetaContent(html, "og:title") ||
        pickMetaContent(html, "twitter:title") ||
        html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ||
        ""
    ) || "";
  const image = absoluteUrl(
    finalUrl,
    pickMetaContent(html, "og:image") ||
      pickMetaContent(html, "og:image:secure_url") ||
      pickMetaContent(html, "twitter:image")
  );
  const siteName = decodeEntities(pickMetaContent(html, "og:site_name") || "");
  const publishedHint = decodeEntities(
    pickMetaContent(html, "article:published_time") ||
      pickMetaContent(html, "og:updated_time") ||
      pickMetaContent(html, "date") ||
      ""
  );
  return {
    title,
    image,
    outlet: siteName || hostAsOutlet(finalUrl),
    final_url: finalUrl,
    text: htmlToPlainText(html),
    published_hint: publishedHint,
  };
}
