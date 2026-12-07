import { NextRequest } from "next/server";
import { jsonError, jsonOk, requireAdmin } from "@/lib/api";
import {
  assertResolvesToPublicIp,
  isPublicWebUrl,
} from "@/lib/security/safe-remote-url";

export const dynamic = "force-dynamic";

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

async function fetchPublicPage(start: string): Promise<Response> {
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

function hostAsOutlet(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Staff helper: fetch Open Graph title/image for a coverage URL.
 * Does not auto-save — the UI confirms before storing.
 */
export async function POST(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const body = await request.json().catch(() => ({}));
  const url = String(body.url ?? "").trim();
  if (!isPublicWebUrl(url)) {
    return jsonError("A public http(s) URL is required", 400);
  }

  try {
    const pageRes = await fetchPublicPage(url);
    if (!pageRes.ok) {
      return jsonError(`Could not fetch URL (${pageRes.status})`, 502);
    }
    const html = await pageRes.text();
    const title =
      decodeEntities(
        pickMetaContent(html, "og:title") ||
          pickMetaContent(html, "twitter:title") ||
          html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ||
          ""
      ) || "";
    const image = absoluteUrl(
      pageRes.url || url,
      pickMetaContent(html, "og:image") ||
        pickMetaContent(html, "og:image:secure_url") ||
        pickMetaContent(html, "twitter:image")
    );
    const siteName = decodeEntities(
      pickMetaContent(html, "og:site_name") || ""
    );
    return jsonOk({
      title,
      image,
      outlet: siteName || hostAsOutlet(pageRes.url || url),
      final_url: pageRes.url || url,
    });
  } catch (e) {
    return jsonError(
      e instanceof Error ? e.message : "Could not fetch preview",
      502
    );
  }
}
