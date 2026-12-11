"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pencil, Plus, Search, Trash2, UserMinus, UserPlus } from "lucide-react";
import type { Contact, EmailListKind, MediaList } from "@/lib/types";
import { matchesSearch } from "@/components/ui/FilterBar";
import { EmptyState } from "@/components/ui/PageHeader";
import { RecordDrawer } from "@/components/ui/RecordDrawer";
import { cn } from "@/lib/utils";

export type CreateListInput = {
  name: string;
  description: string;
  list_kind: EmailListKind;
  contact_ids: string[];
};

export type UpdateListPatch = Partial<
  Pick<MediaList, "name" | "description" | "list_kind" | "contact_ids">
>;

export const LIST_KIND_LABELS: Record<EmailListKind, string> = {
  press: "Press",
  marketing: "Marketing",
  mixed: "Mixed",
};

const LIST_KIND_OPTIONS: Array<{
  id: EmailListKind;
  label: string;
  hint: string;
}> = [
  { id: "press", label: "Press", hint: "Media lists & PR pitches" },
  { id: "marketing", label: "Marketing", hint: "Email campaigns (opt-in)" },
  { id: "mixed", label: "Mixed", hint: "Both PR & marketing" },
];

export function listKindBadgeClass(kind: string) {
  switch (kind) {
    case "press":
      return "border-brand/15 bg-brand/5 text-brand";
    case "marketing":
      return "border-accent/25 bg-accent-soft text-brand";
    case "mixed":
      return "border-amber-200 bg-amber-50 text-amber-900";
    default:
      return "border-border bg-slate-50 text-muted";
  }
}

export function ListFormDrawer({
  open,
  mode,
  initialList,
  initialContactIds,
  defaultListKind = "press",
  contacts,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  initialList?: MediaList | null;
  initialContactIds?: string[];
  defaultListKind?: EmailListKind;
  contacts?: Contact[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: CreateListInput) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [listKind, setListKind] = useState<EmailListKind>(defaultListKind);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [contactScope, setContactScope] = useState<"all" | "press" | "opted_in">(
    "all"
  );
  const [tagFilter, setTagFilter] = useState("all");

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && initialList) {
      setName(initialList.name);
      setDescription(initialList.description ?? "");
      setListKind(initialList.list_kind ?? "press");
      setSelectedIds(initialList.contact_ids ?? []);
    } else {
      setName("");
      setDescription("");
      setListKind(defaultListKind);
      setSelectedIds(initialContactIds ?? []);
    }
    setContactSearch("");
    setContactScope("all");
    setTagFilter("all");
  }, [open, mode, initialList, initialContactIds, defaultListKind]);

  const allTags = useMemo(() => {
    if (!contacts) return [];
    const set = new Set<string>();
    for (const c of contacts) {
      for (const t of c.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    if (!contacts || mode !== "create") return [];
    const q = contactSearch.trim();
    return contacts
      .filter((c) => {
        if (contactScope === "press" && !c.is_press) return false;
        if (contactScope === "opted_in" && c.marketing_consent !== true) {
          return false;
        }
        if (tagFilter !== "all" && !(c.tags ?? []).includes(tagFilter)) {
          return false;
        }
        if (
          q &&
          !matchesSearch(q, [
            c.name,
            c.email,
            c.organisation,
            c.outlet,
            c.role,
          ])
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 60);
  }, [contacts, mode, contactSearch, contactScope, tagFilter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleContact(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredContacts) next.add(c.id);
      return [...next];
    });
  }

  async function handleSubmit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    await onSubmit({
      name: trimmed,
      description: description.trim(),
      list_kind: listKind,
      contact_ids: selectedIds,
    });
  }

  return (
    <RecordDrawer
      open={open}
      onClose={onClose}
      title={mode === "create" ? "New list" : `Edit ${initialList?.name ?? "list"}`}
    >
      <div className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium text-brand">Name</span>
          <input
            className="field mt-1 w-full"
            placeholder="e.g. UK Yachting Press"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>

        <label className="block text-sm">
          <span className="font-medium text-brand">Description</span>
          <textarea
            className="field mt-1 min-h-[4.5rem] w-full"
            placeholder="What is this list used for?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-brand">List type</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {LIST_KIND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setListKind(opt.id)}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left transition-colors",
                  listKind === opt.id
                    ? "border-accent bg-accent-soft text-brand"
                    : "border-brand/15 bg-white text-brand hover:border-brand/30"
                )}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div className="mt-0.5 text-[11px] text-muted">{opt.hint}</div>
              </button>
            ))}
          </div>
        </fieldset>

        {mode === "create" && contacts ? (
          <div className="space-y-2 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-brand">
                Initial contacts ({selectedIds.length} selected)
              </span>
              {selectedIds.length > 0 ? (
                <button
                  type="button"
                  className="text-xs text-muted underline hover:text-brand"
                  onClick={() => setSelectedIds([])}
                >
                  Clear selection
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                className="field flex-1 min-w-[10rem]"
                placeholder="Search contacts to include…"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
              />
              {allTags.length > 0 ? (
                <select
                  className="field w-auto"
                  aria-label="Filter contacts by tag"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                >
                  <option value="all">All tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "press", label: "Press" },
                    { id: "opted_in", label: "Opted in" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setContactScope(tab.id)}
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-xs",
                      contactScope === tab.id
                        ? "bg-brand text-white"
                        : "bg-mist text-brand hover:bg-brand/10"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {filteredContacts.length > 0 ? (
                <button
                  type="button"
                  className="text-xs text-accent underline"
                  onClick={selectAllVisible}
                >
                  Select visible ({filteredContacts.length})
                </button>
              ) : null}
            </div>

            <ul className="max-h-56 divide-y divide-brand/5 overflow-y-auto rounded-lg border border-border bg-white">
              {filteredContacts.length === 0 ? (
                <li className="px-3 py-4 text-center text-xs text-muted">
                  No contacts match the current filter.
                </li>
              ) : (
                filteredContacts.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={selectedSet.has(c.id)}
                        onChange={() => toggleContact(c.id)}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium text-brand">{c.name}</span>
                        <span className="text-xs text-muted">
                          {" "}
                          — {c.organisation || c.outlet || c.email || "No email"}
                        </span>
                      </span>
                    </label>
                  </li>
                ))
              )}
            </ul>
          </div>
        ) : null}

        <div className="flex items-center gap-2 border-t border-border pt-4">
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !name.trim()}
            onClick={() => void handleSubmit()}
          >
            {busy
              ? "Saving…"
              : mode === "create"
                ? "Create list"
                : "Save changes"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
        </div>
      </div>
    </RecordDrawer>
  );
}

