"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  PrCoverageSentiment,
  PrMonitorMention,
  PrMonitorMentionSource,
  PrMonitorMentionStatus,
  PrMonitorQuery,
  PrMonitorSettings,
} from "@/lib/types";
import { mentionsToCsv } from "@/lib/pr/mentions-csv";
import {
  containsStrictBrandPhrase,
  mentionMatchNote,
  urlSuggestsBrand,
} from "@/lib/pr/mention-match";
import {
  compareMentionsByDate,
  mentionDateKey,
  normalizePublishedAt,
} from "@/lib/pr/mention-normalize";
import { summarizeMentions } from "@/lib/pr/monitor-summary";
import { HighlightedKeywords } from "@/components/pr/HighlightedKeywords";
import { downloadTextFile } from "@/lib/pr/pitch-eml";
import { EmptyState } from "@/components/ui/PageHeader";

type Props = {
  queries: PrMonitorQuery[];
  mentions: PrMonitorMention[];
  settings: PrMonitorSettings;
  newsApiConfigured: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onMessage: (message: string) => void;
  onRefresh: () => Promise<void>;
  onPromoted: () => void;
};

type PanelTab = "inbox" | "settings";
type SortOrder = "newest" | "oldest";

const SENTIMENT_OPTIONS: { value: PrCoverageSentiment; label: string }[] = [
  { value: "", label: "Unset" },
  { value: "positive", label: "Positive" },
  { value: "neutral", label: "Neutral" },
  { value: "negative", label: "Negative" },
];

const UK_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatMentionDate(m: PrMonitorMention): {
  label: string;
  isFallback: boolean;
} {
  const pubIso = normalizePublishedAt(m.published_at);
  if (pubIso) {
    return {
      label: UK_DATE_FORMAT.format(new Date(pubIso)),
      isFallback: false,
    };
  }
  const createdIso = normalizePublishedAt(m.created_at);
  if (createdIso) {
    return {
      label: `Logged ${UK_DATE_FORMAT.format(new Date(createdIso))}`,
      isFallback: true,
    };
  }
  return { label: "Date unknown", isFallback: true };
}

function statusClass(status: PrMonitorMentionStatus) {
  if (status === "promoted") return "bg-emerald-50 text-emerald-800";
  if (status === "dismissed") return "bg-mist/70 text-muted";
  return "bg-brand/10 text-brand";
}

