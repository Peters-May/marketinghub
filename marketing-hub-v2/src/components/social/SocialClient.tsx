"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { format, parseISO, startOfDay } from "date-fns";
import { pollWorkflow } from "@/lib/workflow/poll-client";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import { Check, ExternalLink, Send } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { FullCalendarStyles } from "@/components/ui/FullCalendarStyles";
import { FilterBar, matchesSearch } from "@/components/ui/FilterBar";
import { SearchSelect } from "@/components/ui/SearchSelect";
import { RecordDrawer } from "@/components/ui/RecordDrawer";
import { StatusPill } from "@/components/ui/StatusPill";
import { useHubDataRefresh } from "@/lib/command/refresh";
import { cn } from "@/lib/utils";
import { useDialog } from "@/components/pr/useDialog";
import {
  CONTENT_STATUS,
  optionsForField,
  selectOptionsWithCurrent,
  type FieldOption,
} from "@/lib/data/collections";
import { useManagedFieldOptions } from "@/lib/data/useManagedFieldOptions";
import type { ContentItem, ContentStatus } from "@/lib/types";
import {
  isSocialContentItem,
  normalizeChannels,
  previewAssetUrls,
  primaryCanvaUrl,
  stripHtml,
} from "@/lib/data/normalize";
import {
  PLATFORM_META,
  isCanvaUrl,
  isPreviewableImageUrl,
  isVideoUrl,
  platformKey,
  resolvePreviewPlatforms,
} from "@/lib/social/platforms";
import { titleFromPlanableMediaUrls, mediaFingerprintFromUrls } from "@/lib/planable/client";
import { HUB_CALENDAR_CSS } from "@/components/content/ContentCalendarCard";
import { SocialMonthlyPlan } from "@/components/social/SocialMonthlyPlan";
import { SocialMonthlyTasks } from "@/components/social/SocialMonthlyTasks";
import {
  CompactMultiImageThumb,
  PlatformPostPreview,
} from "@/components/social/PlatformPostPreview";
import { ShareReviewPanel } from "@/components/share/ShareReviewPanel";
import { PostShareControls } from "@/components/social/PostShareControls";
import { SocialIdeasPanel } from "@/components/social/SocialIdeasPanel";
import { MemberIdeasColumn } from "@/components/social/MemberIdeasColumn";
import { SuggestPostModal } from "@/components/social/SuggestPostModal";

type SocialPost = {
  id: string;
  text: string;
  /** Original caption/notes HTML for detail panel (Hub). */
  html?: string | null;
  status: string;
  /** Raw Hub status — present on Hub posts so status can be edited. */
  statusValue?: ContentStatus;
  scheduledAt: string | null;
  url: string | null;
  platform: string;
  platforms: string[];
  mediaUrl: string | null;
  mediaUrls: string[];
  source: "planable" | "hub";
  category?: string;
  shareEnabled?: boolean;
  shareToken?: string;
  clientShareEnabled?: boolean;
  clientShareToken?: string;
  shareLatestDecision?: string;
  shareLatestApprovedBy?: string;
  /** Planable cross-post group — used to collapse platform copies in member view. */
  planableGroupId?: string | null;
  /** All Planable sibling ids in the same group (member-view dedupe). */
  planableSiblingIds?: string[];
  owner?: string;
};

type PlanableApiPost = {
  id: string;
  text: string;
  status: string;
  scheduledAt: string | null;
  url: string | null;
  pageName: string | null;
  mediaUrl?: string | null;
  mediaUrls?: string[];
  platforms?: string[];
  groupId?: string | null;
};

function planableTextDayKey(text: string, scheduledAt: string | null): string {
  const day = (scheduledAt || "").slice(0, 10);
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 180);
  if (normalized && day) return `t:${normalized}|${day}`;
  return "";
}

function planableMediaDayKey(
  mediaUrls: string[] | undefined,
  mediaUrl: string | null | undefined,
  scheduledAt: string | null
): string {
  const day = (scheduledAt || "").slice(0, 10);
  const urls = [
    ...(mediaUrls || []),
    ...(mediaUrl ? [mediaUrl] : []),
  ].filter(Boolean);
  const media = mediaFingerprintFromUrls(urls);
  if (media && day) return `m:${media}|${day}`;
  return "";
}

function planableMemberGroupKey(p: PlanableApiPost): string {
  if (p.groupId) return `g:${p.groupId}`;
  const byText = planableTextDayKey(p.text || "", p.scheduledAt);
  if (byText) return byText;
  const byMedia = planableMediaDayKey(p.mediaUrls, p.mediaUrl, p.scheduledAt);
  if (byMedia) return byMedia;
  return `id:${p.id}`;
}

function statusRank(status: string): number {
  const s = status.toLowerCase();
  if (s === "published") return 3;
  if (s === "scheduled") return 2;
  if (s === "approved" || s === "review") return 1;
  return 0;
}