export function ContactListsPanel({
  contacts,
  lists,
  canDelete,
  busy,
  defaultListKind = "press",
  headerNote,
  onCreate,
  onUpdate,
  onToggle,
  onDelete,
}: {
  contacts: Contact[];
  lists: MediaList[];
  canDelete: boolean;
  busy: boolean;
  defaultListKind?: EmailListKind;
  headerNote?: ReactNode;
  onCreate: (input: CreateListInput) => Promise<MediaList | void>;
  onUpdate: (listId: string, patch: UpdateListPatch) => Promise<void>;
  onToggle: (listId: string, contactId: string) => Promise<void>;
  onDelete: (listId: string) => Promise<void>;
}) {
  const [listSearch, setListSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | EmailListKind>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<"create" | "edit">("create");

  const [memberTab, setMemberTab] = useState<"members" | "add">("members");
  const [memberSearch, setMemberSearch] = useState("");
  const [memberScope, setMemberScope] = useState<"all" | "press" | "opted_in">(
    "all"
  );
  const [memberTag, setMemberTag] = useState("all");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const filteredLists = useMemo(() => {
    const q = listSearch.trim();
    return lists.filter((list) => {
      if (kindFilter !== "all" && list.list_kind !== kindFilter) return false;
      if (q && !matchesSearch(q, [list.name, list.description])) return false;
      return true;
    });
  }, [lists, listSearch, kindFilter]);

  const selected = lists.find((list) => list.id === selectedId) ?? null;

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      for (const t of c.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [contacts]);

  const visibleContacts = useMemo(() => {
    if (!selected) return [];
    const onList = new Set(selected.contact_ids);
    const q = memberSearch.trim();
    return contacts
      .filter((contact) => {
        const isMember = onList.has(contact.id);
        if (memberTab === "members" && !isMember) return false;
        if (memberTab === "add" && isMember) return false;
        if (memberScope === "press" && !contact.is_press) return false;
        if (memberScope === "opted_in" && contact.marketing_consent !== true) {
          return false;
        }
        if (memberTag !== "all" && !(contact.tags ?? []).includes(memberTag)) {
          return false;
        }
        if (
          q &&
          !matchesSearch(q, [
            contact.name,
            contact.email,
            contact.organisation,
            contact.outlet,
            contact.role,
          ])
        ) {
          return false;
        }
        return true;
      })
      .slice(0, 100);
  }, [contacts, selected, memberTab, memberSearch, memberScope, memberTag]);

  const checkedSet = useMemo(() => new Set(checkedIds), [checkedIds]);

  function selectList(id: string) {
    setSelectedId(id);
    setMemberTab("members");
    setMemberSearch("");
    setMemberScope("all");
    setMemberTag("all");
    setCheckedIds([]);
  }

  function switchMemberTab(next: "members" | "add") {
    setMemberTab(next);
    setCheckedIds([]);
  }

  function toggleChecked(id: string) {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllVisible() {
    const visibleIds = visibleContacts.map((c) => c.id);
    const allChecked =
      visibleIds.length > 0 && visibleIds.every((id) => checkedSet.has(id));
    if (allChecked) {
      setCheckedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setCheckedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  }

  async function applyBulkAction() {
    if (!selected || checkedIds.length === 0) return;
    const current = new Set(selected.contact_ids);
    if (memberTab === "add") {
      for (const id of checkedIds) current.add(id);
    } else {
      for (const id of checkedIds) current.delete(id);
    }
    await onUpdate(selected.id, { contact_ids: [...current] });
    setCheckedIds([]);
  }

  async function handleDrawerSubmit(input: CreateListInput) {
    if (drawerMode === "create") {
      const created = await onCreate(input);
      if (created && created.id) {
        selectList(created.id);
      }
    } else if (selected) {
      await onUpdate(selected.id, {
        name: input.name,
        description: input.description,
        list_kind: input.list_kind,
      });
    }
    setDrawerOpen(false);
  }

  async function handleDelete() {
    if (!selected) return;
    if (
      !window.confirm(
        `Delete "${selected.name}"? Contacts themselves will not be deleted.`
      )
    ) {
      return;
    }
    await onDelete(selected.id);
    setSelectedId(null);
    setCheckedIds([]);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              className="field pl-9 w-56"
              placeholder="Search lists…"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {(["all", "press", "marketing", "mixed"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => setKindFilter(kind)}
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  kindFilter === kind
                    ? "bg-brand text-white"
                    : "bg-mist text-brand hover:bg-brand/10"
                )}
              >
                {kind === "all" ? "All" : LIST_KIND_LABELS[kind]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {headerNote}
          <button
            type="button"
            className="btn-primary inline-flex items-center gap-1.5"
            disabled={busy}
            onClick={() => {
              setDrawerMode("create");
              setDrawerOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            New list
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          {filteredLists.length === 0 ? (
            <EmptyState
              title={lists.length === 0 ? "No lists yet" : "No matching lists"}
              description={
                lists.length === 0
                  ? "Create a list to group contacts for PR pitches or marketing sends."
                  : "Try a different search term or list type filter."
              }
            />
          ) : (
            <ul className="space-y-2">
              {filteredLists.map((list) => {
                const isSelected = selectedId === list.id;
                return (
                  <li key={list.id}>
                    <button
                      type="button"
                      onClick={() => selectList(list.id)}
                      className={cn(
                        "w-full rounded-xl border px-4 py-3 text-left transition-colors",
                        isSelected
                          ? "border-accent bg-accent-soft"
                          : "border-brand/10 bg-white hover:border-brand/25"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium text-brand">
                          {list.name}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                            listKindBadgeClass(list.list_kind)
                          )}
                        >
                          {LIST_KIND_LABELS[list.list_kind] ?? list.list_kind}
                        </span>
                      </div>
                      {list.description ? (
                        <p className="mt-1 line-clamp-1 text-xs text-muted">
                          {list.description}
                        </p>
                      ) : null}
                      <div className="mt-1.5 text-xs text-muted">
                        {list.contact_ids.length} contact
                        {list.contact_ids.length === 1 ? "" : "s"}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="surface-card p-5 lg:col-span-7">
          {selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg text-brand">
                      {selected.name}
                    </h2>
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        listKindBadgeClass(selected.list_kind)
                      )}
                    >
                      {LIST_KIND_LABELS[selected.list_kind] ??
                        selected.list_kind}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {selected.description || "No description"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                    disabled={busy}
                    onClick={() => {
                      setDrawerMode("edit");
                      setDrawerOpen(true);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  {canDelete ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void handleDelete()}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-mist p-0.5">
                  <button
                    type="button"
                    onClick={() => switchMemberTab("members")}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      memberTab === "members"
                        ? "bg-white text-brand shadow-sm"
                        : "text-muted hover:text-brand"
                    )}
                  >
                    Members ({selected.contact_ids.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMemberTab("add")}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                      memberTab === "add"
                        ? "bg-white text-brand shadow-sm"
                        : "text-muted hover:text-brand"
                    )}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add contacts
                  </button>
                </div>

                {checkedIds.length > 0 ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void applyBulkAction()}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50",
                      memberTab === "add"
                        ? "bg-brand hover:bg-brand/90"
                        : "bg-red-600 hover:bg-red-700"
                    )}
                  >
                    {memberTab === "add" ? (
                      <>
                        <UserPlus className="h-3.5 w-3.5" />
                        Add selected ({checkedIds.length})
                      </>
                    ) : (
                      <>
                        <UserMinus className="h-3.5 w-3.5" />
                        Remove selected ({checkedIds.length})
                      </>
                    )}
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="field flex-1 min-w-[12rem]"
                  placeholder={
                    memberTab === "members"
                      ? "Filter members on this list…"
                      : "Search contacts to add…"
                  }
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                />
                {allTags.length > 0 ? (
                  <select
                    className="field w-auto"
                    aria-label="Filter by tag"
                    value={memberTag}
                    onChange={(e) => setMemberTag(e.target.value)}
                  >
                    <option value="all">All tags</option>
                    {allTags.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex gap-1">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "press", label: "Press" },
                      { id: "opted_in", label: "Opted in" },
                    ] as const
                  ).map((scope) => (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => setMemberScope(scope.id)}
                      className={cn(
                        "rounded-full px-2.5 py-0.5",
                        memberScope === scope.id
                          ? "bg-brand text-white"
                          : "bg-mist text-brand hover:bg-brand/10"
                      )}
                    >
                      {scope.label}
                    </button>
                  ))}
                </div>
                {visibleContacts.length > 0 ? (
                  <button
                    type="button"
                    className="text-accent underline"
                    onClick={toggleAllVisible}
                  >
                    {visibleContacts.every((c) => checkedSet.has(c.id))
                      ? "Deselect visible"
                      : `Select visible (${visibleContacts.length})`}
                  </button>
                ) : null}
              </div>

              {visibleContacts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted">
                  {memberTab === "members" ? (
                    selected.contact_ids.length === 0 ? (
                      <div className="space-y-2">
                        <p>This list has no contacts yet.</p>
                        <button
                          type="button"
                          className="btn-secondary text-xs"
                          onClick={() => switchMemberTab("add")}
                        >
                          Add contacts
                        </button>
                      </div>
                    ) : (
                      "No members match your current filter."
                    )
                  ) : (
                    "No remaining contacts match your current filter."
                  )}
                </div>
              ) : (
                <ul className="max-h-[26rem] divide-y divide-brand/5 overflow-y-auto rounded-lg border border-border">
                  {visibleContacts.map((contact) => {
                    const isMember = selected.contact_ids.includes(contact.id);
                    return (
                      <li
                        key={contact.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-slate-50"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checkedSet.has(contact.id)}
                            onChange={() => toggleChecked(contact.id)}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-medium text-brand">
                              {contact.name}
                            </span>
                            <span className="text-muted">
                              {" "}
                              —{" "}
                              {contact.organisation ||
                                contact.outlet ||
                                contact.email ||
                                "No email"}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onToggle(selected.id, contact.id)}
                          className={cn(
                            "shrink-0 rounded px-2.5 py-1 text-xs font-medium",
                            isMember
                              ? "bg-mist text-brand hover:bg-red-50 hover:text-red-700"
                              : "bg-brand text-white hover:bg-brand/90"
                          )}
                        >
                          {isMember ? "Remove" : "Add"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <EmptyState
              title="Select a list"
              description="Choose a list on the left to view or manage its contacts, or create a new list."
            />
          )}
        </div>
      </div>

      <ListFormDrawer
        open={drawerOpen}
        mode={drawerMode}
        initialList={drawerMode === "edit" ? selected : null}
        defaultListKind={defaultListKind}
        contacts={contacts}
        busy={busy}
        onClose={() => setDrawerOpen(false)}
        onSubmit={handleDrawerSubmit}
      />
    </div>
  );
}