const SOURCE_OPTIONS: { value: PrMonitorMentionSource; label: string }[] = [
  { value: "newsapi", label: "News" },
  { value: "gdelt", label: "Global press" },
  { value: "reddit", label: "Reddit" },
  { value: "bluesky", label: "Bluesky" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
  { value: "x", label: "X / Twitter" },
  { value: "youtube", label: "YouTube" },
  { value: "forum", label: "Forum / Blog" },
  { value: "import", label: "Import" },
  { value: "manual", label: "Manual" },
];

function sourceLabel(source: PrMonitorMention["source"]) {
  return SOURCE_OPTIONS.find((o) => o.value === source)?.label ?? "News";
}

export function MonitoringPanel({
  queries,
  mentions,
  settings,
  newsApiConfigured,
  busy,
  onBusy,
  onMessage,
  onRefresh,
  onPromoted,
}: Props) {
  const [activeTab, setActiveTab] = useState<PanelTab>("inbox");
  const [showAddMention, setShowAddMention] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>("newest");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [queryForm, setQueryForm] = useState({
    name: "",
    keywords: "Peters & May",
    exclusions: "",
    languages: "",
  });
  const [editingQueryId, setEditingQueryId] = useState<string | null>(null);
  const [editQuery, setEditQuery] = useState({
    name: "",
    keywords: "",
    exclusions: "",
    languages: "",
  });
  const [manualForm, setManualForm] = useState({
    title: "",
    url: "",
    outlet: "",
    published_at: "",
    snippet: "",
    sentiment: "" as PrCoverageSentiment,
    source: "manual" as PrMonitorMentionSource,
    country: "",
    language: "",
    query_id: "",
  });
  const [digestEmails, setDigestEmails] = useState(settings.digest_emails);
  useEffect(() => {
    setDigestEmails(settings.digest_emails);
  }, [settings.digest_emails]);

  const [statusFilter, setStatusFilter] = useState<
    PrMonitorMentionStatus | "all"
  >("new");
  const [sentimentFilter, setSentimentFilter] = useState<
    PrCoverageSentiment | "all"
  >("all");
  const [favoriteOnly, setFavoriteOnly] = useState(false);
  const [outletFilter, setOutletFilter] = useState("");
  const [sourceFilter, setSourceFilter] = useState<
    PrMonitorMentionSource | ""
  >("");
  const [queryFilter, setQueryFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [keywordSearch, setKeywordSearch] = useState("");
  const [brandOnly, setBrandOnly] = useState(true);

  const summary = useMemo(() => summarizeMentions(mentions), [mentions]);

  const keywordsByQuery = useMemo(
    () => new Map(queries.map((q) => [q.id, q.keywords])),
    [queries]
  );

  const matchesBrand = (m: PrMonitorMention) => {
    if (m.source === "manual" || m.status === "promoted") return true;
    const kw =
      keywordsByQuery.get(m.query_id) || "Peters & May, Peters and May";
    return (
      containsStrictBrandPhrase(`${m.title} ${m.snippet}`, kw) ||
      urlSuggestsBrand(m.url, kw)
    );
  };

  const unmatchedCount = useMemo(
    () => mentions.filter((m) => !matchesBrand(m)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mentions, keywordsByQuery]
  );

  const historicCount = useMemo(() => {
    // Mirror the shared 7-day first-run lookback used by monitor-fetch.
    const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return mentions.filter((m) => {
      if (m.source === "manual" || m.status === "promoted") return false;
      if (m.status !== "new") return false;
      if (!m.published_at) return true;
      const t = new Date(m.published_at).getTime();
      return !Number.isFinite(t) || t < cutoffMs;
    }).length;
  }, [mentions]);

  const statusCounts = useMemo(() => {
    const counts = { all: mentions.length, new: 0, promoted: 0, dismissed: 0 };
    for (const m of mentions) {
      counts[m.status] += 1;
    }
    return counts;
  }, [mentions]);

  const outlets = useMemo(() => {
    const set = new Set(
      mentions.map((m) => m.outlet.trim()).filter(Boolean)
    );
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [mentions]);

  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (sentimentFilter !== "all") count += 1;
    if (outletFilter) count += 1;
    if (sourceFilter) count += 1;
    if (queryFilter) count += 1;
    if (dateFrom) count += 1;
    if (dateTo) count += 1;
    if (favoriteOnly) count += 1;
    return count;
  }, [
    sentimentFilter,
    outletFilter,
    sourceFilter,
    queryFilter,
    dateFrom,
    dateTo,
    favoriteOnly,
  ]);

  const filtered = useMemo(() => {
    const q = keywordSearch.trim().toLowerCase();
    return mentions
      .filter((m) => {
        if (brandOnly && !matchesBrand(m)) return false;
        if (statusFilter !== "all" && m.status !== statusFilter) return false;
        if (sentimentFilter !== "all" && m.sentiment !== sentimentFilter) {
          return false;
        }
        if (favoriteOnly && !m.favorite) return false;
        if (outletFilter && m.outlet !== outletFilter) return false;
        if (sourceFilter && m.source !== sourceFilter) return false;
        if (queryFilter && m.query_id !== queryFilter) return false;
        if (dateFrom || dateTo) {
          const day = mentionDateKey(m);
          if (!day) return false;
          if (dateFrom && day < dateFrom) return false;
          if (dateTo && day > dateTo) return false;
        }
        if (q) {
          const hay = `${m.title} ${m.snippet} ${m.outlet}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => compareMentionsByDate(a, b, sortOrder));
  }, [
    mentions,
    statusFilter,
    sentimentFilter,
    favoriteOnly,
    outletFilter,
    sourceFilter,
    queryFilter,
    dateFrom,
    dateTo,
    keywordSearch,
    sortOrder,
    brandOnly,
    keywordsByQuery,
  ]);

  // Keep selection in sync with visible mentions
  useEffect(() => {
    const visibleIds = new Set(filtered.map((m) => m.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [filtered]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((m) => selectedIds.has(m.id));

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((m) => m.id)));
    }
  }

  function clearFilters() {
    setSentimentFilter("all");
    setOutletFilter("");
    setSourceFilter("");
    setQueryFilter("");
    setDateFrom("");
    setDateTo("");
    setFavoriteOnly(false);
    setKeywordSearch("");
  }

  async function createQuery() {
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create_query", ...queryForm }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the search");
      setQueryForm({
        name: "",
        keywords: "Peters & May",
        exclusions: "",
        languages: "",
      });
      await onRefresh();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not save the search");
    } finally {
      onBusy(false);
    }
  }

  async function runQuery(id: string) {
    onBusy(true);
    onMessage("");
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_query", id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Run failed");
      await onRefresh();
      if (data.added === 0) {
        onMessage(
          "No new mentions — nothing matched the keywords in this window, or they are already in the inbox."
        );
      } else {
        onMessage(
          `Found ${data.added} new ${data.added === 1 ? "mention" : "mentions"}.`
        );
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Run failed");
    } finally {
      onBusy(false);
    }
  }

  async function runAllActiveQueries() {
    const active = queries.filter((q) => q.active);
    if (active.length === 0) {
      onMessage("No active queries to run. Add or activate a query first.");
      return;
    }
    onBusy(true);
    onMessage("");
    try {
      let totalAdded = 0;
      for (const q of active) {
        const res = await fetch("/api/pr/monitor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "run_query", id: q.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Run failed for ${q.name}`);
        }
        totalAdded += Number(data.added ?? 0);
      }
      await onRefresh();
      if (totalAdded === 0) {
        onMessage(
          "No new mentions — nothing matched the active queries in this window, or they are already in the inbox."
        );
      } else {
        onMessage(
          `Found ${totalAdded} new ${totalAdded === 1 ? "mention" : "mentions"} across ${active.length} ${active.length === 1 ? "query" : "queries"}.`
        );
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Run failed");
    } finally {
      onBusy(false);
    }
  }

  async function toggleActive(query: PrMonitorQuery) {
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_query",
          id: query.id,
          patch: { active: !query.active },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not update query");
      }
      await onRefresh();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not update query");
    } finally {
      onBusy(false);
    }
  }

  async function deleteQuery(id: string) {
    if (!window.confirm("Delete this monitoring query?")) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_query", id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete query");
      }
      await onRefresh();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not delete query");
    } finally {
      onBusy(false);
    }
  }

  async function saveEditQuery() {
    if (!editingQueryId) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_query",
          id: editingQueryId,
          patch: editQuery,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not save query");
      }
      setEditingQueryId(null);
      await onRefresh();
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not save query");
    } finally {
      onBusy(false);
    }
  }

  async function promoteMention(id: string, sentiment: PrCoverageSentiment) {
    const res = await fetch("/api/pr/monitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "promote_mention", id, sentiment }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      onMessage(data.error || "Could not log that mention as coverage");
      return;
    }
    await onRefresh();
    onPromoted();
  }

  async function dismissMention(id: string) {
    const res = await fetch("/api/pr/monitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss_mention", id }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      onMessage(data.error || "Could not dismiss that mention");
      return;
    }
    await onRefresh();
  }

  async function bulkPromoteSelected() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    onBusy(true);
    onMessage("");
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk_promote", ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not promote selected mentions");
      }
      setSelectedIds(new Set());
      await onRefresh();
      onPromoted();
      const count = Number(data.promoted ?? 0);
      onMessage(
        `Promoted ${count} ${count === 1 ? "mention" : "mentions"} to coverage.`
      );
    } catch (e) {
      onMessage(
        e instanceof Error ? e.message : "Could not promote selected mentions"
      );
    } finally {
      onBusy(false);
    }
  }

  async function bulkDismissSelected() {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    onBusy(true);
    onMessage("");
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bulk_dismiss", ids }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not dismiss selected mentions");
      }
      setSelectedIds(new Set());
      await onRefresh();
      const count = Number(data.updated ?? 0);
      onMessage(
        `Dismissed ${count} ${count === 1 ? "mention" : "mentions"}.`
      );
    } catch (e) {
      onMessage(
        e instanceof Error ? e.message : "Could not dismiss selected mentions"
      );
    } finally {
      onBusy(false);
    }
  }

  async function purgeUnmatched() {
    if (
      !confirm(
        "Remove fetched mentions that do not contain the full brand name? Promoted and manually logged clips are kept."
      )
    ) {
      return;
    }
    onBusy(true);
    onMessage("");
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "purge_unmatched_mentions" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not clean up mentions");
      await onRefresh();
      onMessage(
        `Removed ${data.removed} ${data.removed === 1 ? "mention" : "mentions"} that did not match the brand name. Run the queries again to fetch fresh results.`
      );
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not clean up mentions");
    } finally {
      onBusy(false);
    }
  }

  async function purgeOldMentions() {
    if (
      !confirm(
        "Remove fetched new mentions older than 7 days? Promoted and manually logged clips are kept."
      )
    ) {
      return;
    }
    onBusy(true);
    onMessage("");
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "purge_old_mentions" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not clean up mentions");
      await onRefresh();
      onMessage(
        `Removed ${data.removed} historic ${data.removed === 1 ? "mention" : "mentions"} older than 7 days.`
      );
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not clean up mentions");
    } finally {
      onBusy(false);
    }
  }

  async function patchMention(
    id: string,
    patch: Partial<{
      sentiment: PrCoverageSentiment;
      favorite: boolean;
    }>
  ) {
    const res = await fetch("/api/pr/monitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_mention", id, patch }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      onMessage(data.error || "Could not update mention");
      return;
    }
    await onRefresh();
  }

  async function addMention() {
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_mention",
          ...manualForm,
          published_at: manualForm.published_at || null,
          query_id: manualForm.query_id || queries[0]?.id || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not add mention");
      setManualForm({
        title: "",
        url: "",
        outlet: "",
        published_at: "",
        snippet: "",
        sentiment: "",
        source: "manual",
        country: "",
        language: "",
        query_id: "",
      });
      setShowAddMention(false);
      await onRefresh();
      onMessage("Mention added.");
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not add mention");
    } finally {
      onBusy(false);
    }
  }

  async function saveDigest() {
    onBusy(true);
    try {
      const res = await fetch("/api/pr/monitor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_settings",
          patch: { digest_emails: digestEmails },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save settings");
      await onRefresh();
      onMessage("Digest recipients saved.");
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not save settings");
    } finally {
      onBusy(false);
    }
  }

  function exportFiltered() {
    const day = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `mentions-${day}.csv`,
      `\uFEFF${mentionsToCsv(filtered, queries)}`,
      "text/csv;charset=utf-8"
    );
  }

  const activeQueryCount = queries.filter((q) => q.active).length;

  return (
    <div className="space-y-5">
      {/* Compact summary strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Total mentions", value: summary.total },
          { label: "New mentions", value: summary.newCount },
          { label: "Promoted", value: summary.promotedCount },
          {
            label: "Positive / negative",
            value: `${summary.bySentiment.positive} / ${summary.bySentiment.negative}`,
          },
        ].map((stat) => (
          <div key={stat.label} className="surface-card px-4 py-3">
            <div className="text-xs uppercase tracking-wide text-muted">
              {stat.label}
            </div>
            <div className="mt-1 font-display text-xl text-brand">
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {summary.topOutlets.length > 0 ? (
        <p className="text-xs text-muted">
          Top outlets:{" "}
          {summary.topOutlets
            .map((o) => `${o.outlet} (${o.count})`)
            .join(" · ")}
        </p>
      ) : null}

      {/* Top navigation tabs & quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand/10 pb-3">
        <div className="flex items-center gap-1 rounded-lg bg-mist/60 p-1">
          <button
            type="button"
            onClick={() => setActiveTab("inbox")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === "inbox"
                ? "bg-white text-brand shadow-sm"
                : "text-muted hover:text-brand"
            }`}
          >
            Mentions
            <span className="ml-1.5 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">
              {statusCounts.new}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
              activeTab === "settings"
                ? "bg-white text-brand shadow-sm"
                : "text-muted hover:text-brand"
            }`}
          >
            Queries &amp; settings
            <span className="ml-1.5 rounded-full bg-brand/10 px-1.5 py-0.5 text-xs text-brand">
              {activeQueryCount}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy || activeQueryCount === 0}
            onClick={() => void runAllActiveQueries()}
            className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50"
          >
            Run active queries
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("inbox");
              setShowAddMention((v) => !v);
            }}
            className="rounded-lg border border-brand/15 bg-white px-3 py-1.5 text-sm text-brand hover:bg-mist/40"
          >
            {showAddMention ? "Close form" : "Add mention"}
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={exportFiltered}
            className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>
      </div>

      {activeTab === "inbox" ? (
        <div className="space-y-4">
          {unmatchedCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
              <span>
                {unmatchedCount} fetched{" "}
                {unmatchedCount === 1 ? "mention does" : "mentions do"} not
                contain &ldquo;Peters &amp; May&rdquo;
                {brandOnly ? " and are hidden." : "."}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBrandOnly((v) => !v)}
                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-950 hover:bg-amber-50"
                >
                  {brandOnly ? "Show all" : "Hide non-P&M"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void purgeUnmatched()}
                  className="rounded-md bg-brand px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                >
                  Remove permanently
                </button>
              </div>
            </div>
          ) : null}

          {historicCount > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brand/15 bg-mist/50 px-3 py-2 text-xs text-brand">
              <span>
                {historicCount} fetched{" "}
                {historicCount === 1 ? "mention is" : "mentions are"} older than
                7 days. Monitoring now only pulls the last week.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void purgeOldMentions()}
                className="rounded-md bg-brand px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
              >
                Remove historic
              </button>
            </div>
          ) : null}

          {/* Collapsible manual mention form */}
          {showAddMention ? (
            <div className="surface-card space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base text-brand">
                  Add mention manually
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddMention(false)}
                  className="text-xs text-muted hover:text-brand"
                >
                  Close
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ["title", "Title *"],
                    ["url", "URL"],
                    ["outlet", "Outlet"],
                    ["published_at", "Published date"],
                    ["country", "Country"],
                    ["language", "Language"],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block text-sm">
                    <span className="text-xs text-muted">{label}</span>
                    <input
                      type={key === "published_at" ? "date" : "text"}
                      className="mt-1 w-full rounded-md border border-brand/15 px-3 py-1.5 text-sm"
                      value={manualForm[key]}
                      onChange={(e) =>
                        setManualForm((f) => ({ ...f, [key]: e.target.value }))
                      }
                    />
                  </label>
                ))}
                <label className="block text-sm">
                  <span className="text-xs text-muted">Channel</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-3 py-1.5 text-sm"
                    value={manualForm.source}
                    onChange={(e) =>
                      setManualForm((f) => ({
                        ...f,
                        source: e.target.value as PrMonitorMentionSource,
                      }))
                    }
                  >
                    {SOURCE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="text-xs text-muted">Sentiment</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-3 py-1.5 text-sm"
                    value={manualForm.sentiment}
                    onChange={(e) =>
                      setManualForm((f) => ({
                        ...f,
                        sentiment: e.target.value as PrCoverageSentiment,
                      }))
                    }
                  >
                    {SENTIMENT_OPTIONS.map((o) => (
                      <option key={o.value || "unset"} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="text-xs text-muted">Snippet</span>
                  <textarea
                    rows={2}
                    className="mt-1 w-full rounded-md border border-brand/15 px-3 py-1.5 text-sm"
                    value={manualForm.snippet}
                    onChange={(e) =>
                      setManualForm((f) => ({ ...f, snippet: e.target.value }))
                    }
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddMention(false)}
                  className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !manualForm.title.trim()}
                  onClick={() => void addMention()}
                  className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50"
                >
                  Add mention
                </button>
              </div>
            </div>
          ) : null}

          {/* Compact filter toolbar */}
          <div className="surface-card space-y-3 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["new", "New", statusCounts.new],
                    ["all", "All", statusCounts.all],
                    ["promoted", "Promoted", statusCounts.promoted],
                    ["dismissed", "Dismissed", statusCounts.dismissed],
                  ] as const
                ).map(([value, label, count]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setStatusFilter(value)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      statusFilter === value
                        ? "bg-brand text-white"
                        : "bg-mist/70 text-brand hover:bg-mist"
                    }`}
                  >
                    {label}{" "}
                    <span
                      className={
                        statusFilter === value ? "text-white/80" : "text-muted"
                      }
                    >
                      {count}
                    </span>
                  </button>
                ))}
              </div>

              <input
                className="min-w-[200px] flex-1 rounded-md border border-brand/15 px-3 py-1.5 text-sm"
                aria-label="Search mentions"
                value={keywordSearch}
                onChange={(e) => setKeywordSearch(e.target.value)}
                placeholder="Search title, snippet or outlet…"
              />

              <select
                aria-label="Sort mentions by date"
                className="rounded-md border border-brand/15 bg-white px-2.5 py-1.5 text-sm text-brand"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>

              <button
                type="button"
                onClick={() => setShowMoreFilters((v) => !v)}
                className={`rounded-md border px-2.5 py-1.5 text-sm ${
                  showMoreFilters || activeAdvancedFilterCount > 0
                    ? "border-accent/40 bg-accent/5 text-brand"
                    : "border-brand/15 bg-white text-muted hover:text-brand"
                }`}
              >
                Filters
                {activeAdvancedFilterCount > 0 ? (
                  <span className="ml-1.5 rounded-full bg-accent px-1.5 py-0.5 text-[11px] text-white">
                    {activeAdvancedFilterCount}
                  </span>
                ) : null}
              </button>

              {activeAdvancedFilterCount > 0 || keywordSearch ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs text-accent hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>

            {showMoreFilters ? (
              <div className="grid gap-2 border-t border-brand/10 pt-3 sm:grid-cols-2 lg:grid-cols-7">
                <label className="text-xs">
                  <span className="text-muted">Channel</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={sourceFilter}
                    onChange={(e) =>
                      setSourceFilter(
                        e.target.value as PrMonitorMentionSource | ""
                      )
                    }
                  >
                    <option value="">All</option>
                    {SOURCE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  <span className="text-muted">Sentiment</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={sentimentFilter}
                    onChange={(e) =>
                      setSentimentFilter(
                        e.target.value as PrCoverageSentiment | "all"
                      )
                    }
                  >
                    <option value="all">All</option>
                    {SENTIMENT_OPTIONS.map((o) => (
                      <option key={o.value || "unset"} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  <span className="text-muted">Outlet</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={outletFilter}
                    onChange={(e) => setOutletFilter(e.target.value)}
                  >
                    <option value="">All</option>
                    {outlets.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  <span className="text-muted">Query</span>
                  <select
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={queryFilter}
                    onChange={(e) => setQueryFilter(e.target.value)}
                  >
                    <option value="">All</option>
                    {queries.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  <span className="text-muted">From</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                  />
                </label>
                <label className="text-xs">
                  <span className="text-muted">To</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-sm"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                  />
                </label>
                <label className="flex items-end gap-2 pb-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={favoriteOnly}
                    onChange={(e) => setFavoriteOnly(e.target.checked)}
                  />
                  <span className="text-brand">Favourites only</span>
                </label>
              </div>
            ) : null}
          </div>

          {/* Selection / bulk action bar */}
          {filtered.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <label className="flex items-center gap-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  aria-label="Select all visible mentions"
                />
                <span>
                  Showing {filtered.length}{" "}
                  {filtered.length === 1 ? "mention" : "mentions"} ·{" "}
                  {sortOrder === "newest" ? "Newest first" : "Oldest first"}
                </span>
              </label>

              {selectedIds.size > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand/15 bg-mist/50 px-3 py-1.5">
                  <span className="text-xs font-medium text-brand">
                    {selectedIds.size} selected
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void bulkPromoteSelected()}
                    className="rounded-md bg-brand px-2.5 py-1 text-xs text-white disabled:opacity-50"
                  >
                    Promote selected
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void bulkDismissSelected()}
                    className="rounded-md bg-white px-2.5 py-1 text-xs text-brand border border-brand/15 disabled:opacity-50"
                  >
                    Dismiss selected
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-xs text-muted hover:text-brand"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <span className="text-xs text-muted">
                  Highlighted text marks the matched keyword.
                </span>
              )}
            </div>
          ) : null}

          {/* Mentions list */}
          {filtered.length === 0 ? (
            <EmptyState
              title="No mentions match"
              description="Adjust filters, run your active queries, or add a mention manually."
            />
          ) : (
            <ul className="space-y-3">
              {filtered.map((m) => {
                const keywords =
                  queries.find((q) => q.id === m.query_id)?.keywords ?? "";
                const matchNote = mentionMatchNote(
                  keywords,
                  m.title,
                  m.snippet
                );
                const dateInfo = formatMentionDate(m);
                const isSelected = selectedIds.has(m.id);
                const sentimentBar =
                  m.sentiment === "positive"
                    ? "bg-emerald-500"
                    : m.sentiment === "negative"
                      ? "bg-red-500"
                      : m.sentiment === "neutral"
                        ? "bg-slate-400"
                        : "bg-brand/20";

                return (
                  <li
                    key={m.id}
                    className={`surface-card relative overflow-hidden transition ${
                      isSelected ? "ring-1 ring-accent" : ""
                    }`}
                  >
                    <div
                      className={`absolute inset-y-0 left-0 w-1 ${sentimentBar}`}
                      aria-hidden
                    />
                    <div className="flex items-start gap-3 p-4 pl-5">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(m.id)}
                        aria-label={`Select ${m.title}`}
                        className="mt-1 shrink-0"
                      />

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                          {m.outlet ? (
                            <span className="font-medium text-brand">
                              {m.outlet}
                            </span>
                          ) : (
                            <span className="font-medium text-brand">
                              {sourceLabel(m.source)}
                            </span>
                          )}
                          <span aria-hidden>·</span>
                          <span>{dateInfo.label}</span>
                          {m.country ? (
                            <>
                              <span aria-hidden>·</span>
                              <span>{m.country}</span>
                            </>
                          ) : null}
                          <span aria-hidden>·</span>
                          <span>{sourceLabel(m.source)}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${statusClass(m.status)}`}
                          >
                            {m.status}
                          </span>
                          {m.favorite ? (
                            <span className="text-[11px] font-medium text-accent">
                              Favourite
                            </span>
                          ) : null}
                        </div>

                        {m.url ? (
                          <a
                            href={m.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block text-base font-medium text-accent hover:underline"
                          >
                            <HighlightedKeywords
                              text={m.title}
                              keywords={keywords}
                            />
                          </a>
                        ) : (
                          <div className="text-base font-medium text-brand">
                            <HighlightedKeywords
                              text={m.title}
                              keywords={keywords}
                            />
                          </div>
                        )}

                        {m.snippet ? (
                          <p className="line-clamp-3 text-sm leading-relaxed text-muted">
                            <HighlightedKeywords
                              text={m.snippet}
                              keywords={keywords}
                            />
                          </p>
                        ) : null}

                        {matchNote ? (
                          <p className="text-xs text-brand/80">{matchNote}</p>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-2">
                        <select
                          className="rounded-md border border-brand/15 bg-white px-2 py-1 text-xs text-brand"
                          aria-label="Mention sentiment"
                          value={m.sentiment}
                          onChange={(e) =>
                            void patchMention(m.id, {
                              sentiment: e.target.value as PrCoverageSentiment,
                            })
                          }
                        >
                          {SENTIMENT_OPTIONS.map((o) => (
                            <option key={o.value || "unset"} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {m.status === "new" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void promoteMention(m.id, m.sentiment)
                              }
                              className="rounded-md bg-brand px-2.5 py-1 text-xs text-white disabled:opacity-50"
                            >
                              Promote
                            </button>
                          ) : null}
                          {m.status === "new" ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void dismissMention(m.id)}
                              className="rounded-md bg-mist px-2.5 py-1 text-xs text-brand disabled:opacity-50"
                            >
                              Dismiss
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void patchMention(m.id, {
                                favorite: !m.favorite,
                              })
                            }
                            className="rounded-md border border-brand/15 bg-white px-2.5 py-1 text-xs text-brand hover:bg-mist/40 disabled:opacity-50"
                          >
                            {m.favorite ? "Unfavourite" : "Favourite"}
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        /* Queries & settings tab */
        <div className="space-y-6">
          <p className="rounded-lg border border-brand/10 bg-mist/40 px-3 py-2 text-xs text-muted">
            Automatic pulls run against Google News RSS, GDELT global press,
            Reddit, and Bluesky
            {newsApiConfigured ? ", plus NewsAPI" : ""}. Use{" "}
            <strong className="font-medium text-brand">Add mention</strong> for
            closed networks (LinkedIn, Instagram, Facebook, X), or log clips
            directly under{" "}
            <strong className="font-medium text-brand">Logged coverage</strong>{" "}
            below. Promote Mentions to keep a canonical clip list for coverage
            books.
          </p>

          {/* Existing queries */}
          <div className="space-y-2">
            <h2 className="font-display text-base text-brand">
              Saved queries ({queries.length})
            </h2>
            {queries.length === 0 ? (
              <EmptyState
                title="No queries yet"
                description="Create a monitoring query below to start fetching mentions."
              />
            ) : (
              <ul className="space-y-2">
                {queries.map((q) => (
                  <li key={q.id} className="surface-card space-y-3 p-4">
                    {editingQueryId === q.id ? (
                      <div className="space-y-2">
                        <label className="block text-sm">
                          <span className="text-muted">Query name</span>
                          <span className="block text-xs text-muted">
                            A label for this search. It is not used for
                            matching.
                          </span>
                          <input
                            className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                            value={editQuery.name}
                            onChange={(e) =>
                              setEditQuery((f) => ({
                                ...f,
                                name: e.target.value,
                              }))
                            }
                            aria-label="Edit query name"
                          />
                        </label>
                        <label className="block text-sm">
                          <span className="text-muted">Keywords</span>
                          <span className="block text-xs text-muted">
                            Phrases to search for, separated by commas. Articles
                            must contain the full phrase. &quot;&amp;&quot; and
                            &quot;and&quot; are treated the same.
                          </span>
                          <textarea
                            className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                            value={editQuery.keywords}
                            onChange={(e) =>
                              setEditQuery((f) => ({
                                ...f,
                                keywords: e.target.value,
                              }))
                            }
                            aria-label="Edit keywords"
                          />
                        </label>
                        <label className="block text-sm">
                          <span className="text-muted">Exclusions</span>
                          <span className="block text-xs text-muted">
                            Optional. Articles containing any of these words are
                            ignored.
                          </span>
                          <textarea
                            className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                            value={editQuery.exclusions}
                            onChange={(e) =>
                              setEditQuery((f) => ({
                                ...f,
                                exclusions: e.target.value,
                              }))
                            }
                            aria-label="Edit exclusions"
                          />
                        </label>
                        <label className="block text-sm">
                          <span className="text-muted">Languages</span>
                          <span className="block text-xs text-muted">
                            Optional. A two-letter code such as en. Leave blank
                            for all languages.
                          </span>
                          <input
                            className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                            value={editQuery.languages}
                            onChange={(e) =>
                              setEditQuery((f) => ({
                                ...f,
                                languages: e.target.value,
                              }))
                            }
                            aria-label="Edit languages"
                          />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveEditQuery()}
                            className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingQueryId(null)}
                            className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="font-medium text-brand">
                            {q.name}
                            {!q.active ? (
                              <span className="ml-2 text-xs font-normal text-muted">
                                (paused)
                              </span>
                            ) : null}
                          </div>
                          <div className="text-xs text-muted">{q.keywords}</div>
                          {q.last_run_at ? (
                            <div className="text-xs text-muted">
                              Last run{" "}
                              {q.last_run_at.slice(0, 16).replace("T", " ")}
                            </div>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void runQuery(q.id)}
                            className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white disabled:opacity-50"
                          >
                            Run now
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleActive(q)}
                            className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand disabled:opacity-50"
                          >
                            {q.active ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQueryId(q.id);
                              setEditQuery({
                                name: q.name,
                                keywords: q.keywords,
                                exclusions: q.exclusions,
                                languages: q.languages || "",
                              });
                            }}
                            className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteQuery(q.id)}
                            className="rounded-lg bg-mist px-3 py-1.5 text-sm text-brand disabled:opacity-50"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="surface-card space-y-3 p-4">
              <h2 className="font-display text-base text-brand">New query</h2>
              <label className="block text-sm">
                <span className="text-muted">Query name</span>
                <input
                  className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                  aria-label="Search name"
                  placeholder="e.g. Peters & May brand"
                  value={queryForm.name}
                  onChange={(e) =>
                    setQueryForm((f) => ({ ...f, name: e.target.value }))
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted">Keywords</span>
                <span className="block text-xs text-muted">
                  Phrases to search for, separated by commas. Articles must
                  contain the full phrase. &quot;&amp;&quot; and &quot;and&quot;
                  are treated the same.
                </span>
                <textarea
                  className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                  aria-label="Keywords"
                  placeholder="Peters & May, Peters and May"
                  value={queryForm.keywords}
                  onChange={(e) =>
                    setQueryForm((f) => ({ ...f, keywords: e.target.value }))
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted">Exclusions</span>
                <span className="block text-xs text-muted">
                  Optional. Articles containing any of these words are ignored.
                </span>
                <textarea
                  className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                  aria-label="Exclusions"
                  placeholder="e.g. vacancy, job"
                  value={queryForm.exclusions}
                  onChange={(e) =>
                    setQueryForm((f) => ({ ...f, exclusions: e.target.value }))
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="text-muted">Languages</span>
                <span className="block text-xs text-muted">
                  Optional. A two-letter code such as en. Leave blank for all
                  languages.
                </span>
                <input
                  className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                  aria-label="Languages"
                  placeholder="e.g. en"
                  value={queryForm.languages}
                  onChange={(e) =>
                    setQueryForm((f) => ({ ...f, languages: e.target.value }))
                  }
                />
              </label>
              <button
                type="button"
                disabled={busy || !queryForm.name.trim()}
                onClick={() => void createQuery()}
                className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"
              >
                Save query
              </button>
            </div>

            <div className="space-y-4">
              <div className="surface-card space-y-3 p-4">
                <h2 className="font-display text-base text-brand">
                  Digest settings
                </h2>
                <p className="text-xs text-muted">
                  Daily cron emails these addresses when new mentions are found.
                </p>
                <input
                  className="w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                  aria-label="Digest emails"
                  placeholder="marketing@petersandmay.com, …"
                  value={digestEmails}
                  onChange={(e) => setDigestEmails(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveDigest()}
                  className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"
                >
                  Save recipients
                </button>
              </div>

              <div className="surface-card space-y-3 p-4">
                <h2 className="font-display text-base text-brand">
                  Inbox cleanup
                </h2>
                <p className="text-xs text-muted">
                  Remove fetched mentions that do not contain the full brand
                  name, or clear new mentions older than 7 days. Promoted and
                  manually logged clips are kept.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void purgeUnmatched()}
                    className="rounded-lg border border-brand/15 px-3 py-1.5 text-sm text-brand hover:bg-mist/40 disabled:opacity-50"
                  >
                    Remove mentions without the brand name
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void purgeOldMentions()}
                    className="rounded-lg border border-brand/15 px-3 py-1.5 text-sm text-brand hover:bg-mist/40 disabled:opacity-50"
                  >
                    Remove historic (older than 7 days)
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
