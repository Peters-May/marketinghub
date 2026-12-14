"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ContentItem,
  PrCoverage,
  PrCoverageChannel,
  PrCoverageReport,
  PrCoverageReportItem,
} from "@/lib/types";
import { EmptyState } from "@/components/ui/PageHeader";
import { AssetUploadField } from "@/components/content/AssetUploadField";
import { CoverageBookView } from "@/components/pr/CoverageBookView";
import {
  coverageReportSharePath,
} from "@/lib/pr/coverage-report";
import { PR_COVERAGE_CHANNELS } from "@/lib/pr/coverage-channel";
import { matchesSearch } from "@/components/ui/FilterBar";

function metricInput(value: number | null): string {
  return value == null ? "" : String(value);
}

function parseMetric(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

type BuilderMode = "manual" | "release" | "period";

function formatIsoDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function quarterBounds(year: number, quarter: 1 | 2 | 3 | 4): { from: string; to: string; label: string } {
  const startMonth = (quarter - 1) * 3;
  const start = new Date(year, startMonth, 1);
  const end = new Date(year, startMonth + 3, 0);
  return {
    from: formatIsoDay(start),
    to: formatIsoDay(end),
    label: `Q${quarter} ${year}`,
  };
}

function clipDateKey(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export function CoverageReportsPanel({
  coverage,
  releases = [],
  initialReports,
  initialReleaseId = null,
  onConsumedInitialRelease,
  busy,
  onBusy,
  onMessage,
  onRefresh,
}: {
  coverage: PrCoverage[];
  releases?: ContentItem[];
  initialReports: PrCoverageReport[];
  initialReleaseId?: string | null;
  onConsumedInitialRelease?: () => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onMessage: (message: string) => void;
  onRefresh?: () => Promise<void> | void;
}) {
  const [reports, setReports] = useState(initialReports);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialReports[0]?.id ?? null
  );
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [clipSearch, setClipSearch] = useState("");
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const [sharePath, setSharePath] = useState("");
  const [builderMode, setBuilderMode] = useState<BuilderMode>("release");
  const [selectedReleaseIds, setSelectedReleaseIds] = useState<string[]>([]);
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [aiEnrichOnCreate, setAiEnrichOnCreate] = useState(true);

  function applyReleaseSelection(nextIds: string[]) {
    setSelectedReleaseIds(nextIds);
    const idSet = new Set(nextIds);
    const matched = coverage
      .filter((c) => c.content_id && idSet.has(c.content_id))
      .map((c) => c.id);
    setSelectedClipIds(matched);
    if (nextIds.length === 1) {
      const rel = releases.find((r) => r.id === nextIds[0]);
      if (rel) setTitle(`${rel.title} — Media Coverage`);
    } else if (nextIds.length > 1) {
      setTitle(`Peters & May — Multi-release Coverage (${nextIds.length} releases)`);
    }
  }

  function applyPeriodSelection(from: string, to: string, label?: string) {
    setPeriodFrom(from);
    setPeriodTo(to);
    const matched = coverage
      .filter((c) => {
        const day = clipDateKey(c.published_at);
        if (!day) return false;
        if (from && day < from) return false;
        if (to && day > to) return false;
        return true;
      })
      .map((c) => c.id);
    setSelectedClipIds(matched);
    if (label) {
      setTitle(`Peters & May — ${label} Media Coverage`);
    }
  }

  useEffect(() => {
    if (!initialReleaseId) return;
    setBuilderMode("release");
    applyReleaseSelection([initialReleaseId]);
    onConsumedInitialRelease?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReleaseId]);

  const selected = useMemo(
    () => reports.find((r) => r.id === selectedId) ?? null,
    [reports, selectedId]
  );

  const availableClips = useMemo(() => {
    const inReport = new Set(selected?.items.map((i) => i.coverage_id) ?? []);
    return coverage.filter((clip) => {
      if (inReport.has(clip.id)) return false;
      return matchesSearch(clipSearch, [clip.title, clip.outlet, clip.url]);
    });
  }, [coverage, clipSearch, selected]);

  function rememberReport(next: PrCoverageReport) {
    setReports((prev) => {
      const without = prev.filter((r) => r.id !== next.id);
      return [next, ...without];
    });
    setSelectedId(next.id);
    if (next.share_enabled && next.share_token) {
      setSharePath(coverageReportSharePath(next.share_token));
    } else if (selectedId === next.id) {
      // keep existing path when toggling off so copy still works after re-enable
    }
  }

  function enrichResultMessage(data: {
    enriched?: number;
    skipped?: number;
    errors?: string[];
  }): string {
    const enriched = Number(data.enriched ?? 0);
    const skipped = Number(data.skipped ?? 0);
    const errors = Array.isArray(data.errors) ? data.errors : [];
    const parts = [
      `AI filled ${enriched} ${enriched === 1 ? "clip" : "clips"}`,
      skipped > 0 ? `${skipped} skipped` : null,
    ].filter(Boolean);
    if (errors.length > 0) {
      parts.push(`(${errors[0]}${errors.length > 1 ? ` +${errors.length - 1} more` : ""})`);
    }
    return parts.join(" · ");
  }

  async function createReport() {
    const shouldEnrich = aiEnrichOnCreate && selectedClipIds.length > 0;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Untitled coverage book",
          summary,
          coverage_ids: selectedClipIds,
          ai_enrich: shouldEnrich,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not create report");
      rememberReport(data.item as PrCoverageReport);
      setTitle("");
      setSummary("");
      setSelectedClipIds([]);
      if (shouldEnrich) {
        await onRefresh?.();
        onMessage(`Coverage book created. ${enrichResultMessage(data)}`);
      } else {
        onMessage("Coverage book created.");
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not create coverage book");
    } finally {
      onBusy(false);
    }
  }

  async function enrichSelectedReport() {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "enrich_metrics",
          id: selected.id,
          only_missing: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not fill metrics");
      rememberReport(data.item as PrCoverageReport);
      await onRefresh?.();
      onMessage(enrichResultMessage(data));
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not fill metrics");
    } finally {
      onBusy(false);
    }
  }

  async function saveMeta() {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          id: selected.id,
          patch: { title: selected.title, summary: selected.summary },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save report");
      rememberReport(data.item as PrCoverageReport);
      onMessage("Coverage book saved.");
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not save report");
    } finally {
      onBusy(false);
    }
  }

  async function addSelectedClips() {
    if (!selected || selectedClipIds.length === 0) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_items",
          id: selected.id,
          coverage_ids: selectedClipIds,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not add clips");
      rememberReport(data.item as PrCoverageReport);
      setSelectedClipIds([]);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not add clips");
    } finally {
      onBusy(false);
    }
  }

  async function removeItem(coverageId: string) {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "remove_item",
          id: selected.id,
          coverage_id: coverageId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not remove clip");
      rememberReport(data.item as PrCoverageReport);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not remove clip");
    } finally {
      onBusy(false);
    }
  }

  async function moveItem(coverageId: string, direction: -1 | 1) {
    if (!selected) return;
    const ids = selected.items
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((item) => item.coverage_id);
    const index = ids.indexOf(coverageId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ids.length) return;
    const reordered = [...ids];
    const [row] = reordered.splice(index, 1);
    reordered.splice(next, 0, row);
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          id: selected.id,
          coverage_ids: reordered,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not reorder");
      rememberReport(data.item as PrCoverageReport);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not reorder");
    } finally {
      onBusy(false);
    }
  }

  async function refreshItem(coverageId: string) {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "refresh_item",
          id: selected.id,
          coverage_id: coverageId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not refresh clip");
      rememberReport(data.item as PrCoverageReport);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not refresh clip");
    } finally {
      onBusy(false);
    }
  }

  async function updateItem(
    coverageId: string,
    patch: Partial<PrCoverageReportItem>
  ) {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_item",
          id: selected.id,
          coverage_id: coverageId,
          patch,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update clip");
      rememberReport(data.item as PrCoverageReport);
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not update clip");
    } finally {
      onBusy(false);
    }
  }

  async function setShare(enabled: boolean) {
    if (!selected) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_share",
          id: selected.id,
          enabled,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not update share link");
      const path = String(data.path ?? "");
      setSharePath(path);
      setReports((prev) =>
        prev.map((r) =>
          r.id === selected.id
            ? {
                ...r,
                share_enabled: data.share_enabled === true,
                share_token: String(data.share_token ?? r.share_token),
                status:
                  data.share_enabled === true ? "published" : r.status,
              }
            : r
        )
      );
      if (enabled && path) {
        const url = `${window.location.origin}${path}`;
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          window.prompt("Copy this link:", url);
        }
        onMessage("Public coverage book link copied.");
      } else {
        onMessage("Public link turned off.");
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not update share link");
    } finally {
      onBusy(false);
    }
  }

  async function deleteReport(id: string) {
    if (!confirm("Delete this coverage book?")) return;
    onBusy(true);
    try {
      const res = await fetch("/api/pr/coverage-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete report");
      }
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (selectedId === id) {
        setSelectedId(null);
        setSharePath("");
      }
    } catch (e) {
      onMessage(e instanceof Error ? e.message : "Could not delete report");
    } finally {
      onBusy(false);
    }
  }

  function openReport(report: PrCoverageReport) {
    setSelectedId(report.id);
    setSharePath(
      report.share_enabled && report.share_token
        ? coverageReportSharePath(report.share_token)
        : report.share_token
          ? coverageReportSharePath(report.share_token)
          : ""
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="surface-card space-y-3 p-4">
          <h2 className="font-display text-lg text-brand">New coverage book</h2>

          {/* Builder Mode Selector */}
          <div className="flex gap-1 rounded-lg bg-mist/60 p-1 text-xs">
            {(
              [
                ["release", "Press release"],
                ["period", "Time period"],
                ["manual", "Manual"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBuilderMode(mode)}
                className={`flex-1 rounded-md px-2 py-1.5 font-medium transition ${
                  builderMode === mode
                    ? "bg-white text-brand shadow-sm"
                    : "text-muted hover:text-brand"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {builderMode === "release" ? (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-muted">
                Select one or more press releases
              </div>
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-brand/10 p-2">
                {releases.length === 0 ? (
                  <p className="text-xs text-muted">No press releases yet.</p>
                ) : (
                  releases.map((rel) => {
                    const count = coverage.filter(
                      (c) => c.content_id === rel.id
                    ).length;
                    const checked = selectedReleaseIds.includes(rel.id);
                    return (
                      <label
                        key={rel.id}
                        className="flex items-start gap-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedReleaseIds, rel.id]
                              : selectedReleaseIds.filter(
                                  (id) => id !== rel.id
                                );
                            applyReleaseSelection(next);
                          }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 font-medium text-brand">
                            {rel.title}
                          </span>
                          <span className="text-muted">
                            {count} {count === 1 ? "clip" : "clips"}
                          </span>
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          {builderMode === "period" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {(() => {
                  const now = new Date();
                  const y = now.getFullYear();
                  const q = (Math.floor(now.getMonth() / 3) + 1) as
                    | 1
                    | 2
                    | 3
                    | 4;
                  const prevQ = (q === 1 ? 4 : q - 1) as 1 | 2 | 3 | 4;
                  const prevQYear = q === 1 ? y - 1 : y;
                  const presets = [
                    { ...quarterBounds(y, q), btn: "This quarter" },
                    { ...quarterBounds(prevQYear, prevQ), btn: "Last quarter" },
                    { from: `${y}-01-01`, to: `${y}-12-31`, label: `${y}`, btn: `Year ${y}` },
                    { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: `${y - 1}`, btn: `Year ${y - 1}` },
                  ];
                  return presets.map((p) => (
                    <button
                      key={p.btn}
                      type="button"
                      onClick={() => applyPeriodSelection(p.from, p.to, p.label)}
                      className="rounded-md border border-brand/15 bg-white px-2 py-1 text-xs text-brand hover:border-[#007DC5] hover:text-[#007DC5]"
                    >
                      {p.btn}
                    </button>
                  ));
                })()}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs">
                  <span className="text-muted">From</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-xs"
                    value={periodFrom}
                    onChange={(e) =>
                      applyPeriodSelection(e.target.value, periodTo)
                    }
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-muted">To</span>
                  <input
                    type="date"
                    className="mt-1 w-full rounded-md border border-brand/15 px-2 py-1.5 text-xs"
                    value={periodTo}
                    onChange={(e) =>
                      applyPeriodSelection(periodFrom, e.target.value)
                    }
                  />
                </label>
              </div>
            </div>
          ) : null}

          <label className="block text-sm">
            <span className="text-muted">Title</span>
            <input
              className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Campaign or period headline"
            />
          </label>
          <label className="block text-sm">
            <span className="text-muted">Summary</span>
            <textarea
              className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2"
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              <strong className="font-semibold text-brand">
                {selectedClipIds.length}
              </strong>{" "}
              of {coverage.length}{" "}
              {coverage.length === 1 ? "clip" : "clips"} selected
            </span>
            {selectedClipIds.length > 0 ? (
              <button
                type="button"
                onClick={() => setSelectedClipIds([])}
                className="text-accent hover:underline"
              >
                Clear
              </button>
            ) : null}
          </div>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-brand/10 p-2">
            {coverage.length === 0 ? (
              <p className="text-sm text-muted">
                Log coverage clips first, then add them here.
              </p>
            ) : (
              coverage.map((clip) => (
                <label
                  key={clip.id}
                  className="flex items-start gap-2 rounded px-1 py-1 text-sm hover:bg-mist"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selectedClipIds.includes(clip.id)}
                    onChange={(e) => {
                      setSelectedClipIds((prev) =>
                        e.target.checked
                          ? [...prev, clip.id]
                          : prev.filter((id) => id !== clip.id)
                      );
                    }}
                  />
                  <span>
                    <span className="font-medium text-brand">{clip.title}</span>
                    <span className="block text-xs text-muted">
                      {clip.outlet || "No outlet"}
                    </span>
                  </span>
                </label>
              ))
            )}
          </div>
          <label className="flex items-start gap-2 text-xs text-muted">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={aiEnrichOnCreate}
              onChange={(e) => setAiEnrichOnCreate(e.target.checked)}
            />
            <span>
              Fill missing outlet, audience, views and domain authority with AI
              when creating (empty fields only — verify before sharing).
            </span>
          </label>
          <button
            type="button"
            disabled={busy || !title.trim()}
            onClick={() => void createReport()}
            className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"
          >
            {aiEnrichOnCreate && selectedClipIds.length > 0
              ? "Create coverage book + AI stats"
              : "Create coverage book"}
          </button>
        </div>

        <div className="surface-card p-4">
          <h3 className="font-display text-base text-brand">Coverage books</h3>
          <ul className="mt-3 space-y-2">
            {reports.length === 0 ? (
              <EmptyState
                title="No coverage books yet"
                description="Create a book from logged coverage clips in Monitoring."
              />
            ) : (
              reports.map((report) => (
                <li key={report.id}>
                  <button
                    type="button"
                    onClick={() => openReport(report)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm ${
                      selectedId === report.id
                        ? "border-accent bg-mist"
                        : "border-brand/10 hover:bg-mist"
                    }`}
                  >
                    <div className="font-medium text-brand">{report.title}</div>
                    <div className="text-xs text-muted">
                      {report.items.length} clips · {report.status}
                      {report.share_enabled ? " · shared" : ""}
                    </div>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      <div className="space-y-4">
        {!selected ? (
          <EmptyState
            title="Select a coverage book"
            description="Create a coverage book or open one from the list."
          />
        ) : (
          <>
            <div className="surface-card space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-3">
                  <label className="block text-sm">
                    <span className="text-muted">Title</span>
                    <input
                      className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2"
                      value={selected.title}
                      onChange={(e) =>
                        setReports((prev) =>
                          prev.map((r) =>
                            r.id === selected.id
                              ? { ...r, title: e.target.value }
                              : r
                          )
                        )
                      }
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="text-muted">Summary</span>
                    <textarea
                      className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2"
                      rows={2}
                      value={selected.summary}
                      onChange={(e) =>
                        setReports((prev) =>
                          prev.map((r) =>
                            r.id === selected.id
                              ? { ...r, summary: e.target.value }
                              : r
                          )
                        )
                      }
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void saveMeta()}
                    className="rounded-lg bg-brand px-3 py-2 text-sm text-white disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy || selected.items.length === 0}
                    onClick={() => void enrichSelectedReport()}
                    className="rounded-lg border border-brand/20 px-3 py-2 text-sm text-brand hover:bg-mist disabled:opacity-50"
                    title="Fill empty audience, views, domain authority and outlet from each clip URL"
                  >
                    AI fill missing stats
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void setShare(!selected.share_enabled)}
                    className="rounded-lg border border-brand/20 px-3 py-2 text-sm text-brand hover:bg-mist disabled:opacity-50"
                  >
                    {selected.share_enabled
                      ? "Copy / refresh link"
                      : "Enable share link"}
                  </button>
                  {selected.share_enabled ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void setShare(false)}
                      className="rounded-lg border border-brand/20 px-3 py-2 text-sm text-brand hover:bg-mist disabled:opacity-50"
                    >
                      Turn off link
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void deleteReport(selected.id)}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </div>
              {sharePath ? (
                <p className="break-all text-xs text-muted">
                  Public path: {sharePath}
                </p>
              ) : null}
            </div>

            <div className="surface-card space-y-3 p-4">
              <h3 className="font-display text-base text-brand">Add clips</h3>
              <input
                className="w-full rounded-md border border-brand/15 px-3 py-2 text-sm"
                placeholder="Search coverage…"
                value={clipSearch}
                onChange={(e) => setClipSearch(e.target.value)}
              />
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {availableClips.length === 0 ? (
                  <p className="text-sm text-muted">No matching clips to add.</p>
                ) : (
                  availableClips.map((clip) => (
                    <label
                      key={clip.id}
                      className="flex items-start gap-2 rounded px-1 py-1 text-sm hover:bg-mist"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selectedClipIds.includes(clip.id)}
                        onChange={(e) => {
                          setSelectedClipIds((prev) =>
                            e.target.checked
                              ? [...prev, clip.id]
                              : prev.filter((id) => id !== clip.id)
                          );
                        }}
                      />
                      <span>
                        <span className="font-medium text-brand">
                          {clip.title}
                        </span>
                        <span className="block text-xs text-muted">
                          {clip.outlet || "No outlet"}
                        </span>
                      </span>
                    </label>
                  ))
                )}
              </div>
              <button
                type="button"
                disabled={busy || selectedClipIds.length === 0}
                onClick={() => void addSelectedClips()}
                className="rounded-lg bg-mist px-3 py-2 text-sm text-brand disabled:opacity-50"
              >
                Add selected
              </button>
            </div>

            <div className="space-y-3">
              {selected.items
                .slice()
                .sort((a, b) => a.sort_order - b.sort_order)
                .map((item) => (
                  <div key={item.coverage_id} className="surface-card space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="font-medium text-brand">{item.title}</div>
                        <div className="text-xs text-muted">
                          {item.outlet || "No outlet"}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={item.featured === true}
                          onClick={() =>
                            void updateItem(item.coverage_id, {
                              featured: !item.featured,
                            })
                          }
                          className={`rounded border px-2 py-1 text-xs font-medium ${
                            item.featured
                              ? "border-[#007DC5] bg-[#007DC5] text-white"
                              : "border-brand/15 text-brand hover:border-[#007DC5]"
                          }`}
                        >
                          {item.featured ? "Highlighted" : "Highlight"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void moveItem(item.coverage_id, -1)}
                          className="rounded border border-brand/15 px-2 py-1 text-xs"
                        >
                          Up
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void moveItem(item.coverage_id, 1)}
                          className="rounded border border-brand/15 px-2 py-1 text-xs"
                        >
                          Down
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void refreshItem(item.coverage_id)}
                          className="rounded border border-brand/15 px-2 py-1 text-xs"
                        >
                          Refresh from coverage
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void removeItem(item.coverage_id)}
                          className="rounded border border-red-200 px-2 py-1 text-xs text-red-700"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <label className="block text-sm">
                        <span className="text-muted">Channel</span>
                        <select
                          className="mt-1 w-full rounded-md border border-brand/15 px-3 py-2"
                          value={item.channel}
                          onChange={(e) =>
                            void updateItem(item.coverage_id, {
                              channel: e.target.value as PrCoverageChannel,
                            })
                          }
                        >
                          {PR_COVERAGE_CHANNELS.filter(Boolean).map((channel) => (
                            <option key={channel} value={channel}>
                              {channel === "linkedin"
                                ? "LinkedIn"
                                : channel.charAt(0).toUpperCase() +
                                  channel.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            ["audience", "Audience"],
                            ["estimated_views", "Views"],
                            ["domain_authority", "DA"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="block text-sm">
                            <span className="text-muted">{label}</span>
                            <input
                              type="number"
                              min={0}
                              className="mt-1 w-full rounded-md border border-brand/15 px-2 py-2"
                              defaultValue={metricInput(item[key])}
                              onBlur={(e) =>
                                void updateItem(item.coverage_id, {
                                  [key]: parseMetric(e.target.value),
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                    <AssetUploadField
                      label="Screenshot"
                      value={item.screenshot_url}
                      onChange={(url) =>
                        void updateItem(item.coverage_id, {
                          screenshot_url: url,
                        })
                      }
                    />
                  </div>
                ))}
            </div>

            <div className="overflow-hidden rounded-xl border border-brand/10">
              <div className="border-b border-brand/10 bg-mist px-4 py-2 text-xs uppercase tracking-wide text-muted">
                Live preview
              </div>
              <CoverageBookView report={selected} compact />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
