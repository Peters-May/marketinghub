"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import type {
  NewsroomAnalyticsSummary,
  NewsroomEventType,
} from "@/lib/pr/newsroom-tracking";

const RANGE_OPTIONS = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
  { days: 365, label: "Last 12 months" },
];

const EVENT_TYPE_LABELS: Record<NewsroomEventType, string> = {
  page_view: "Newsroom view",
  release_view: "Release view",
  topic_filter: "Topic filter",
  press_office_click: "Press office",
  asset_download: "Asset download",
};

function formatShortDateTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function NewsroomAnalyticsPanel() {
  const [days, setDays] = useState<number>(30);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean>(true);
  const [data, setData] = useState<NewsroomAnalyticsSummary | null>(null);

  const load = useCallback(async (selectedDays: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/pr/newsroom/analytics?days=${selectedDays}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error("Could not load newsroom analytics.");
      }
      const json = (await res.json()) as {
        configured?: boolean;
        analytics: NewsroomAnalyticsSummary;
      };
      setConfigured(json.configured !== false);
      setData(json.analytics);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load newsroom analytics."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(days);
  }, [days, load]);

  const totals = data?.totals;

  return (
    <div className="surface-card space-y-5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl text-brand">Newsroom tracking</h2>
          <p className="mt-0.5 text-sm text-muted">
            Public visits, release views, topic filters, press office clicks and
            asset downloads.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Tracking date range"
            className="rounded-md border border-brand/15 bg-white px-3 py-1.5 text-sm text-brand"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {RANGE_OPTIONS.map((opt) => (
              <option key={opt.days} value={opt.days}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void load(days)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-brand/15 px-3 py-1.5 text-sm text-brand hover:bg-brand/5 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {!configured ? (
        <p className="rounded-md bg-[#E3E6E9]/50 px-3 py-2 text-sm text-muted">
          Supabase service role is not configured in this environment, so live
          newsroom tracking events are not stored here.
        </p>
      ) : null}

      {error ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-md border border-brand/10 bg-[#F5F7F9] p-3.5">
          <p className="text-xs font-medium text-muted">Total views</p>
          <p className="mt-1 font-display text-2xl text-brand">
            {totals ? totals.total_views.toLocaleString("en-GB") : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {totals
              ? `${totals.page_views} newsroom · ${totals.release_views} releases`
              : "Loading"}
          </p>
        </div>
        <div className="rounded-md border border-brand/10 bg-[#F5F7F9] p-3.5">
          <p className="text-xs font-medium text-muted">Unique visitors</p>
          <p className="mt-1 font-display text-2xl text-brand">
            {totals ? totals.unique_visitors.toLocaleString("en-GB") : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted">Anonymous browser IDs</p>
        </div>
        <div className="rounded-md border border-brand/10 bg-[#F5F7F9] p-3.5">
          <p className="text-xs font-medium text-muted">Topic filters</p>
          <p className="mt-1 font-display text-2xl text-brand">
            {totals ? totals.topic_filters.toLocaleString("en-GB") : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted">Category selections</p>
        </div>
        <div className="rounded-md border border-brand/10 bg-[#F5F7F9] p-3.5">
          <p className="text-xs font-medium text-muted">Press office clicks</p>
          <p className="mt-1 font-display text-2xl text-brand">
            {totals ? totals.press_office_clicks.toLocaleString("en-GB") : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted">Email, phone &amp; copy</p>
        </div>
        <div className="rounded-md border border-brand/10 bg-[#F5F7F9] p-3.5">
          <p className="text-xs font-medium text-muted">Asset downloads</p>
          <p className="mt-1 font-display text-2xl text-brand">
            {totals ? totals.asset_downloads.toLocaleString("en-GB") : "—"}
          </p>
          <p className="mt-0.5 text-xs text-muted">PDFs &amp; media library</p>
        </div>
      </div>

      {data ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-2 lg:col-span-2">
            <h3 className="text-sm font-semibold text-brand">
              Most viewed releases
            </h3>
            {data.top_releases.length ? (
              <div className="overflow-x-auto rounded-md border border-brand/10">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F5F7F9] text-xs text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Release</th>
                      <th className="px-3 py-2 text-right font-medium">Views</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand/10">
                    {data.top_releases.map((r) => (
                      <tr key={r.release_id}>
                        <td className="px-3 py-2">
                          <Link
                            href={`/newsroom/${r.release_id}`}
                            target="_blank"
                            className="text-brand hover:text-[#007DC5] hover:underline"
                          >
                            {r.release_title}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-brand">
                          {r.views}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">
                No release views recorded in this period yet.
              </p>
            )}
          </div>

          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-brand">
                Top referrers &amp; UTMs
              </h3>
              {data.top_referrers.length ? (
                <ul className="mt-2 divide-y divide-brand/10 rounded-md border border-brand/10 text-sm">
                  {data.top_referrers.slice(0, 6).map((ref) => (
                    <li
                      key={ref.source}
                      className="flex items-center justify-between px-3 py-1.5"
                    >
                      <span className="truncate text-brand">{ref.source}</span>
                      <span className="ml-2 font-medium text-muted">
                        {ref.count}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">No visits yet.</p>
              )}
            </div>

            <div>
              <h3 className="text-sm font-semibold text-brand">
                Press office &amp; asset clicks
              </h3>
              {data.top_actions.length ? (
                <ul className="mt-2 divide-y divide-brand/10 rounded-md border border-brand/10 text-sm">
                  {data.top_actions.slice(0, 6).map((act) => (
                    <li
                      key={`${act.event_type}-${act.label}`}
                      className="flex items-center justify-between px-3 py-1.5"
                    >
                      <span className="truncate text-brand">{act.label}</span>
                      <span className="ml-2 font-medium text-muted">
                        {act.count}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-muted">No clicks yet.</p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {data && data.recent_events.length > 0 ? (
        <details className="rounded-md border border-brand/10 bg-[#F5F7F9]/60 p-3">
          <summary className="cursor-pointer text-sm font-medium text-brand">
            Recent activity ({data.recent_events.length})
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pr-3 font-medium">When</th>
                  <th className="py-1 pr-3 font-medium">Event</th>
                  <th className="py-1 pr-3 font-medium">Detail</th>
                  <th className="py-1 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand/10 text-brand">
                {data.recent_events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-muted">
                      {formatShortDateTime(ev.created_at)}
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-3 font-medium">
                      {EVENT_TYPE_LABELS[ev.event_type]}
                    </td>
                    <td className="max-w-xs truncate py-1.5 pr-3">
                      {ev.label || ev.release_title || ev.path}
                    </td>
                    <td className="whitespace-nowrap py-1.5 text-muted">
                      {ev.utm_source || ev.referrer || "Direct"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </div>
  );
}
