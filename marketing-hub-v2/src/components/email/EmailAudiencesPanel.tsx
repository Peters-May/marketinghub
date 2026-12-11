"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Search } from "lucide-react";
import type { AudienceListOption } from "@/lib/email/audience-list";
import type { AudienceWithCount } from "@/components/email/EmailMarketingHub";
import {
  LIST_KIND_LABELS,
  listKindBadgeClass,
} from "@/components/contacts/ContactListsPanel";
import { EmptyState } from "@/components/ui/PageHeader";
import { RecordDrawer } from "@/components/ui/RecordDrawer";
import { cn } from "@/lib/utils";
import { pollWorkflow } from "@/lib/workflow/poll-client";

type FormState = {
  name: string;
  description: string;
  list_ids: string[];
  country: string;
  tags: string;
  exclude_unsubscribed: boolean;
};

function emptyForm(): FormState {
  return {
    name: "",
    description: "",
    list_ids: [],
    country: "",
    tags: "",
    exclude_unsubscribed: true,
  };
}

function toForm(a: AudienceWithCount): FormState {
  return {
    name: a.name,
    description: a.description,
    list_ids: a.list_ids ?? [],
    country: a.filter?.country ?? "",
    tags: (a.filter?.tags ?? []).join(", "),
    exclude_unsubscribed: a.exclude_unsubscribed !== false,
  };
}

