import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import { NEWSROOM_EVENT_TYPES } from "@/lib/pr/newsroom-tracking";

const trackPayloadSchema = z.object({
  event_type: z.enum(NEWSROOM_EVENT_TYPES),
  path: z.string().trim().min(1).max(300),
  release_id: z.string().trim().max(120).nullable().optional(),
  release_title: z.string().trim().max(240).nullable().optional(),
  label: z.string().trim().max(200).nullable().optional(),
  target_url: z.string().trim().max(500).nullable().optional(),
  referrer: z.string().trim().max(500).nullable().optional(),
  utm_source: z.string().trim().max(120).nullable().optional(),
  utm_medium: z.string().trim().max(120).nullable().optional(),
  utm_campaign: z.string().trim().max(120).nullable().optional(),
  visitor_id: z.string().trim().max(80).nullable().optional(),
});

const BOT_UA_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|linkedinbot|whatsapp|headlesschrome|lighthouse/i;

export async function POST(request: NextRequest) {
  const ua = request.headers.get("user-agent") ?? "";
  if (BOT_UA_RE.test(ua)) {
    return NextResponse.json({ ok: true, skipped: "bot" });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = trackPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid tracking payload" },
      { status: 400 }
    );
  }

  if (!hasServiceRoleKey()) {
    return NextResponse.json({ ok: true, skipped: "no_supabase" });
  }

  const d = parsed.data;
  try {
    const supabase = createServiceClient();
    const { error } = await supabase.from("newsroom_events").insert({
      event_type: d.event_type,
      path: d.path,
      release_id: d.release_id || null,
      release_title: d.release_title || null,
      label: d.label || null,
      target_url: d.target_url || null,
      referrer: d.referrer || null,
      utm_source: d.utm_source || null,
      utm_medium: d.utm_medium || null,
      utm_campaign: d.utm_campaign || null,
      visitor_id: d.visitor_id || null,
    });
    if (error) {
      console.error("[newsroom/track] insert failed", error.message);
      return NextResponse.json({ ok: false }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[newsroom/track] unexpected error", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
