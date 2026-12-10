import { NextRequest } from "next/server";
import { jsonError, jsonOk, requireAdmin } from "@/lib/api";
import { createServiceClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import {
  aggregateNewsroomEvents,
  type NewsroomEventRow,
} from "@/lib/pr/newsroom-tracking";

const ALLOWED_DAYS = new Set([7, 30, 90, 365]);

export async function GET(request: NextRequest) {
  const { error } = await requireAdmin();
  if (error) return error;

  const rawDays = Number(request.nextUrl.searchParams.get("days") ?? "30");
  const days = ALLOWED_DAYS.has(rawDays) ? rawDays : 30;

  if (!hasServiceRoleKey()) {
    return jsonOk({
      configured: false,
      analytics: aggregateNewsroomEvents([], days),
    });
  }

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  try {
    const supabase = createServiceClient();
    const { data, error: queryError } = await supabase
      .from("newsroom_events")
      .select(
        "id, event_type, path, release_id, release_title, label, target_url, referrer, utm_source, utm_medium, utm_campaign, visitor_id, created_at"
      )
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5000);

    if (queryError) {
      console.error("[pr/newsroom/analytics] query failed", queryError.message);
      return jsonError("Could not load newsroom analytics", 500);
    }

    const rows = (data ?? []) as NewsroomEventRow[];
    return jsonOk({
      configured: true,
      analytics: aggregateNewsroomEvents(rows, days),
    });
  } catch (err) {
    console.error("[pr/newsroom/analytics] unexpected error", err);
    return jsonError("Could not load newsroom analytics", 500);
  }
}