export function EmailAudiencesPanel({
  audiences,
  setAudiences,
  lists,
  setLists,
}: {
  audiences: AudienceWithCount[];
  setAudiences: React.Dispatch<React.SetStateAction<AudienceWithCount[]>>;
  lists: AudienceListOption[];
  setLists: React.Dispatch<React.SetStateAction<AudienceListOption[]>>;
}) {
  const [selected, setSelected] = useState<AudienceWithCount | null>(null);
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [audienceSearch, setAudienceSearch] = useState("");
  const [listQuery, setListQuery] = useState("");
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const filteredAudiences = useMemo(() => {
    const q = audienceSearch.trim().toLowerCase();
    if (!q) return audiences;
    return audiences.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        (a.description ?? "").toLowerCase().includes(q)
    );
  }, [audiences, audienceSearch]);

  const sortedFilteredLists = useMemo(() => {
    const query = listQuery.trim().toLowerCase();
    const selectedSet = new Set(form.list_ids);
    return lists
      .filter((l) => {
        if (!query) return true;
        return selectedSet.has(l.id) || l.name.toLowerCase().includes(query);
      })
      .sort((a, b) => {
        const aSel = selectedSet.has(a.id) ? 0 : 1;
        const bSel = selectedSet.has(b.id) ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return a.name.localeCompare(b.name);
      });
  }, [lists, listQuery, form.list_ids]);

  useEffect(() => {
    if (!open) {
      setPreviewCount(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      void fetch("/api/email/audiences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          list_ids: form.list_ids,
          contact_ids: selected?.contact_ids ?? [],
          exclude_unsubscribed: form.exclude_unsubscribed,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled) return;
          if (data && typeof data.count === "number") {
            setPreviewCount(data.count);
          }
        })
        .catch(() => {
          /* ignore preview errors */
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, form.list_ids, form.exclude_unsubscribed, selected?.contact_ids]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/email/audiences")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.audiences)) setAudiences(data.audiences);
        if (Array.isArray(data.lists)) setLists(data.lists);
      })
      .catch(() => {
        /* keep the lists already on screen */
      });
    return () => {
      cancelled = true;
    };
  }, [setAudiences, setLists]);

  async function syncPortalLists() {
    setSyncing(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/email/audience/sync", { method: "POST" });
      const started = await res.json();
      if (!res.ok) throw new Error(started.error || "Portal sync failed");
      const data = started.runId
        ? await pollWorkflow<{
            skipped?: boolean;
            reason?: string;
            lists?: number;
            error?: string;
          }>("/api/email/audience/sync", started.runId)
        : started;
      if (data.skipped) {
        throw new Error(data.reason || "Portal sync is not configured");
      }
      const refresh = await fetch("/api/email/audiences");
      const next = await refresh.json();
      if (!refresh.ok) throw new Error(next.error || "Could not refresh audiences");
      setAudiences(next.audiences ?? []);
      setLists(next.lists ?? []);
      const count = typeof data.lists === "number" ? data.lists : 0;
      setNotice(
        data.error
          ? `Synced ${count} portal list${count === 1 ? "" : "s"}. ${data.error}`
          : `Synced ${count} portal list${count === 1 ? "" : "s"}.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Portal sync failed");
    } finally {
      setSyncing(false);
    }
  }

  function toggleList(id: string) {
    setForm((f) => ({
      ...f,
      list_ids: f.list_ids.includes(id)
        ? f.list_ids.filter((x) => x !== id)
        : [...f.list_ids, id],
    }));
  }

  async function save() {
    setSaving(true);
    setError("");
    const patch = {
      name: form.name || "Untitled audience",
      description: form.description,
      list_ids: form.list_ids,
      contact_ids: selected?.contact_ids ?? [],
      filter: {
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        country: form.country.trim(),
      },
      exclude_unsubscribed: form.exclude_unsubscribed,
    };
    try {
      if (creating) {
        const res = await fetch("/api/email/audiences", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Create failed");
        setAudiences((prev) => [...prev, data.item].sort((a, b) => a.name.localeCompare(b.name)));
        setSelected(data.item);
        setCreating(false);
        setForm(toForm(data.item));
      } else if (selected) {
        const res = await fetch("/api/email/audiences", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: selected.id,
            patch,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Update failed");
        setAudiences((prev) =>
          prev.map((a) => (a.id === data.item.id ? data.item : a))
        );
        setSelected(data.item);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this audience?")) return;
    await fetch("/api/email/audiences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete", id }),
    });
    setAudiences((prev) => prev.filter((a) => a.id !== id));
    setOpen(false);
    setSelected(null);
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="text-sm text-muted">
          Built from marketing lists. Only contacts with marketing consent are
          counted and sent.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary inline-flex items-center gap-1.5"
            disabled={syncing}
            onClick={() => void syncPortalLists()}
          >
            <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
            {syncing ? "Syncing…" : "Sync portal lists"}
          </button>
          <button
          type="button"
          className="btn-primary inline-flex items-center gap-1.5"
          onClick={() => {
            setCreating(true);
            setSelected(null);
            setForm(emptyForm());
            setOpen(true);
            setError("");
          }}
        >
          <Plus className="h-4 w-4" />
          New audience
        </button>
        </div>
      </div>

      {notice ? (
        <p className="mb-3 rounded-lg border border-border bg-slate-50 px-3 py-2 text-sm text-brand">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}

      {audiences.length > 0 ? (
        <div className="mb-3 relative max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className="input w-full pl-9"
            placeholder="Search audiences…"
            value={audienceSearch}
            onChange={(e) => setAudienceSearch(e.target.value)}
          />
        </div>
      ) : null}

      {filteredAudiences.length === 0 ? (
        <EmptyState
          title={audiences.length === 0 ? "No audiences" : "No matching audiences"}
          description={
            audiences.length === 0
              ? "Link one or more marketing lists, optionally filter by country or tags."
              : "Try a different search term."
          }
        />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-white">
          {filteredAudiences.map((a) => {
            const listCount = a.list_ids?.length ?? 0;
            const tagCount = a.filter?.tags?.length ?? 0;
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50",
                    selected?.id === a.id && "bg-slate-50"
                  )}
                  onClick={() => {
                    setSelected(a);
                    setCreating(false);
                    setForm(toForm(a));
                    setOpen(true);
                    setError("");
                  }}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-brand">{a.name}</div>
                    <div className="mt-0.5 text-xs text-muted">
                      {a.description || "No description"}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] text-muted">
                      <span className="rounded-full bg-mist px-2 py-0.5 text-brand">
                        {listCount} list{listCount === 1 ? "" : "s"}
                      </span>
                      {a.filter?.country ? (
                        <span className="rounded-full border border-border px-2 py-0.5">
                          {a.filter.country}
                        </span>
                      ) : null}
                      {tagCount > 0 ? (
                        <span className="rounded-full border border-border px-2 py-0.5">
                          {tagCount} tag{tagCount === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-brand">
                    {a.recipient_count ?? 0} ready
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <RecordDrawer
        open={open}
        onClose={() => {
          setOpen(false);
          setCreating(false);
        }}
        title={creating ? "New audience" : selected?.name || "Audience"}
      >
        <div className="space-y-4">
          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          ) : null}

          <label className="block text-sm">
            <span className="text-muted">Name</span>
            <input
              className="input mt-1 w-full"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>

          <label className="block text-sm">
            <span className="text-muted">Description</span>
            <textarea
              className="input mt-1 min-h-[60px] w-full"
              value={form.description}
              onChange={(e) =>
                setForm({ ...form, description: e.target.value })
              }
            />
          </label>

          <fieldset>
            <div className="flex items-center justify-between gap-2">
              <legend className="text-sm font-medium text-brand">
                Lists ({form.list_ids.length} selected)
              </legend>
              <Link
                href="/app/contacts?view=lists"
                className="text-xs text-accent underline"
              >
                Manage lists in Contacts
              </Link>
            </div>
            <p className="mt-1 text-xs text-muted">
              Press and mixed lists can be used for pitches. Marketing sends still need an opt-in.
            </p>
            <div className="mt-2 space-y-2">
              {lists.length === 0 ? (
                <p className="text-xs text-muted">
                  No lists yet. Create one in Contacts or PR.
                </p>
              ) : (
                <>
                  <input
                    className="input w-full"
                    value={listQuery}
                    placeholder="Find a list…"
                    onChange={(event) => setListQuery(event.target.value)}
                  />
                  <div className="max-h-52 divide-y divide-brand/5 overflow-y-auto rounded-lg border border-border bg-white">
                    {sortedFilteredLists.map((l) => (
                      <label
                        key={l.id}
                        className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={form.list_ids.includes(l.id)}
                            onChange={() => toggleList(l.id)}
                          />
                          <span className="truncate font-medium text-brand">
                            {l.name}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                              listKindBadgeClass(l.list_kind)
                            )}
                          >
                            {LIST_KIND_LABELS[l.list_kind as keyof typeof LIST_KIND_LABELS] ??
                              l.list_kind}
                          </span>
                          <span className="text-xs text-muted">
                            {l.contact_count}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </>
              )}
            </div>
          </fieldset>

          <label className="block text-sm">
            <span className="text-muted">Country filter (optional)</span>
            <input
              className="input mt-1 w-full"
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              placeholder="e.g. United Kingdom"
            />
          </label>

          <label className="block text-sm">
            <span className="text-muted">Tags filter (comma-separated)</span>
            <input
              className="input mt-1 w-full"
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              placeholder="newsletter, yacht"
            />
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.exclude_unsubscribed}
              onChange={(e) =>
                setForm({ ...form, exclude_unsubscribed: e.target.checked })
              }
            />
            Exclude suppressed / unsubscribed emails
          </label>

          <div className="rounded-lg border border-border bg-slate-50 px-3 py-2 text-xs text-muted">
            {previewLoading ? (
              "Calculating opted-in recipients…"
            ) : (
              <>
                Estimated opted-in recipients from selected lists:{" "}
                <strong className="text-brand">
                  {previewCount ?? selected?.recipient_count ?? 0}
                </strong>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? "Saving…" : "Save"}
            </button>
            {!creating && selected ? (
              <button
                type="button"
                className="btn-secondary text-red-700"
                onClick={() => void remove(selected.id)}
              >
                Delete
              </button>
            ) : null}
          </div>
        </div>
      </RecordDrawer>
    </div>
  );
}
