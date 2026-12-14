import { NextRequest } from "next/server";
import { jsonError, jsonOk, requireAdmin } from "@/lib/api";
import { fetchCoveragePagePreview } from "@/lib/pr/fetch-coverage-page";
import { isPublicWebUrl } from "@/lib/security/safe-remote-url";

export const dynamic = "force-dynamic";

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
    const preview = await fetchCoveragePagePreview(url);
    return jsonOk({
      title: preview.title,
      image: preview.image,
      outlet: preview.outlet,
      final_url: preview.final_url,
    });
  } catch (e) {
    return jsonError(
      e instanceof Error ? e.message : "Could not fetch preview",
      502
    );
  }
}
