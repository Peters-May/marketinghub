"use client";

import { useEffect, useRef } from "react";
import type { NewsroomEventType } from "@/lib/pr/newsroom-tracking";

const VISITOR_KEY = "pm_nr_vid";

function getOrCreateVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_KEY, generated);
    return generated;
  } catch {
    return "";
  }
}

function readUtmParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      utm_source: params.get("utm_source") || null,
      utm_medium: params.get("utm_medium") || null,
      utm_campaign: params.get("utm_campaign") || null,
    };
  } catch {
    return { utm_source: null, utm_medium: null, utm_campaign: null };
  }
}

function sendEvent(payload: {
  event_type: NewsroomEventType;
  path: string;
  release_id?: string | null;
  release_title?: string | null;
  label?: string | null;
  target_url?: string | null;
}) {
  const utm = readUtmParams();
  const body = JSON.stringify({
    ...payload,
    referrer: typeof document !== "undefined" ? document.referrer || null : null,
    visitor_id: getOrCreateVisitorId() || null,
    ...utm,
  });

  try {
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/newsroom/track", blob)) return;
    }
  } catch {
    // Fall back to fetch
  }

  void fetch("/api/newsroom/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {
    // Ignore tracking failures
  });
}

const VALID_CLICK_TYPES = new Set<NewsroomEventType>([
  "topic_filter",
  "press_office_click",
  "asset_download",
]);

export function NewsroomTracker({
  pageType,
  path,
  releaseId,
  releaseTitle,
  activeTopic,
}: {
  pageType: "page_view" | "release_view";
  path: string;
  releaseId?: string;
  releaseTitle?: string;
  activeTopic?: string;
}) {
  const lastViewKeyRef = useRef<string>("");

  useEffect(() => {
    const viewKey = `${pageType}::${path}::${releaseId ?? ""}::${activeTopic ?? ""}`;
    if (lastViewKeyRef.current === viewKey) return;
    lastViewKeyRef.current = viewKey;

    sendEvent({
      event_type: pageType,
      path,
      release_id: releaseId ?? null,
      release_title: releaseTitle ?? null,
    });

    if (activeTopic) {
      sendEvent({
        event_type: "topic_filter",
        path,
        label: activeTopic,
      });
    }
  }, [pageType, path, releaseId, releaseTitle, activeTopic]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const el = target.closest<HTMLElement>("[data-nr-track]");
      if (!el) return;
      const type = el.dataset.nrTrack as NewsroomEventType | undefined;
      if (!type || !VALID_CLICK_TYPES.has(type)) return;

      const label =
        el.dataset.nrLabel ||
        el.getAttribute("aria-label") ||
        el.textContent?.trim().slice(0, 120) ||
        null;
      const href =
        el instanceof HTMLAnchorElement
          ? el.getAttribute("href")
          : el.dataset.nrUrl || null;

      sendEvent({
        event_type: type,
        path,
        release_id: releaseId ?? null,
        release_title: releaseTitle ?? null,
        label,
        target_url: href,
      });
    }

    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [path, releaseId, releaseTitle]);

  return null;
}