/** One calendar card per Planable cross-post group (admin Hub already does this). */
function collapsePlanableForMemberView(raw: PlanableApiPost[]): SocialPost[] {
  const map = new Map<string, PlanableApiPost[]>();
  for (const p of raw) {
    const key = planableMemberGroupKey(p);
    const list = map.get(key) ?? [];
    list.push(p);
    map.set(key, list);
  }

  const mergeBy = (
    keyFn: (siblings: PlanableApiPost[]) => string
  ) => {
    const index = new Map<string, string>();
    for (const [key, siblings] of [...map.entries()]) {
      const mergeKey = keyFn(siblings);
      if (!mergeKey) continue;
      const existing = index.get(mergeKey);
      if (!existing) {
        index.set(mergeKey, key);
        continue;
      }
      if (existing === key) continue;
      const target = map.get(existing);
      if (!target) continue;
      target.push(...siblings);
      map.delete(key);
    }
  };

  // Merge groups that share caption+day or the same media file+day.
  mergeBy((siblings) => {
    const sample = siblings.find((p) => p.text.trim()) || siblings[0];
    return sample
      ? planableTextDayKey(sample.text, sample.scheduledAt)
      : "";
  });
  mergeBy((siblings) => {
    const sample = siblings[0];
    if (!sample) return "";
    const texts = new Set(
      siblings
        .map((p) =>
          (p.text || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ")
            .slice(0, 180)
        )
        .filter(Boolean)
    );
    if (texts.size > 1) return "";
    return planableMediaDayKey(
      siblings.flatMap((p) => p.mediaUrls || []),
      sample.mediaUrl,
      sample.scheduledAt
    );
  });

  return Array.from(map.values()).map((siblings) => {
    const primary =
      siblings.find((p) => p.text.trim()) ||
      [...siblings].sort(
        (a, b) => statusRank(b.status) - statusRank(a.status)
      )[0] ||
      siblings[0];
    const platforms = Array.from(
      new Set(
        siblings.flatMap((p) =>
          (p.platforms?.length
            ? p.platforms
            : p.pageName
              ? [p.pageName]
              : ["Social"]
          ).flatMap((name) =>
            resolvePreviewPlatforms([name]).map((item) => item.label)
          )
        )
      )
    );
    const mediaUrls = Array.from(
      new Set(
        siblings.flatMap((p) =>
          (p.mediaUrls?.length
            ? p.mediaUrls
            : p.mediaUrl
              ? [p.mediaUrl]
              : []
          ).filter(Boolean)
        )
      )
    );
    const preview = [
      ...mediaUrls.filter(isPreviewableImageUrl),
      ...mediaUrls.filter(isVideoUrl),
    ];
    const bestStatus = [...siblings].sort(
      (a, b) => statusRank(b.status) - statusRank(a.status)
    )[0];
    const groupId =
      siblings.map((s) => s.groupId).find((id) => Boolean(id)) ?? null;
    return {
      id: `pl_${primary.id}`,
      text: stripHtml(primary.text),
      html: null,
      status: normalizeStatus(bestStatus?.status || primary.status),
      scheduledAt: primary.scheduledAt,
      url: primary.url,
      platform: platforms[0] ?? "Social",
      platforms,
      mediaUrl: preview[0] ?? mediaUrls[0] ?? null,
      mediaUrls: preview.length ? preview : mediaUrls,
      source: "planable" as const,
      planableGroupId: groupId,
      planableSiblingIds: siblings.map((s) => s.id),
    };
  });
}

/** Split + normalize channel tags so multi-network posts keep IG/FB/LI separate. */
function platformsFromChannel(
  channel: ContentItem["channel"],
  title?: string,
  notes?: string
): string[] {
  const normalized = normalizeChannels(channel, title ?? "", notes ?? "");
  const labels = normalized.flatMap((ch) =>
    resolvePreviewPlatforms([ch]).map((item) => item.label)
  );
  const unique: string[] = [];
  for (const label of labels) {
    if (!unique.includes(label)) unique.push(label);
  }
  return unique.length ? unique : ["Social"];
}

function normalizeStatus(raw: string): string {
  const s = raw.toLowerCase();
  if (s.includes("cancel")) return "Cancelled";
  if (s.includes("publish")) return "Published";
  if (s.includes("schedul")) return "Scheduled";
  if (s.includes("approv") || s.includes("review")) return "Approved";
  if (s.includes("draft")) return "Draft";
  if (s.includes("idea")) return "Idea";
  if (!raw.trim()) return "Draft";
  return raw.trim().replace(/^\w/, (c) => c.toUpperCase());
}

function statusTone(status: string) {
  const s = status.toLowerCase();
  if (s.includes("cancel")) {
    return "bg-slate-100 text-slate-600 border-slate-300";
  }
  if (s.includes("publish") || s.includes("approv")) {
    return "bg-emerald-50 text-emerald-800 border-emerald-200";
  }
  if (s.includes("schedul")) {
    return "bg-sky-50 text-sky-800 border-sky-200";
  }
  if (s.includes("review")) {
    return "bg-amber-50 text-amber-900 border-amber-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
}

/** Hub posts that are not published can leave the calendar and wait without a date. */
function canParkAsIdea(post: SocialPost): boolean {
  if (post.source !== "hub") return false;
  const raw = (post.statusValue || post.status).toLowerCase();
  return raw !== "published";
}

function looksLikeHtml(input: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(input);
}

/** Calendar label: caption first; never fall back to a media filename title. */
function hubPostDisplayText(c: {
  caption?: string | null;
  title?: string | null;
  notes?: string | null;
  asset_url?: string | null;
}): string {
  const caption = stripHtml(c.caption || "").trim();
  if (caption) return caption;
  const title = stripHtml(c.title || "").trim();
  const fromMedia = titleFromPlanableMediaUrls(
    (c.asset_url || "")
      .split(/\n+/)
      .map((u) => u.trim())
      .filter(Boolean)
  );
  if (
    title &&
    !/^(untitled post|reel|video post|story)$/i.test(title) &&
    (!fromMedia || fromMedia.toLowerCase() !== title.toLowerCase())
  ) {
    return title;
  }
  const notes = stripHtml(c.notes || "").trim();
  if (notes) return notes;
  if (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(c.asset_url || "")) return "Video post";
  return title || "Untitled post";
}

function PlatformBadge({ name }: { name: string }) {
  const meta = PLATFORM_META[platformKey(name)];
  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] text-[8px] font-bold leading-none"
      style={{ backgroundColor: meta.bg, color: meta.fg }}
      title={meta.label}
    >
      {meta.short}
    </span>
  );
}

function PostCard({
  post,
  compact = false,
}: {
  post: SocialPost;
  compact?: boolean;
}) {
  const platforms = post.platforms.length
    ? post.platforms
    : [post.platform];
  const images = post.mediaUrls.filter(
    (u) => isPreviewableImageUrl(u) || isVideoUrl(u)
  );
  const canvaUrl =
    images.length === 0 && isCanvaUrl(post.mediaUrl) ? post.mediaUrl : null;
  const time =
    post.scheduledAt && !Number.isNaN(parseISO(post.scheduledAt).getTime())
      ? format(parseISO(post.scheduledAt), "HH:mm")
      : null;
  const showTime = time && time !== "09:00" && time !== "00:00";

  return (
    <div
      className={cn(
        "hub-cal-card flex w-full flex-col overflow-hidden rounded-lg border border-slate-200/90 bg-white text-left shadow-sm",
        post.status.toLowerCase() === "idea" && "border-dashed bg-sand/40",
        compact ? "gap-1 p-1.5" : "gap-1.5 p-2"
      )}
    >
      <div className="flex items-start justify-between gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-0.5">
          {platforms.map((p) => (
            <PlatformBadge key={p} name={p} />
          ))}
        </div>
        {showTime ? (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] tabular-nums text-slate-500">
            <Send className="h-2.5 w-2.5" />
            {time}
          </span>
        ) : null}
      </div>

      <CompactMultiImageThumb images={images} canvaUrl={canvaUrl} />

      <p className="line-clamp-2 text-[10px] font-medium leading-snug text-slate-800">
        {post.text || "Untitled post"}
      </p>

      <div className="mt-auto flex items-center">
        <span
          className={cn(
            "inline-flex max-w-full items-center gap-0.5 truncate rounded-full border px-1.5 py-0.5 text-[9px] font-medium",
            statusTone(post.status)
          )}
        >
          {(post.status.toLowerCase().includes("approv") ||
            post.status.toLowerCase().includes("publish")) && (
            <Check className="h-2.5 w-2.5 shrink-0" />
          )}
          {post.status}
        </span>
      </div>
    </div>
  );
}

export function SocialClient({
  hideHeader = false,
  memberView = false,
  initialOpenId = null,
  initialContent,
  viewerId = null,
  fieldOptions: fieldOptionsProp,
}: {
  hideHeader?: boolean;
  /** Members: scheduled/published only, read-only calendar. */
  memberView?: boolean;
  initialOpenId?: string | null;
  /** SSR content rows — skips duplicate /api/content fetch on first load. */
  initialContent?: ContentItem[];
  /** Signed-in user. Member ideas are limited to this id. */
  viewerId?: string | null;
  /** Content table Field Manager options. */
  fieldOptions?: Record<string, FieldOption[]>;
}) {
  const fieldOptions = useManagedFieldOptions("content", fieldOptionsProp);
  const statusOptions = optionsForField(
    fieldOptions,
    "status",
    CONTENT_STATUS
  );
  const skipContentFetchRef = useRef(Boolean(initialContent));
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [ownIdeas, setOwnIdeas] = useState<ContentItem[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState<ContentItem | null>(null);
  const [openUrl, setOpenUrl] = useState("https://app.planable.io");
  const [sourceLabel, setSourceLabel] = useState("Social Posts");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [dateWindow, setDateWindow] = useState<"upcoming" | "past" | "all">(
    "upcoming"
  );
  const [selectedId, setSelectedId] = useState<string | null>(initialOpenId);
  const [overflowDay, setOverflowDay] = useState<{
    dateLabel: string;
    posts: SocialPost[];
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [createForm, setCreateForm] = useState<{
    due_date: string;
    title: string;
    caption: string;
    status: ContentStatus;
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingIdea, setCreatingIdea] = useState(false);
  const [parkingId, setParkingId] = useState<string | null>(null);
  const [parkingActive, setParkingActive] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const ideasPanelRef = useRef<HTMLElement>(null);
  const ignoreNextDateClick = useRef(false);

  useEffect(() => {
    if (!overflowDay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverflowDay(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [overflowDay]);

  function closeCreateForm() {
    if (creating) return;
    setCreateForm(null);
  }

  const createDialogRef = useDialog(
    Boolean(createForm) && !memberView,
    closeCreateForm
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let contentItems: ContentItem[];
      // Member view always refetches — SSR/admin payload can be stale after Planable sync.
      if (
        !memberView &&
        skipContentFetchRef.current &&
        initialContent
      ) {
        contentItems = initialContent;
        skipContentFetchRef.current = false;
      } else {
        skipContentFetchRef.current = false;
        const contentRes = await fetch("/api/content");
        const contentData = await contentRes.json();
        contentItems = (contentData.content ?? []) as ContentItem[];
      }

      const planableRes = await fetch("/api/planable/posts");
      const planable = await planableRes.json();
      setOpenUrl(planable.openUrl ?? "https://app.planable.io");

      if (memberView) {
        setOwnIdeas(
          contentItems.filter(
            (c) =>
              isSocialContentItem(c) &&
              c.status === "idea" &&
              !c.due_date &&
              (!viewerId || c.owner_user_id === viewerId)
          )
        );
      } else {
        setOwnIdeas([]);
      }

      const fromHub: SocialPost[] = contentItems
        .filter((c) => {
          if (!isSocialContentItem(c)) return false;
          if (c.due_date) return true;
          // Undated pieces stay in the side list, not on the calendar.
          return !memberView && c.status !== "published";
        })
        .map((c) => {
          const unique = platformsFromChannel(
            c.channel,
            c.title,
            c.caption || c.notes
          );
          const platform = unique[0] ?? "Social";
          const rawCaption = c.caption || c.notes || "";
          const text = hubPostDisplayText(c);
          const preview = previewAssetUrls(c.asset_url);
          const canva = primaryCanvaUrl(c.asset_url);
          return {
            id: c.id,
            text,
            html: looksLikeHtml(rawCaption) ? rawCaption : null,
            status: normalizeStatus(c.status),
            statusValue: c.status === "approved" ? "review" : c.status,
            scheduledAt: c.due_date ? `${c.due_date}T09:00:00.000Z` : null,
            url: c.planable_url || null,
            platform,
            platforms: unique,
            category: c.category || "",
            mediaUrl: preview[0] || canva || null,
            mediaUrls: preview,
            source: "hub" as const,
            shareEnabled: c.share_enabled === true,
            shareToken: c.share_token || "",
            clientShareEnabled: c.client_share_enabled === true,
            clientShareToken: c.client_share_token || "",
            shareLatestDecision: c.share_latest_decision || "",
            shareLatestApprovedBy: c.share_latest_approved_by || "",
            owner: c.owner || "",
          };
        })
        .sort((a, b) =>
          String(a.scheduledAt ?? "").localeCompare(String(b.scheduledAt ?? ""))
        );

      const syncedHub = fromHub.filter((p) => {
        const raw = contentItems.find((c) => c.id === p.id);
        return Boolean(raw?.planable_post_id);
      });

      const fromPlanableRaw = (
        (planable.posts ?? []) as PlanableApiPost[]
      );
      const fromPlanable: SocialPost[] = fromPlanableRaw.map((p) => {
        const platforms = (p.platforms?.length
          ? p.platforms
          : p.pageName
            ? [p.pageName]
            : ["Social"]
        ).flatMap((name) =>
          resolvePreviewPlatforms([name]).map((item) => item.label)
        );
        const mediaUrls = (p.mediaUrls?.length
          ? p.mediaUrls
          : p.mediaUrl
            ? [p.mediaUrl]
            : []
        ).filter(Boolean);
        const preview = [
          ...mediaUrls.filter(isPreviewableImageUrl),
          ...mediaUrls.filter(isVideoUrl),
        ];
        return {
          id: `pl_${p.id}`,
          text: stripHtml(p.text),
          html: null,
          status: normalizeStatus(p.status),
          scheduledAt: p.scheduledAt,
          url: p.url,
          platform: platforms[0] ?? "Social",
          platforms,
          mediaUrl: preview[0] ?? mediaUrls[0] ?? null,
          mediaUrls: preview.length ? preview : mediaUrls,
          source: "planable" as const,
          planableGroupId: p.groupId ?? null,
          planableSiblingIds: [p.id],
        };
      });

      const isMemberVisible = (status: string) => {
        const s = status.toLowerCase();
        return s === "scheduled" || s === "published";
      };

      let nextPosts: SocialPost[];

      if (memberView) {
        // Hub already stores one row per Planable group — prefer that so
        // multi-network posts (attendance, etc.) show once like admin.
        // Add collapsed Planable only for scheduled/published gaps.
        const hubVisible = fromHub.filter((p) => isMemberVisible(p.status));
        const hubPostIds = new Set<string>();
        const hubGroupIds = new Set<string>();
        const hubTextDays = new Set<string>();
        for (const p of hubVisible) {
          const raw = contentItems.find((c) => c.id === p.id);
          if (raw?.planable_post_id) hubPostIds.add(raw.planable_post_id);
          if (raw?.planable_group_id) hubGroupIds.add(raw.planable_group_id);
          const textKey = planableTextDayKey(p.text, p.scheduledAt);
          if (textKey) hubTextDays.add(textKey);
        }

        const planableOnly = collapsePlanableForMemberView(
          fromPlanableRaw.filter((p) =>
            isMemberVisible(normalizeStatus(p.status))
          )
        ).filter((p) => {
          if (
            (p.planableSiblingIds ?? []).some((id) => hubPostIds.has(id))
          ) {
            return false;
          }
          if (p.planableGroupId && hubGroupIds.has(p.planableGroupId)) {
            return false;
          }
          const textKey = planableTextDayKey(p.text, p.scheduledAt);
          if (textKey && hubTextDays.has(textKey)) return false;
          return true;
        });

        nextPosts = [...hubVisible, ...planableOnly];
        setSourceLabel("Scheduled & published");
      } else if (fromHub.length > 0) {
        nextPosts = fromHub;
        setSourceLabel(
          syncedHub.length > 0
            ? "Hub (synced with Planable)"
            : "Hub Social Posts"
        );
      } else {
        nextPosts = fromPlanable;
        setSourceLabel(
          planable.configured ? "Planable (live)" : "Social Posts"
        );
      }

      setPosts(nextPosts);
      if (planable.error && !memberView) setError(planable.error);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load social posts");
      setPosts([]);
      setOwnIdeas([]);
    }
    setLoading(false);
  }, [memberView, initialContent, viewerId]);

  async function syncFromPlanable() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/planable/sync", { method: "POST" });
      const started = await res.json();
      if (!res.ok || started.error) {
        setError(started.error || "Planable sync failed");
        setSyncing(false);
        return;
      }
      const data = started.runId
        ? await pollWorkflow<{
            created?: number;
            updated?: number;
            removed?: number;
            error?: string;
          }>("/api/planable/sync", started.runId)
        : started;
      if (data.error) {
        setError(data.error || "Planable sync failed");
      } else {
        setSourceLabel(
          `Synced · ${data.created ?? 0} new · ${data.updated ?? 0} updated · ${data.removed ?? 0} removed`
        );
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Planable sync failed");
    }
    setSyncing(false);
  }

  useEffect(() => {
    void load();
  }, [load]);

  useHubDataRefresh("content", () => {
    void load();
  });

  const statuses = useMemo(() => {
    const set = new Set(posts.map((p) => p.status).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [posts]);

  const platforms = useMemo(() => {
    const set = new Set(
      posts.flatMap((p) =>
        p.platforms.length ? p.platforms : [p.platform]
      ).filter(Boolean)
    );
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [posts]);

  const filtered = useMemo(() => {
    return posts.filter((p) => {
      if (
        !matchesSearch(search, [
          p.text,
          p.status,
          p.platform,
          p.category,
          ...p.platforms,
        ])
      ) {
        return false;
      }
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (
        platformFilter !== "all" &&
        !(p.platforms.length ? p.platforms : [p.platform]).includes(
          platformFilter
        )
      ) {
        return false;
      }
      return true;
    });
  }, [posts, search, statusFilter, platformFilter]);

  const datedPosts = useMemo(
    () =>
      filtered
        .filter((p) => p.scheduledAt)
        .sort((a, b) =>
          String(a.scheduledAt).localeCompare(String(b.scheduledAt))
        ),
    [filtered]
  );

  /** Calendar always includes historic so past months stay populated. */
  const calendarPosts = datedPosts;

  /** List is future-focused unless When filter is changed. */
  const ideaMatches = useCallback(
    (p: SocialPost) => {
      if (
        !matchesSearch(search, [
          p.text,
          p.status,
          p.platform,
          p.category,
          ...p.platforms,
        ])
      ) {
        return false;
      }
      if (
        platformFilter !== "all" &&
        !(p.platforms.length ? p.platforms : [p.platform]).includes(
          platformFilter
        )
      ) {
        return false;
      }
      return true;
    },
    [search, platformFilter]
  );

  const parkedIdeas = useMemo(
    () =>
      posts
        .filter(
          (p) =>
            p.source === "hub" &&
            !p.scheduledAt &&
            (p.statusValue || p.status).toLowerCase() !== "published" &&
            ideaMatches(p)
        )
        .map((p) => ({
          id: p.id,
          text: p.text,
          scheduledAt: null,
          platform: p.platform,
          platforms: p.platforms,
          category: p.category || "",
          status: p.status,
          owner: p.owner || "",
        })),
    [posts, ideaMatches]
  );

  const listPosts = useMemo(() => {
    const today = startOfDay(new Date()).getTime();
    return datedPosts.filter((p) => {
      if (!p.scheduledAt) return false;
      const t = startOfDay(parseISO(p.scheduledAt)).getTime();
      if (Number.isNaN(t)) return false;
      if (dateWindow === "all") return true;
      if (dateWindow === "past") return t < today;
      return t >= today;
    });
  }, [datedPosts, dateWindow]);

  const postById = useMemo(() => {
    const map = new Map<string, SocialPost>();
    for (const p of calendarPosts) map.set(p.id, p);
    return map;
  }, [calendarPosts]);

  const calendarEvents = useMemo(
    () =>
      calendarPosts.map((p) => {
        const iso = p.scheduledAt!;
        const utcHm = iso.includes("T")
          ? iso.slice(11, 16)
          : "00:00";
        const allDay = utcHm === "00:00" || utcHm === "09:00";
        return {
          id: p.id,
          title: p.text.slice(0, 40),
          start: allDay ? iso.slice(0, 10) : iso,
          allDay,
          editable:
            !memberView &&
            p.source === "hub" &&
            p.status.toLowerCase() !== "published",
          startEditable:
            !memberView &&
            p.source === "hub" &&
            p.status.toLowerCase() !== "published",
          durationEditable: false,
          extendedProps: { postId: p.id, source: p.source },
        };
      }),
    [calendarPosts, memberView]
  );

  async function updateHubSchedule(
    id: string,
    dueDate: string | null,
    options?: { asIdea?: boolean }
  ) {
    if (memberView) return false;
    const post = posts.find((p) => p.id === id);
    if (!post || post.source !== "hub") return false;
    if (post.status.toLowerCase() === "published") return false;
    if (options?.asIdea && !canParkAsIdea(post)) return false;
    if (!dueDate && !canParkAsIdea(post)) return false;
    const previous = post;
    setError(null);
    setPosts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              scheduledAt: dueDate ? `${dueDate}T09:00:00.000Z` : null,
              ...(options?.asIdea
                ? { status: "Idea", statusValue: "idea" as const }
                : {}),
            }
          : p
      )
    );
    const patch: { due_date: string | null; status?: ContentStatus } = {
      due_date: dueDate,
    };
    if (options?.asIdea) patch.status = "idea";
    const res = await fetch("/api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        id,
        patch,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPosts((prev) => prev.map((p) => (p.id === id ? previous : p)));
      setError(data.error || "Could not update date");
      return false;
    }
    if (data.planableSyncError) {
      setError(data.planableSyncError);
    }
    return true;
  }

  async function rescheduleHubPost(id: string, dueDate: string) {
    await updateHubSchedule(id, dueDate);
  }

  async function parkHubPost(id: string) {
    setParkingId(id);
    try {
      return await updateHubSchedule(id, null);
    } finally {
      setParkingId(null);
    }
  }

  async function createIdea(title: string, caption: string) {
    if (memberView) return false;
    setCreatingIdea(true);
    setError(null);
    try {
      const res = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Untitled idea",
          caption,
          due_date: null,
          content_type: "Social",
          channel: ["LinkedIn"],
          status: "idea",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not create idea");
        return false;
      }
      if (data.planableSyncError) {
        setError(data.planableSyncError);
      }
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create idea");
      return false;
    } finally {
      setCreatingIdea(false);
    }
  }

  function openCreateOnDate(dateStr: string) {
    if (memberView) return;
    const day = dateStr.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    setSelectedId(null);
    setOverflowDay(null);
    setCreateForm((prev) =>
      prev
        ? { ...prev, due_date: day }
        : { due_date: day, title: "", caption: "", status: "idea" }
    );
  }

  async function createPostFromDay() {
    if (memberView || !createForm) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: createForm.title.trim() || "Untitled post",
          caption: createForm.caption,
          due_date: createForm.due_date,
          content_type: "Social",
          channel: ["LinkedIn"],
          status: createForm.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not create post");
        return;
      }
      if (data.planableSyncError) {
        setError(data.planableSyncError);
      }
      setCreateForm(null);
      await load();
    } finally {
      setCreating(false);
    }
  }

  async function updateHubStatus(id: string, status: ContentStatus) {
    if (memberView || status === "published") return;
    setSavingStatus(true);
    setError(null);
    try {
      const res = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update",
          id,
          patch: { status },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not update status");
        return;
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                status: normalizeStatus(status),
                statusValue: status,
                url: (data.item?.planable_url as string | undefined) || p.url,
              }
            : p
        )
      );
      await load();
      if (data.planableSyncError) {
        setError(data.planableSyncError);
      }
    } finally {
      setSavingStatus(false);
    }
  }

  const selected = selectedId
    ? posts.find((p) => p.id === selectedId) ?? null
    : null;

  return (
    <div>
      <FullCalendarStyles />
      <style>{HUB_CALENDAR_CSS}</style>

      {hideHeader ? (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-brand">
            Social Media Calendar
          </h2>
          {!memberView ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary"
                disabled={syncing || loading}
                onClick={() => void syncFromPlanable()}
              >
                {syncing ? "Syncing…" : "Sync from Planable"}
              </button>
              <a
                href={openUrl}
                target="_blank"
                rel="noreferrer"
                className="btn-primary"
              >
                Open Planable
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setEditingIdea(null);
                setSuggestOpen(true);
              }}
            >
              Suggest a post
            </button>
          )}
        </div>
      ) : (
        <PageHeader
          title="Social Media Calendar"
          description={
            memberView
              ? "Scheduled and published posts. Suggest an idea and it stays in Your ideas until marketing schedules it."
              : "Approved Hub posts send one Facebook draft to Planable with the due date — add other platforms there, then schedule and publish."
          }
          actions={
            !memberView ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={syncing || loading}
                  onClick={() => void syncFromPlanable()}
                >
                  {syncing ? "Syncing…" : "Sync from Planable"}
                </button>
                <a
                  href={openUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                >
                  Open Planable
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setEditingIdea(null);
                  setSuggestOpen(true);
                }}
              >
                Suggest a post
              </button>
            )
          }
        />
      )}

      {!memberView ? (
        <>
          <SocialMonthlyPlan />
          <SocialMonthlyTasks />
        </>
      ) : null}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search posts, platform, status…"
        resultCount={listPosts.length}
        totalCount={posts.filter((p) => p.scheduledAt).length}
        selects={[
          {
            id: "status",
            label: "Status",
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: "all", label: "All statuses" },
              ...statuses.map((s) => ({ value: s, label: s })),
            ],
          },
          {
            id: "platform",
            label: "Platform",
            value: platformFilter,
            onChange: setPlatformFilter,
            options: [
              { value: "all", label: "All platforms" },
              ...platforms.map((p) => ({ value: p, label: p })),
            ],
          },
          {
            id: "when",
            label: "When",
            value: dateWindow,
            onChange: (v) =>
              setDateWindow(v as "upcoming" | "past" | "all"),
            options: [
              { value: "upcoming", label: "Upcoming (default)" },
              { value: "past", label: "Past only" },
              { value: "all", label: "All dates" },
            ],
          },
        ]}
      />

      {createForm && !memberView ? (
        <div
          ref={createDialogRef}
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/40 p-4 md:left-sidebar md:p-8"
          role="dialog"
          aria-modal="true"
          aria-labelledby="social-new-post-title"
          onClick={closeCreateForm}
        >
        <div
          className="surface-card my-auto grid w-full max-w-xl gap-3 p-5 shadow-xl md:grid-cols-2 md:p-6"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="md:col-span-2">
            <h2 id="social-new-post-title" className="font-display text-xl text-brand">
              New post
            </h2>
            <p className="mt-1 text-sm text-muted">
              Date is set from the calendar day you clicked.
            </p>
          </div>
          {error ? (
            <p className="md:col-span-2 text-sm text-[var(--danger)]" role="alert">
              {error}
            </p>
          ) : null}
          <div>
            <label className="label">Title</label>
            <input
              className="field"
              value={createForm.title}
              onChange={(e) =>
                setCreateForm({ ...createForm, title: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Date</label>
            <input
              className="field"
              type="date"
              value={createForm.due_date}
              onChange={(e) =>
                setCreateForm({ ...createForm, due_date: e.target.value })
              }
            />
          </div>
          <div>
            <label className="label">Status</label>
            <SearchSelect
              className="field"
              value={createForm.status}
              onChange={(status) =>
                setCreateForm({
                  ...createForm,
                  status: status as ContentStatus,
                })
              }
              options={selectOptionsWithCurrent(
                statusOptions,
                createForm.status
              )}
            />
            <p className="mt-1 text-xs text-muted">
              Approved sends a Facebook draft to Planable with the due date.
              For a filler with no date, add it in Ideas instead.
            </p>
          </div>
          <div className="md:col-span-2">
            <label className="label">Caption / post text</label>
            <textarea
              className="field min-h-[88px]"
              value={createForm.caption}
              onChange={(e) =>
                setCreateForm({ ...createForm, caption: e.target.value })
              }
            />
          </div>
          <div className="md:col-span-2 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={creating}
              onClick={() => void createPostFromDay()}
            >
              {creating ? "Saving…" : "Save post"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={creating}
              onClick={closeCreateForm}
            >
              Cancel
            </button>
          </div>
        </div>
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-muted">Loading social calendar…</p>
      ) : (
        <div className="space-y-6">
          <p className="text-xs text-muted">
            Showing data from {sourceLabel}
            {error ? ` · ${error}` : ""}
          </p>

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div
            className={cn(
              "hub-fc surface-card min-w-0 overflow-x-auto p-3 md:p-4",
              !memberView && "hub-fc--day-create"
            )}
          >
            {!memberView ? (
              <p className="mb-3 text-xs text-muted">
                Undated posts stay in the side list. Drag one onto a day, or
                drop a card back there to hold it. Click an empty day to add a
                dated post.
              </p>
            ) : null}
            <FullCalendar
              plugins={[dayGridPlugin, interactionPlugin]}
              initialView="dayGridMonth"
              height="auto"
              firstDay={1}
              events={calendarEvents}
              dayMaxEvents={3}
              moreLinkClick={(arg) => {
                const key = format(arg.date, "yyyy-MM-dd");
                const dayPosts = calendarPosts.filter((p) => {
                  if (!p.scheduledAt) return false;
                  try {
                    return format(parseISO(p.scheduledAt), "yyyy-MM-dd") === key;
                  } catch {
                    return p.scheduledAt.slice(0, 10) === key;
                  }
                });
                setOverflowDay({
                  dateLabel: format(arg.date, "EEEE d MMMM yyyy"),
                  posts: dayPosts,
                });
              }}
              editable={!memberView}
              eventStartEditable={!memberView}
              eventDurationEditable={false}
              eventDragMinDistance={8}
              droppable={!memberView}
              drop={(info) => {
                if (memberView) return;
                ignoreNextDateClick.current = true;
                requestAnimationFrame(() => {
                  ignoreNextDateClick.current = false;
                });
                const id = info.draggedEl.getAttribute("data-idea-id");
                const next = info.dateStr.slice(0, 10);
                if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(next)) return;
                void updateHubSchedule(id, next);
              }}
              eventDragStart={(info) => {
                const id = String(
                  info.event.extendedProps.postId ?? info.event.id
                );
                const post = posts.find((p) => p.id === id);
                setParkingActive(Boolean(post && canParkAsIdea(post)));
              }}
              eventDragStop={(info) => {
                const panel = ideasPanelRef.current;
                const rect = panel?.getBoundingClientRect();
                const x = info.jsEvent.clientX;
                const y = info.jsEvent.clientY;
                const over = Boolean(
                  rect &&
                    x >= rect.left &&
                    x <= rect.right &&
                    y >= rect.top &&
                    y <= rect.bottom
                );
                setParkingActive(false);
                if (!over) return;
                const id = String(
                  info.event.extendedProps.postId ?? info.event.id
                );
                const post = posts.find((p) => p.id === id);
                if (!post || !canParkAsIdea(post)) return;
                void parkHubPost(id);
              }}
              dateClick={
                memberView
                  ? undefined
                  : (info) => {
                      if (ignoreNextDateClick.current) {
                        ignoreNextDateClick.current = false;
                        return;
                      }
                      const target = info.jsEvent.target as HTMLElement | null;
                      if (
                        target?.closest(
                          ".fc-more-link, .fc-daygrid-more-link, .fc-event"
                        )
                      ) {
                        return;
                      }
                      openCreateOnDate(info.dateStr);
                    }
              }
              headerToolbar={{
                left: "prev,next today",
                center: "title",
                right: "",
              }}
              eventClick={(info) => {
                info.jsEvent.preventDefault();
                const id = String(
                  info.event.extendedProps.postId ?? info.event.id
                );
                setSelectedId(id);
              }}
              eventDrop={(info) => {
                const source = info.event.extendedProps.source;
                const id = String(
                  info.event.extendedProps.postId ?? info.event.id
                );
                const post = posts.find((p) => p.id === id);
                if (
                  source !== "hub" ||
                  post?.status.toLowerCase() === "published"
                ) {
                  info.revert();
                  return;
                }
                const next = info.event.startStr.slice(0, 10);
                if (!next) {
                  info.revert();
                  return;
                }
                void rescheduleHubPost(id, next).catch(() => info.revert());
              }}
              eventClassNames="!border-0 !bg-transparent cursor-grab active:cursor-grabbing"
              eventContent={(arg) => {
                const id = String(
                  arg.event.extendedProps.postId ?? arg.event.id
                );
                const post = postById.get(id);
                if (!post) {
                  return (
                    <span className="truncate text-[10px] text-slate-600">
                      {arg.event.title}
                    </span>
                  );
                }
                return <PostCard post={post} compact />;
              }}
            />
          </div>
          {memberView ? (
            <MemberIdeasColumn
              ideas={ownIdeas}
              onOpen={(idea) => {
                setEditingIdea(idea);
                setSuggestOpen(true);
              }}
            />
          ) : (
            <SocialIdeasPanel
              panelRef={ideasPanelRef}
              parked={parkedIdeas}
              placed={[]}
              creating={creatingIdea}
              parkingId={parkingId}
              parkingActive={parkingActive}
              renderPreview={(post) => {
                const full = posts.find((p) => p.id === post.id);
                if (!full) return null;
                return <PostCard post={full} compact />;
              }}
              onOpen={setSelectedId}
              onCreate={createIdea}
              onPlace={(id, dueDate) => {
                void updateHubSchedule(id, dueDate);
              }}
              onPark={(id) => {
                void parkHubPost(id);
              }}
            />
          )}
          </div>

          <div className="surface-card overflow-hidden">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-brand">
                {dateWindow === "upcoming"
                  ? "Upcoming posts"
                  : dateWindow === "past"
                    ? "Past posts"
                    : "All dated posts"}
              </h2>
            </div>
            <ul className="divide-y divide-border">
              {listPosts.slice(0, 40).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={cn(
                      "grid w-full grid-cols-[4rem_1fr_auto] items-center gap-2 px-4 py-3 text-left transition hover:bg-sand/70 sm:grid-cols-[4.5rem_7rem_1fr_auto] sm:gap-3",
                      selectedId === p.id && "bg-accent-soft/60"
                    )}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <span className="text-sm text-muted">
                      {p.scheduledAt
                        ? format(parseISO(p.scheduledAt), "MMM d")
                        : "—"}
                    </span>
                    <span className="hidden w-fit rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800 sm:inline-flex">
                      {p.platform}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {p.text || "Untitled post"}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted sm:hidden">
                        {p.platform}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        statusTone(p.status)
                      )}
                    >
                      {p.status}
                    </span>
                  </button>
                </li>
              ))}
              {listPosts.length === 0 ? (
                <li className="px-4 py-8 text-sm text-muted">
                  No posts match this When filter.
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      )}

      {overflowDay ? (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/25 md:left-sidebar"
            onClick={() => setOverflowDay(null)}
            aria-hidden
          />
          <div
            className="fixed left-1/2 top-[12%] z-50 w-[min(100%-1.5rem,280px)] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-white shadow-soft md:left-[calc(50%+var(--shell-sidebar-width)/2)]"
            role="dialog"
            aria-modal="true"
            aria-label={`Posts on ${overflowDay.dateLabel}`}
          >
            <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
              <h2 className="text-sm font-semibold text-brand">
                {overflowDay.dateLabel}
              </h2>
              <button
                type="button"
                className="btn-ghost px-2 py-1 text-xs"
                onClick={() => setOverflowDay(null)}
              >
                Close
              </button>
            </div>
            <div className="max-h-[min(70vh,520px)] space-y-2 overflow-y-auto p-2.5">
              {overflowDay.posts.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-muted">
                  No posts on this day.
                </p>
              ) : (
                overflowDay.posts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="block w-full text-left transition hover:opacity-90"
                    onClick={() => {
                      setSelectedId(p.id);
                      setOverflowDay(null);
                    }}
                  >
                    <PostCard post={p} compact />
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      ) : null}

      {selected ? (
        <RecordDrawer
          open
          onClose={() => setSelectedId(null)}
          title="Post preview"
          ariaLabel="Social post detail"
          footer={
            <div className="flex flex-wrap gap-2">
              {!memberView && selected.url ? (
                <a
                  href={selected.url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-primary"
                >
                  Open in Planable
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : null}
              {!memberView && !selected.url ? (
                <a href="/app/content" className="btn-secondary">
                  Edit in Content planner
                </a>
              ) : null}
              {isCanvaUrl(selected.mediaUrl) ? (
                <a
                  href={selected.mediaUrl!}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-secondary"
                >
                  Open in Canva
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : null}
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setSelectedId(null)}
              >
                Close
              </button>
            </div>
          }
        >
              <div className="space-y-3">
              <PlatformPostPreview
                platforms={
                  selected.platforms.length
                    ? selected.platforms
                    : [selected.platform]
                }
                caption={selected.text}
                captionHtml={selected.html}
                images={selected.mediaUrls.filter(
                  (u) => isPreviewableImageUrl(u) || isVideoUrl(u)
                )}
                canvaUrl={
                  isCanvaUrl(selected.mediaUrl) ? selected.mediaUrl : null
                }
              />
              <div className="flex flex-wrap gap-2">
                {selected.platforms.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700"
                  >
                    <PlatformBadge name={p} />
                    {p}
                  </span>
                ))}
                <StatusPill status={selected.status} />
              </div>
              {!memberView &&
              selected.source === "hub" &&
              selected.statusValue &&
              selected.statusValue !== "published" ? (
                <div>
                  <label className="label">Status</label>
                  <SearchSelect
                    className="field"
                    value={selected.statusValue}
                    disabled={savingStatus}
                    onChange={(status) =>
                      void updateHubStatus(
                        selected.id,
                        status as ContentStatus
                      )
                    }
                    options={selectOptionsWithCurrent(
                      statusOptions,
                      selected.statusValue
                    )}
                  />
                  <p className="mt-1 text-xs text-muted">
                    Approved sends a Facebook draft to Planable with the due date.
                    Add LinkedIn and Instagram there, then schedule, approve and publish.
                  </p>
                </div>
              ) : null}
              {!memberView && selected.source === "hub" ? (
                <>
                  <PostShareControls
                    contentId={selected.id}
                    enabled={selected.shareEnabled === true}
                    shareToken={selected.shareToken}
                    clientEnabled={selected.clientShareEnabled === true}
                    clientShareToken={selected.clientShareToken}
                    onUpdated={(next) => {
                      setPosts((prev) =>
                        prev.map((p) =>
                          p.id === selected.id
                            ? {
                                ...p,
                                shareEnabled: next.share_enabled,
                                shareToken: next.share_token,
                                clientShareEnabled: next.client_share_enabled,
                                clientShareToken: next.client_share_token,
                              }
                            : p
                        )
                      );
                    }}
                  />
                  {selected.shareLatestApprovedBy ? (
                    <p className="text-xs text-muted">
                      Latest share response:{" "}
                      {selected.shareLatestDecision === "approved"
                        ? "Approved"
                        : selected.shareLatestDecision === "changes_requested"
                          ? "Changes requested"
                          : "Response"}{" "}
                      by {selected.shareLatestApprovedBy}
                    </p>
                  ) : null}
                  <ShareReviewPanel
                    targetType="content"
                    targetId={selected.id}
                    onApplied={(payload) => {
                      setPosts((prev) =>
                        prev.map((p) =>
                          p.id === selected.id
                            ? {
                                ...p,
                                text:
                                  payload.caption !== undefined
                                    ? payload.caption
                                    : p.text,
                                html:
                                  payload.caption !== undefined
                                    ? payload.caption
                                    : p.html,
                                mediaUrls: payload.asset_url
                                  ? payload.asset_url
                                      .split(/\r?\n/)
                                      .map((u) => u.trim())
                                      .filter(Boolean)
                                  : p.mediaUrls,
                                mediaUrl: payload.asset_url
                                  ? payload.asset_url
                                      .split(/\r?\n/)
                                      .map((u) => u.trim())
                                      .filter(Boolean)[0] || null
                                  : p.mediaUrl,
                              }
                            : p
                        )
                      );
                    }}
                  />
                </>
              ) : null}
              <p className="text-sm text-muted">
                {selected.scheduledAt
                  ? format(
                      parseISO(selected.scheduledAt),
                      "EEEE d MMMM yyyy · HH:mm"
                    )
                  : "Unscheduled — no calendar date"}
              </p>
              {!memberView &&
              selected.source === "hub" &&
              selected.scheduledAt &&
              canParkAsIdea(selected) ? (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={parkingId === selected.id}
                  onClick={() => void parkHubPost(selected.id)}
                >
                  {parkingId === selected.id ? "Moving…" : "Hold without a date"}
                </button>
              ) : null}
              {!memberView ? (
                <p className="text-xs text-muted">
                  Source:{" "}
                  {selected.source === "planable" ? "Planable" : "Hub Content"}
                </p>
              ) : null}
              </div>
        </RecordDrawer>
      ) : null}
      {memberView && suggestOpen ? (
        <SuggestPostModal
          key={editingIdea?.id ?? "new"}
          idea={editingIdea}
          onClose={() => {
            setSuggestOpen(false);
            setEditingIdea(null);
          }}
          onSaved={() => {
            setSuggestOpen(false);
            setEditingIdea(null);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}
