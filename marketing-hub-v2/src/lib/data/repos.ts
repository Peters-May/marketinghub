import {
  emptyAttendanceOpsFields,
  type EventAttendanceOpsFields,
} from "@/lib/events/attendance-checklist";
import {
  emptyPlannerFields,
  plannerFieldsFromBody,
  readPlannerFields,
  suggestPlannerSlug,
  type PlannerFields,
} from "@/lib/events/planner";
import { isPressRelease } from "@/lib/pr/pipeline";
import {
  normalizePrCoverageChannel,
  parseDomainAuthority,
  parseOptionalMetric,
} from "@/lib/pr/coverage-channel";
import {
  ensureCoverageReportShareToken,
  normalizePrCoverageReport,
  normalizePrCoverageReportItem,
  omitCoverageReportSharePatch,
  snapshotCoverageItem,
} from "@/lib/pr/coverage-report";
import { isShareToken } from "@/lib/social/post-share";
import {
  isNewsroomIndexRelease,
  isPublicReleasePage,
  type ReleaseEditorStatus,
} from "@/lib/pr/release-document";
import {
  PRESS_PITCH_TEMPLATE_ID,
  pressPitchTemplateRecord,
} from "@/lib/pr/pitch-email";
import { uid } from "@/lib/utils";
import { emailCampaignCategory } from "@/lib/email/category";
import { normalizeEmailDesign } from "@/lib/email/design";
import { normalizeTopicOptOuts } from "@/lib/email/preferences";
import {
  buildRecipientIndex,
  countEmailRecipients,
  matchEmailRecipients,
} from "@/lib/email/recipients";
import {
  HUB_ACCESS_ROLE_ORDER,
  normalizeHubAccessRole,
} from "@/lib/auth/roles";
import { matchOwnerUserId, loadOwnerDirectory } from "@/lib/identity/owners";
import {
  forgetRemoteStore,
  readStore,
  readStoreFresh,
  updateStore,
} from "@/lib/store/local";
import {
  canClaimSend,
  holdsSend,
  SEND_HEARTBEAT_MS,
  SEND_LOCK_MS,
  sendHeartbeatAt,
  type ClaimRule,
} from "@/lib/email/send-lock";
import { statusForThemeQuarter } from "@/lib/themes/calendar";
import { createServiceClient, hasServiceRoleKey } from "@/lib/supabase/admin";
import {
  clearContactUserLinks,
  deleteContactRecords,
  getContactRecord,
  getContactRecordByEmail,
  getContactRecordByUserId,
  listContactRecords,
  listContactRecordsByEmails,
  revokeStoredConsent,
  upsertContactRecords,
  upsertPortalMembers,
} from "@/lib/data/contact-records";
import {
  hasEmailEventRow,
  listEmailStatKeyRows,
} from "@/lib/email/stat-keys";
import { clothingProductById } from "@/lib/merch/north-sails";
import {
  normalizeMerchOrderItems,
  syncMerchOrderPrimaryFields,
} from "@/lib/merch/order-items";
import { effectiveProductLabel } from "@/lib/merch/product-images";
import {
  decryptCredentialSecret,
  encryptCredentialSecret,
} from "@/lib/security/credentials-crypto";
import type {
  AccessRequest,
  Advertisement,
  AssistantReview,
  AssistantReviewOutcome,
  AwardEntry,
  BudgetLine,
  BudgetPayment,
  Contact,
  ContentItem,
  ContentStatus,
  EventAttendance,
  EventAttendanceStatus,
  EventContentLink,
  EventItem,
  HubAccessRole,
  HubTask,
  HubUser,
  MerchCatalogueImage,
  MerchInventoryItem,
  MerchIssuedPerson,
  MerchOrder,
  PaidCampaign,
  PlatformCredential,
  PressReleaseDocument,
  QuarterlyTheme,
  ReportLink,
  ResourceLink,
  Sponsorship,
  SponsorshipStatus,
  StaffRequest,
  ThemeMainContent,
  ThemeOffshoot,
  MediaList,
  PrPitch,
  PrPitchStatus,
  PrCoverage,
  PrCoverageChannel,
  PrCoverageReport,
  PrCoverageReportItem,
  PrCoverageSentiment,
  PrMonitorQuery,
  PrMonitorMention,
  PrMonitorMentionStatus,
  PrMonitorSettings,
  NewsroomSettings,
  EmailSettings,
  EmailTemplate,
  EmailAudience,
  EmailAudienceFilter,
  EmailCampaign,
  EmailCampaignStatus,
  EmailCampaignStats,
  EmailSuppression,
  EmailSuppressionReason,
  EmailEvent,
  EmailEventKind,
  EmailGalleryImage,
  ShareAudience,
  ShareReviewDecision,
  ShareReviewResponse,
  ShareReviewTargetType,
} from "@/lib/types";
import {
  capAssistantReviews,
  normalizeAssistantReview,
} from "@/lib/ai/assistant-reviews";
import type { AssistantMode } from "@/lib/ai/assistant-shared";
import { normalizeNewsroomSettings } from "@/lib/pr/newsroom-settings";
import { normalizeEmailSettings } from "@/lib/email/email-settings";
import {
  compareMentionsByDate,
  normalizeMonitorMention,
} from "@/lib/pr/mention-normalize";
import { normalizeMonitorSettings } from "@/lib/pr/monitor-settings";

export const EMPTY_EMAIL_CAMPAIGN_STATS: EmailCampaignStats = {
  recipients: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  bounced: 0,
  complained: 0,
  unsubscribed: 0,
};

function nowIso() {
  return new Date().toISOString();
}

/** Company checkbox follows a named attendee. Does not clear the box when people drop off. */
function checkWeAreAttending(events: EventItem[], eventId: string) {
  const event = events.find((item) => item.id === eventId);
  if (!event || event.pm_attending) return;
  event.pm_attending = true;
  event.updated_at = nowIso();
}

/** Backfill Planable sync fields for older hub_store rows. */
export function withContentPlanableDefaults(
  item: ContentItem
): ContentItem {
  return {
    ...item,
    planable_post_id: item.planable_post_id ?? "",
    planable_group_id: item.planable_group_id ?? "",
    planable_page_ids: Array.isArray(item.planable_page_ids)
      ? item.planable_page_ids
      : [],
    last_synced_at: item.last_synced_at ?? null,
    sync_source: item.sync_source ?? "",
    share_token: item.share_token ?? "",
    share_enabled: item.share_enabled === true,
    client_share_token: item.client_share_token ?? "",
    client_share_enabled: item.client_share_enabled === true,
    share_latest_decision: item.share_latest_decision ?? "",
    share_latest_approved_by: item.share_latest_approved_by ?? "",
    share_latest_responded_at: item.share_latest_responded_at ?? null,
    pin_homepage: item.pin_homepage === true,
    in_slider: item.in_slider === true,
    newsroom_name: item.newsroom_name,
    pr_location: item.pr_location ?? "",
    pr_boilerplate: item.pr_boilerplate ?? "",
    pr_contact: item.pr_contact ?? "",
  };
}

export async function listEvents() {
  const store = await readStore();
  return store.events.map((event) => ({ ...emptyPlannerFields(), ...event })).sort((a, b) => {
    if (!a.starts_at && !b.starts_at) return a.title.localeCompare(b.title);
    if (!a.starts_at) return 1;
    if (!b.starts_at) return -1;
    return new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
  });
}

export async function createEvent(
  input: Omit<
    EventItem,
    | "id"
    | "created_at"
    | "updated_at"
    | keyof PlannerFields
    | keyof EventAttendanceOpsFields
  > &
    Partial<PlannerFields> &
    Partial<EventAttendanceOpsFields>,
  attendance: Array<
    Pick<EventAttendance, "user_id" | "user_name" | "attendance_status">
  > = []
) {
  const item: EventItem = {
    ...emptyPlannerFields(),
    ...emptyAttendanceOpsFields(),
    ...input,
    ...plannerFieldsFromBody({ ...input, title: input.title, starts_at: input.starts_at }),
    id: uid("evt"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  const attendanceRows: EventAttendance[] = attendance.map((person) => ({
    id: uid("att"),
    event_id: item.id,
    user_id: person.user_id,
    user_name: person.user_name,
    attendance_status: person.attendance_status,
    created_at: item.created_at,
    updated_at: item.updated_at,
  }));
  await updateStore((s) => {
    s.events.push(item);
    if (attendanceRows.length) s.event_attendance.push(...attendanceRows);
  });
  return item;
}

export async function updateEvent(
  id: string,
  patch: Partial<EventItem>
): Promise<EventItem | null> {
  const store = await updateStore((s) => {
    const idx = s.events.findIndex((e) => e.id === id);
    if (idx === -1) return;
    const next = {
      ...emptyPlannerFields(),
      ...emptyAttendanceOpsFields(),
      ...s.events[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    const planner = readPlannerFields(next);
    if (!planner.planner_slug) {
      planner.planner_slug = suggestPlannerSlug(next.title, next.starts_at);
    }
    if (!next.starts_at && planner.date_status === "confirmed") {
      planner.date_status = "tbc";
    }
    s.events[idx] = { ...next, ...planner };
  });
  return store.events.find((event) => event.id === id) ?? null;
}

export async function deleteEvent(id: string) {
  await updateStore((s) => {
    s.events = s.events.filter((e) => e.id !== id);
    s.event_attendance = s.event_attendance.filter((a) => a.event_id !== id);
  });
}

const ATTENDANCE_STATUSES: EventAttendanceStatus[] = [
  "attending",
  "maybe",
  "not_attending",
  "interested",
];

export function isEventAttendanceStatus(
  value: unknown
): value is EventAttendanceStatus {
  return (
    typeof value === "string" &&
    ATTENDANCE_STATUSES.includes(value as EventAttendanceStatus)
  );
}

export async function listAttendanceForEvent(eventId: string) {
  const store = await readStore();
  return store.event_attendance
    .filter((a) => a.event_id === eventId)
    .sort((a, b) => a.user_name.localeCompare(b.user_name));
}

export async function listAllAttendance() {
  const store = await readStore();
  return [...store.event_attendance].sort((a, b) =>
    a.user_name.localeCompare(b.user_name)
  );
}

export async function upsertEventAttendance(input: {
  event_id: string;
  user_id: string;
  user_name: string;
  attendance_status: EventAttendanceStatus;
}) {
  let row: EventAttendance | null = null;
  await updateStore((s) => {
    const idx = s.event_attendance.findIndex(
      (a) => a.event_id === input.event_id && a.user_id === input.user_id
    );
    if (idx === -1) {
      row = {
        id: uid("att"),
        event_id: input.event_id,
        user_id: input.user_id,
        user_name: input.user_name,
        attendance_status: input.attendance_status,
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      s.event_attendance.push(row);
    } else {
      s.event_attendance[idx] = {
        ...s.event_attendance[idx],
        user_name: input.user_name || s.event_attendance[idx].user_name,
        attendance_status: input.attendance_status,
        updated_at: nowIso(),
      };
      row = s.event_attendance[idx];
    }
    if (input.attendance_status === "attending") {
      checkWeAreAttending(s.events, input.event_id);
    }
  });
  return row;
}

export async function upsertEventAttendanceMany(
  eventId: string,
  people: Array<
    Pick<EventAttendance, "user_id" | "user_name" | "attendance_status">
  >
) {
  if (!people.length) return;
  await updateStore((s) => {
    for (const person of people) {
      const idx = s.event_attendance.findIndex(
        (row) => row.event_id === eventId && row.user_id === person.user_id
      );
      if (idx === -1) {
        s.event_attendance.push({
          id: uid("att"),
          event_id: eventId,
          user_id: person.user_id,
          user_name: person.user_name,
          attendance_status: person.attendance_status,
          created_at: nowIso(),
          updated_at: nowIso(),
        });
        continue;
      }
      s.event_attendance[idx] = {
        ...s.event_attendance[idx],
        user_name: person.user_name || s.event_attendance[idx].user_name,
        attendance_status: person.attendance_status,
        updated_at: nowIso(),
      };
    }
    if (people.some((person) => person.attendance_status === "attending")) {
      checkWeAreAttending(s.events, eventId);
    }
  });
}

/** Check We are attending wherever someone is already marked attending. */
export async function markEventsWeAreAttending() {
  const titles: string[] = [];
  await updateStore((s) => {
    const going = new Set(
      s.event_attendance
        .filter((row) => row.attendance_status === "attending")
        .map((row) => row.event_id)
    );
    for (const event of s.events) {
      if (!going.has(event.id) || event.pm_attending) continue;
      event.pm_attending = true;
      event.updated_at = nowIso();
      titles.push(event.title);
    }
  });
  return titles;
}

export async function deleteEventAttendance(eventId: string, userId: string) {
  await updateStore((s) => {
    s.event_attendance = s.event_attendance.filter(
      (a) => !(a.event_id === eventId && a.user_id === userId)
    );
  });
}

export async function listEventContentLinks() {
  const store = await readStore();
  return [...(store.event_content ?? [])];
}

export async function linkEventContent(eventId: string, contentId: string) {
  let row: EventContentLink | null = null;
  await updateStore((s) => {
    if (!s.event_content) s.event_content = [];
    const existing = s.event_content.find(
      (link) => link.event_id === eventId && link.content_id === contentId
    );
    if (existing) {
      row = existing;
      return;
    }
    row = {
      id: uid("ecl"),
      event_id: eventId,
      content_id: contentId,
      created_at: nowIso(),
    };
    s.event_content.push(row);
  });
  return row;
}

export async function unlinkEventContent(id: string) {
  await updateStore((s) => {
    s.event_content = (s.event_content ?? []).filter((link) => link.id !== id);
  });
}

type ContentRpcError = { code?: string; message?: string };

function isMissingContentRpc(error: ContentRpcError): boolean {
  const message = error.message ?? "";
  return (
    error.code === "PGRST202" ||
    /hub_content_get|hub_content_replace|hub_content_insert|hub_content_delete|schema cache/i.test(
      message
    )
  );
}

function contentFromRpc(data: unknown): ContentItem | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return withContentPlanableDefaults(data as ContentItem);
}

/** One post. Undefined when the database helper is not available yet. */
async function getContentDirect(
  id: string
): Promise<ContentItem | null | undefined> {
  if (!hasServiceRoleKey()) return undefined;
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("hub_content_get", {
    p_content_id: id,
  });
  if (error) {
    if (isMissingContentRpc(error)) return undefined;
    throw new Error(error.message);
  }
  if (data == null) return null;
  return contentFromRpc(data);
}

export async function listContent() {
  const store = await readStore();
  return store.content.map(withContentPlanableDefaults);
}

export async function getContent(id: string): Promise<ContentItem | null> {
  const direct = await getContentDirect(id);
  if (direct !== undefined) return direct;
  const store = await readStore();
  const item = store.content.find((row) => row.id === id);
  return item ? withContentPlanableDefaults(item) : null;
}

/** Titles only. The email list does not need release bodies. */
export async function listContentTitles() {
  const store = await readStore();
  return (store.content ?? []).map((item) => ({
    id: item.id,
    title: item.title ?? "",
  }));
}

function isMissingShareRpc(error: { code?: string; message?: string }): boolean {
  const message = error.message ?? "";
  return (
    error.code === "PGRST202" ||
    /hub_set_content_share|hub_content_by_share_token|hub_append_share_review|schema cache/i.test(
      message
    )
  );
}

export type ShareAudienceParam = "staff" | "client";

/** Turn an unlisted staff or client approval link on or off. Token stays for restore. */
export async function setContentPostShare(
  id: string,
  enabled: boolean,
  audience: ShareAudienceParam = "staff"
): Promise<{ share_token: string; share_enabled: boolean } | null> {
  const { generateShareToken, isShareToken } = await import(
    "@/lib/social/post-share"
  );
  const { isSocialContentItem } = await import("@/lib/data/normalize");

  if (audience === "staff") {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_set_content_share", {
      p_content_id: id,
      p_enabled: enabled,
      p_new_token: generateShareToken(),
      p_audience: "staff",
    });
    if (!error && data && typeof data === "object") {
      const row = data as { share_token?: string; share_enabled?: boolean };
      const share_token = String(row.share_token ?? "");
      if (isShareToken(share_token)) {
        return { share_token, share_enabled: row.share_enabled === true };
      }
      return null;
    }
    if (error && !isMissingShareRpc(error)) {
      throw new Error(error.message);
    }
  } else {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_set_content_share", {
      p_content_id: id,
      p_enabled: enabled,
      p_new_token: generateShareToken(),
      p_audience: "client",
    });
    if (!error && data && typeof data === "object") {
      const row = data as { share_token?: string; share_enabled?: boolean };
      const share_token = String(row.share_token ?? "");
      if (isShareToken(share_token)) {
        return { share_token, share_enabled: row.share_enabled === true };
      }
      return null;
    }
    if (error && !isMissingShareRpc(error)) {
      throw new Error(error.message);
    }
  }

  let result: { share_token: string; share_enabled: boolean } | null = null;
  await updateStore((s) => {
    const idx = s.content.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const current = withContentPlanableDefaults(s.content[idx]);
    if (!isSocialContentItem(current)) return;
    if (audience === "client") {
      const share_token = isShareToken(current.client_share_token ?? "")
        ? current.client_share_token!
        : generateShareToken();
      s.content[idx] = {
        ...current,
        client_share_token: share_token,
        client_share_enabled: enabled,
        updated_at: nowIso(),
      };
      result = { share_token, share_enabled: enabled };
      return;
    }
    const share_token = isShareToken(current.share_token ?? "")
      ? current.share_token!
      : generateShareToken();
    s.content[idx] = {
      ...current,
      share_token,
      share_enabled: enabled,
      updated_at: nowIso(),
    };
    result = { share_token, share_enabled: enabled };
  });
  return result;
}

/** Public approval preview. Null when the token is unknown or the link is off. */
export async function getPublicPostByShareToken(token: string) {
  const { isShareToken, toPublicSocialPreview } = await import(
    "@/lib/social/post-share"
  );
  const trimmed = token.trim();
  if (!isShareToken(trimmed)) return null;

  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("hub_content_by_share_token", {
    p_token: trimmed,
  });
  if (!error) {
    if (!data || typeof data !== "object") return null;
    return toPublicSocialPreview(
      withContentPlanableDefaults(data as ContentItem),
      trimmed
    );
  }
  if (!isMissingShareRpc(error)) throw new Error(error.message);

  const store = await readStore();
  const item = store.content
    .map(withContentPlanableDefaults)
    .find((c) => {
      if (c.share_enabled && c.share_token === trimmed) return true;
      if (c.client_share_enabled && c.client_share_token === trimmed) return true;
      return false;
    });
  if (!item) return null;
  return toPublicSocialPreview(item, trimmed);
}

export async function listShareReviewsForTarget(
  target_type: ShareReviewTargetType,
  target_id: string
): Promise<ShareReviewResponse[]> {
  const store = await readStore();
  const { normalizeShareReview } = await import("@/lib/share/review");
  return (store.share_reviews ?? [])
    .map((row) => normalizeShareReview(row))
    .filter((row): row is ShareReviewResponse => !!row)
    .filter((row) => row.target_type === target_type && row.target_id === target_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function mirrorLatestShareReview(
  target:
    | ContentItem
    | EmailCampaign
    | EmailTemplate,
  review: ShareReviewResponse
) {
  target.share_latest_decision = review.decision;
  target.share_latest_approved_by = review.approved_by_name;
  target.share_latest_responded_at = review.created_at;
}

/** Resolve a live share token to a content or email draft target. */
export async function resolveShareTargetByToken(token: string): Promise<{
  audience: ShareAudience;
  target_type: ShareReviewTargetType;
  target_id: string;
  title: string;
  caption: string;
  subject: string;
  hubPath: string;
} | null> {
  const { isShareToken, toPublicSocialPreview } = await import(
    "@/lib/social/post-share"
  );
  const { matchShareAudience, hubPathForShareTarget } = await import(
    "@/lib/share/review"
  );
  const trimmed = token.trim();
  if (!isShareToken(trimmed)) return null;

  const store = await readStore();
  for (const raw of store.content ?? []) {
    const item = withContentPlanableDefaults(raw);
    const audience = matchShareAudience({
      token: trimmed,
      staffToken: item.share_token,
      staffEnabled: item.share_enabled,
      clientToken: item.client_share_token,
      clientEnabled: item.client_share_enabled,
    });
    if (!audience) continue;
    const preview = toPublicSocialPreview(item, trimmed);
    if (!preview) continue;
    return {
      audience,
      target_type: "content",
      target_id: item.id,
      title: preview.title,
      caption: preview.caption,
      subject: "",
      hubPath: hubPathForShareTarget("content", item.id),
    };
  }

  for (const row of store.email_campaigns ?? []) {
    const campaign = normalizeEmailCampaign(row);
    const audience = matchShareAudience({
      token: trimmed,
      staffToken: campaign.share_token,
      staffEnabled: campaign.share_enabled,
      clientToken: campaign.client_share_token,
      clientEnabled: campaign.client_share_enabled,
    });
    if (!audience) continue;
    return {
      audience,
      target_type: "email_campaign",
      target_id: campaign.id,
      title: campaign.title,
      caption: "",
      subject: campaign.subject,
      hubPath: hubPathForShareTarget("email_campaign", campaign.id),
    };
  }

  for (const row of store.email_templates ?? []) {
    const template = normalizeEmailTemplate(row);
    const audience = matchShareAudience({
      token: trimmed,
      staffToken: template.share_token,
      staffEnabled: template.share_enabled,
      clientToken: template.client_share_token,
      clientEnabled: template.client_share_enabled,
    });
    if (!audience) continue;
    return {
      audience,
      target_type: "email_template",
      target_id: template.id,
      title: template.name,
      caption: "",
      subject: template.subject_default,
      hubPath: hubPathForShareTarget("email_template", template.id),
    };
  }

  return null;
}

export async function appendShareReview(input: {
  token: string;
  decision: ShareReviewDecision;
  amended_caption?: string;
  amended_subject?: string;
  notes?: string;
  tagged_people?: { name: string; email?: string }[];
  added_image_urls?: string[];
  approved_by_name: string;
  approved_by_email?: string;
  approved_by_role?: string;
}): Promise<ShareReviewResponse | null> {
  const target = await resolveShareTargetByToken(input.token);
  if (!target) return null;

  const { normalizeShareReview, normalizeTaggedPeople, normalizeImageUrls } =
    await import("@/lib/share/review");

  const review = normalizeShareReview({
    id: uid("srev"),
    target_type: target.target_type,
    target_id: target.target_id,
    audience: target.audience,
    decision: input.decision,
    original_caption: target.caption,
    original_subject: target.subject,
    amended_caption:
      input.amended_caption !== undefined
        ? String(input.amended_caption)
        : target.caption,
    amended_subject:
      input.amended_subject !== undefined
        ? String(input.amended_subject)
        : target.subject,
    notes: String(input.notes ?? "").trim(),
    tagged_people: normalizeTaggedPeople(input.tagged_people),
    added_image_urls: normalizeImageUrls(input.added_image_urls),
    approved_by_name: String(input.approved_by_name ?? "").trim(),
    approved_by_email: String(input.approved_by_email ?? "").trim(),
    approved_by_role: String(input.approved_by_role ?? "").trim(),
    created_at: nowIso(),
  });
  if (!review) return null;

  await updateStore((s) => {
    if (!s.share_reviews) s.share_reviews = [];
    s.share_reviews.push(review);
    if (s.share_reviews.length > 500) {
      s.share_reviews = s.share_reviews.slice(-500);
    }

    if (review.target_type === "content") {
      const idx = s.content.findIndex((c) => c.id === review.target_id);
      if (idx !== -1) {
        const current = withContentPlanableDefaults(s.content[idx]);
        mirrorLatestShareReview(current, review);
        s.content[idx] = { ...current, updated_at: nowIso() };
      }
    } else if (review.target_type === "email_campaign") {
      if (!s.email_campaigns) s.email_campaigns = [];
      const idx = s.email_campaigns.findIndex((c) => c.id === review.target_id);
      if (idx !== -1) {
        const current = normalizeEmailCampaign(s.email_campaigns[idx]);
        mirrorLatestShareReview(current, review);
        s.email_campaigns[idx] = {
          ...current,
          updated_at: nowIso(),
        };
      }
    } else if (review.target_type === "email_template") {
      if (!s.email_templates) s.email_templates = [];
      const idx = s.email_templates.findIndex((c) => c.id === review.target_id);
      if (idx !== -1) {
        const current = normalizeEmailTemplate(s.email_templates[idx]);
        mirrorLatestShareReview(current, review);
        s.email_templates[idx] = {
          ...current,
          updated_at: nowIso(),
        };
      }
    }
  });

  return review;
}

/** Apply amended caption / subject / images from a review into the live Hub record. */
export async function applyShareReview(
  reviewId: string,
  options: { applyCopy?: boolean; applyImages?: boolean } = {}
): Promise<{
  content?: ContentItem;
  campaign?: EmailCampaign;
  template?: EmailTemplate;
} | null> {
  const applyCopy = options.applyCopy !== false;
  const applyImages = options.applyImages === true;
  const store = await readStore();
  const { normalizeShareReview } = await import("@/lib/share/review");
  const review = (store.share_reviews ?? [])
    .map((row) => normalizeShareReview(row))
    .find((row) => row && row.id === reviewId);
  if (!review) return null;

  if (review.target_type === "content") {
    const existing = await getContent(review.target_id);
    if (!existing) return null;
    const patch: Partial<ContentItem> = {};
    if (applyCopy && review.amended_caption.trim()) {
      patch.caption = review.amended_caption;
    }
    if (applyImages && review.added_image_urls.length) {
      const existingUrls = (existing.asset_url || "")
        .split(/\r?\n/)
        .map((u) => u.trim())
        .filter(Boolean);
      const merged = [...existingUrls];
      for (const url of review.added_image_urls) {
        if (!merged.includes(url)) merged.push(url);
      }
      patch.asset_url = merged.join("\n");
    }
    const updated = await updateContent(review.target_id, patch);
    return updated ? { content: updated } : null;
  }

  if (review.target_type === "email_campaign") {
    const patch: Partial<EmailCampaign> = {};
    if (applyCopy && review.amended_subject.trim()) {
      patch.subject = review.amended_subject;
    }
    const updated = await updateEmailCampaign(review.target_id, patch);
    return updated ? { campaign: updated } : null;
  }

  if (review.target_type === "email_template") {
    const patch: Partial<EmailTemplate> = {};
    if (applyCopy && review.amended_subject.trim()) {
      patch.subject_default = review.amended_subject;
    }
    const updated = await updateEmailTemplate(review.target_id, patch);
    return updated ? { template: updated } : null;
  }

  return null;
}

export async function createContent(
  input: Omit<ContentItem, "id" | "created_at" | "updated_at">
) {
  const item: ContentItem = {
    ...input,
    id: uid("cnt"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_content_insert", {
      p_item: item,
    });
    if (!error) {
      forgetRemoteStore();
      const stored = contentFromRpc(data);
      if (!stored) throw new Error("Could not save content");
      return stored;
    }
    if (!isMissingContentRpc(error)) throw new Error(error.message);
  }
  await updateStore((s) => {
    s.content.push(item);
  });
  return item;
}

export async function updateContent(
  id: string,
  patch: Partial<ContentItem>
): Promise<ContentItem | null> {
  const existing = await getContentDirect(id);
  if (existing) {
    const next: ContentItem = {
      ...existing,
      ...patch,
      id,
      updated_at: nowIso(),
    };
    if (hasServiceRoleKey()) {
      const supabase = createServiceClient();
      const { data, error } = await supabase.rpc("hub_content_replace", {
        p_item: next,
      });
      if (!error) {
        forgetRemoteStore();
        return contentFromRpc(data);
      }
      if (!isMissingContentRpc(error)) throw new Error(error.message);
    }
  } else if (existing === null) {
    return null;
  }

  let updated: ContentItem | null = null;
  await updateStore((s) => {
    const idx = s.content.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const next: ContentItem = {
      ...withContentPlanableDefaults(s.content[idx]),
      ...patch,
      id,
      updated_at: nowIso(),
    };
    s.content[idx] = next;
    updated = next;
  });
  return updated;
}

export async function setNewsroomPlacement(
  id: string,
  patch: {
    pin_homepage?: boolean;
    in_slider?: boolean;
    newsroom_name?: string;
  }
): Promise<ContentItem | null> {
  let updated: ContentItem | null = null;
  await updateStore((s) => {
    if (patch.pin_homepage === true) {
      s.content = s.content.map((c) =>
        c.id === id ? c : { ...c, pin_homepage: false }
      );
    }
    const idx = s.content.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const next = withContentPlanableDefaults({
      ...s.content[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    });
    s.content[idx] = next;
    updated = next;
  });
  return updated;
}

export async function savePressRelease(input: {
  id?: string;
  title: string;
  caption: string;
  notes: string;
  due_date: string | null;
  asset_url: string;
  pr_location: string;
  pr_boilerplate: string;
  pr_contact: string;
  pr_document: PressReleaseDocument;
  status: ReleaseEditorStatus;
  owner: string;
  newsroom_title: string;
  placement: "newsroom" | "standalone";
  pin_homepage: boolean;
  in_slider: boolean;
}): Promise<ContentItem | null> {
  const stamp = nowIso();
  const onNewsroom = input.placement !== "standalone";
  const newsroomName = onNewsroom ? input.newsroom_title || undefined : "";
  const pin = onNewsroom && input.pin_homepage;
  const slider = onNewsroom && input.in_slider;

  if (!input.id) {
    const item: ContentItem = {
      id: uid("cnt"),
      title: input.title,
      channel: ["PR"],
      content_type: "PR",
      owner: input.owner,
      due_date: input.due_date,
      deadline_date: null,
      status: input.status,
      category: "press release",
      priority: "",
      website: "",
      caption: input.caption,
      theme_id: null,
      planable_url: "",
      planable_post_id: "",
      planable_group_id: "",
      planable_page_ids: [],
      last_synced_at: null,
      sync_source: "",
      asset_url: input.asset_url,
      notes: input.notes,
      pin_homepage: pin,
      in_slider: slider,
      newsroom_name: newsroomName,
      pr_location: input.pr_location,
      pr_boilerplate: input.pr_boilerplate,
      pr_contact: input.pr_contact,
      pr_document: input.pr_document,
      created_at: stamp,
      updated_at: stamp,
    };
    await updateStore((s) => {
      if (pin) {
        s.content = s.content.map((row) => ({ ...row, pin_homepage: false }));
      }
      s.content.push(item);
    });
    return item;
  }

  let updated: ContentItem | null = null;
  await updateStore((s) => {
    const idx = s.content.findIndex((c) => c.id === input.id);
    if (idx === -1) return;
    const existing = withContentPlanableDefaults(s.content[idx]);
    if (!isPressRelease(existing)) return;
    if (pin) {
      s.content = s.content.map((row) =>
        row.id === input.id ? row : { ...row, pin_homepage: false }
      );
    }
    const next: ContentItem = {
      ...existing,
      title: input.title,
      caption: input.caption,
      notes: input.notes,
      due_date: input.due_date,
      asset_url: input.asset_url,
      pr_location: input.pr_location,
      pr_boilerplate: input.pr_boilerplate,
      pr_contact: input.pr_contact,
      pr_document: input.pr_document,
      status: input.status,
      pin_homepage: pin,
      in_slider: slider,
      newsroom_name: newsroomName,
      category: existing.category || "press release",
      content_type: existing.content_type || "PR",
      channel: existing.channel.length > 0 ? existing.channel : ["PR"],
      updated_at: stamp,
    };
    const nextIdx = s.content.findIndex((c) => c.id === input.id);
    if (nextIdx === -1) return;
    s.content[nextIdx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteContent(id: string) {
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { error } = await supabase.rpc("hub_content_delete", {
      p_content_id: id,
    });
    if (!error) {
      forgetRemoteStore();
      return;
    }
    if (!isMissingContentRpc(error)) throw new Error(error.message);
  }
  await updateStore((s) => {
    s.content = s.content.filter((c) => c.id !== id);
  });
}

export async function moveContentStatus(id: string, status: ContentStatus) {
  return updateContent(id, { status });
}

export async function listSponsorships() {
  const store = await readStore();
  // Backfill kind / ownership fields for older rows
  let changed = false;
  const items = store.sponsorships.map((s) => {
    let next = s;
    if (s.kind !== "sponsorship" && s.kind !== "membership") {
      changed = true;
      next = { ...next, kind: "sponsorship" as const };
    }
    if (
      next.membership_type !== "membership" &&
      next.membership_type !== "directory_listing"
    ) {
      changed = true;
      next = { ...next, membership_type: "membership" as const };
    }
    if (next.created_by === undefined || next.created_by_user_id === undefined) {
      changed = true;
      next = {
        ...next,
        created_by: next.created_by ?? "",
        created_by_user_id: next.created_by_user_id ?? null,
      };
    }
    return next;
  });
  if (changed) {
    await updateStore((st) => {
      st.sponsorships = items;
    });
  }
  return items;
}

export async function createSponsorship(
  input: Omit<Sponsorship, "id" | "created_at" | "updated_at">
) {
  const item: Sponsorship = {
    ...input,
    id: uid("spn"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.sponsorships.push(item);
  });
  return item;
}

export async function getSponsorship(id: string) {
  const store = await readStore();
  const item = store.sponsorships.find((c) => c.id === id);
  if (!item) return null;
  if (item.kind !== "membership" && item.kind !== "sponsorship") {
    return {
      ...item,
      kind: "sponsorship" as const,
      membership_type: "membership" as const,
    };
  }
  if (
    item.membership_type !== "membership" &&
    item.membership_type !== "directory_listing"
  ) {
    return { ...item, membership_type: "membership" as const };
  }
  return item;
}

export async function updateSponsorship(
  id: string,
  patch: Partial<Sponsorship>
) {
  let updated: Sponsorship | null = null;
  await updateStore((s) => {
    const idx = s.sponsorships.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.sponsorships[idx] = {
      ...s.sponsorships[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.sponsorships[idx];
  });
  return updated;
}

export async function deleteSponsorship(id: string) {
  await updateStore((s) => {
    s.sponsorships = s.sponsorships.filter((c) => c.id !== id);
  });
}

export async function setSponsorshipStatus(
  id: string,
  status: SponsorshipStatus
) {
  return updateSponsorship(id, { status });
}

export async function listContacts() {
  const rows = await listContactRecords();
  if (rows) return rows.map(normalizeContact);
  const store = await readStore();
  return store.contacts.map(normalizeContact);
}

/** A handful of contacts by address. Does not page the whole contact table. */
export async function listContactsByEmails(emails: string[]): Promise<Contact[]> {
  const needles = [
    ...new Set(
      emails
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  if (needles.length === 0) return [];

  const rows = await listContactRecordsByEmails(needles);
  if (rows) return rows.map((contact) => normalizeContact(contact));

  const wanted = new Set(needles);
  const store = await readStore();
  return store.contacts
    .filter((contact) =>
      wanted.has((contact.email || "").trim().toLowerCase())
    )
    .map(normalizeContact);
}

/** Resolve display names for a few report addresses without loading every contact. */
export async function listContactNamesByEmails(
  emails: string[]
): Promise<Array<{ email: string; name: string }>> {
  const needles = [
    ...new Set(
      emails
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  if (needles.length === 0) return [];

  const rows = await listContactRecordsByEmails(needles);
  if (rows) {
    return rows
      .map((contact) => normalizeContact(contact))
      .map((contact) => ({
        email: (contact.email || "").trim().toLowerCase(),
        name: (contact.name || "").trim(),
      }))
      .filter((row) => row.email && row.name);
  }

  const wanted = new Set(needles);
  const store = await readStore();
  const out: Array<{ email: string; name: string }> = [];
  for (const contact of store.contacts) {
    const email = (contact.email || "").trim().toLowerCase();
    if (!wanted.has(email)) continue;
    const name = (contact.name || "").trim();
    if (!name) continue;
    out.push({ email, name });
  }
  return out;
}

function asBoolFlag(value: unknown): boolean {
  return value === true || value === "true";
}

function normalizeContact(c: Contact): Contact {
  return {
    ...c,
    kind: c.kind === "company" ? "company" : "person",
    website: c.website ?? "",
    services: c.services ?? "",
    user_id: c.user_id ?? null,
    is_press: asBoolFlag(c.is_press),
    is_spokesperson: asBoolFlag(c.is_spokesperson),
    photo_url: typeof c.photo_url === "string" ? c.photo_url.trim() : "",
    beat: c.beat ?? "",
    outlet: c.outlet ?? "",
    country: c.country ?? "",
    preferred_topics: c.preferred_topics ?? "",
    last_contacted_at: c.last_contacted_at ?? null,
    marketing_consent:
      c.marketing_consent === true
        ? true
        : c.marketing_consent === false
          ? false
          : null,
    email_topic_opt_outs: normalizeTopicOptOuts(c.email_topic_opt_outs),
    portal_contact_id: c.portal_contact_id ?? null,
  };
}

export async function getContact(id: string) {
  const direct = await getContactRecord(id);
  if (direct !== undefined) return direct ? normalizeContact(direct) : null;
  const store = await readStore();
  const c = store.contacts.find((x) => x.id === id);
  return c ? normalizeContact(c) : null;
}

export async function getContactByUserId(userId: string) {
  const direct = await getContactRecordByUserId(userId);
  if (direct !== undefined) return direct ? normalizeContact(direct) : null;
  const contacts = await listContacts();
  return contacts.find((c) => c.user_id === userId) ?? null;
}

export async function getContactByEmail(email: string) {
  const needle = email.trim().toLowerCase();
  if (!needle) return null;
  const direct = await getContactRecordByEmail(needle);
  if (direct !== undefined) return direct ? normalizeContact(direct) : null;
  const contacts = await listContacts();
  return (
    contacts.find((c) => c.email.trim().toLowerCase() === needle) ?? null
  );
}

/**
 * Link a hub user to at most one contact. Pass null to unlink.
 * Clears the link from any other contact that had this user.
 */
export async function linkUserToContact(
  userId: string,
  contactId: string | null
) {
  const cleared = await clearContactUserLinks(userId, contactId ?? undefined);
  if (cleared) {
    if (!contactId) return null;
    return updateContact(contactId, { user_id: userId });
  }
  let linked: Contact | null = null;
  await updateStore((s) => {
    for (let i = 0; i < s.contacts.length; i++) {
      const c = normalizeContact(s.contacts[i]);
      if (c.user_id === userId) {
        s.contacts[i] = { ...c, user_id: null, updated_at: nowIso() };
      }
    }
    if (!contactId) return;
    const idx = s.contacts.findIndex((c) => c.id === contactId);
    if (idx === -1) return;
    const next = {
      ...normalizeContact(s.contacts[idx]),
      user_id: userId,
      updated_at: nowIso(),
    };
    s.contacts[idx] = next;
    linked = next;
  });
  return linked;
}

/**
 * Match a hub user to a contact by email, or create a contact when missing.
 * Does not steal a contact already linked to a different user.
 */
export async function ensureContactForUser(input: {
  userId: string;
  email: string;
  full_name?: string;
  organisation?: string;
  role?: string;
  notes?: string;
  /** When false, only match/link — do not create. Default true. */
  createIfMissing?: boolean;
}): Promise<Contact | null> {
  const email = input.email.trim().toLowerCase();
  if (!input.userId || !email) return null;

  const existing = await getContactByUserId(input.userId);
  if (existing) return existing;

  const byEmail = await getContactByEmail(email);
  if (byEmail) {
    if (!byEmail.user_id || byEmail.user_id === input.userId) {
      return (await linkUserToContact(input.userId, byEmail.id)) ?? byEmail;
    }
    return null;
  }

  if (input.createIfMissing === false) return null;

  const name =
    (input.full_name ?? "").trim() || email.split("@")[0] || "Contact";
  return createContact({
    name,
    kind: "person",
    organisation: input.organisation ?? "",
    role: input.role ?? "",
    email,
    phone: "",
    website: "",
    services: "",
    tags: [],
    notes: input.notes ?? "",
    user_id: input.userId,
    is_press: false,
    beat: "",
    outlet: "",
    country: "",
    preferred_topics: "",
    last_contacted_at: null,
    marketing_consent: null,
  });
}

export async function createContact(
  input: Omit<Contact, "id" | "created_at" | "updated_at">
) {
  const item: Contact = {
    ...input,
    kind: input.kind === "company" ? "company" : "person",
    website: input.website ?? "",
    services: input.services ?? "",
    user_id: input.user_id ?? null,
    is_press: Boolean(input.is_press),
    is_spokesperson: Boolean(input.is_spokesperson),
    photo_url:
      typeof input.photo_url === "string" ? input.photo_url.trim() : "",
    beat: input.beat ?? "",
    outlet: input.outlet ?? "",
    country: input.country ?? "",
    preferred_topics: input.preferred_topics ?? "",
    last_contacted_at: input.last_contacted_at ?? null,
    marketing_consent:
      input.marketing_consent === true
        ? true
        : input.marketing_consent === false
          ? false
          : null,
    portal_contact_id: input.portal_contact_id ?? null,
    id: uid("ctc"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  if (item.user_id) {
    const cleared = await clearContactUserLinks(item.user_id);
    if (cleared && (await upsertContactRecords([item]))) return item;
  } else if (await upsertContactRecords([item])) {
    return item;
  }
  await updateStore((s) => {
    if (item.user_id) {
      for (let i = 0; i < s.contacts.length; i++) {
        const c = normalizeContact(s.contacts[i]);
        if (c.user_id === item.user_id) {
          s.contacts[i] = { ...c, user_id: null, updated_at: nowIso() };
        }
      }
    }
    s.contacts.push(item);
  });
  return item;
}

export async function updateContact(id: string, patch: Partial<Contact>) {
  const current = await getContactRecord(id);
  if (current) {
    const next = normalizeContact({
      ...current,
      ...patch,
      id,
      updated_at: nowIso(),
    });
    const nextUserId = next.user_id;
    if (nextUserId) await clearContactUserLinks(nextUserId, id);
    if (await upsertContactRecords([next])) return next;
  } else if (current === null) {
    return null;
  }
  let updated: Contact | null = null;
  await updateStore((s) => {
    const idx = s.contacts.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const nextUserId =
      patch.user_id !== undefined
        ? patch.user_id
        : normalizeContact(s.contacts[idx]).user_id;
    if (nextUserId) {
      for (let i = 0; i < s.contacts.length; i++) {
        if (i === idx) continue;
        const c = normalizeContact(s.contacts[i]);
        if (c.user_id === nextUserId) {
          s.contacts[i] = { ...c, user_id: null, updated_at: nowIso() };
        }
      }
    }
    s.contacts[idx] = {
      ...normalizeContact(s.contacts[idx]),
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.contacts[idx];
  });
  return updated;
}

export async function deleteContact(id: string) {
  if (await deleteContactRecords([id])) return;
  await updateStore((s) => {
    s.contacts = s.contacts.filter((c) => c.id !== id);
  });
}

export async function listResources() {
  const store = await readStore();
  return store.resources;
}

export async function createResource(
  input: Omit<ResourceLink, "id" | "created_at" | "updated_at">
) {
  const item: ResourceLink = {
    ...input,
    id: uid("res"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.resources.push(item);
  });
  return item;
}

export async function updateResource(
  id: string,
  patch: Partial<ResourceLink>
) {
  let updated: ResourceLink | null = null;
  await updateStore((s) => {
    const idx = s.resources.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.resources[idx] = {
      ...s.resources[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.resources[idx];
  });
  return updated;
}

export async function deleteResource(id: string) {
  await updateStore((s) => {
    s.resources = s.resources.filter((c) => c.id !== id);
  });
}

export async function listReports() {
  const store = await readStore();
  return store.reports;
}

export async function createReport(
  input: Omit<ReportLink, "id" | "created_at" | "updated_at">
) {
  const item: ReportLink = {
    ...input,
    id: uid("rpt"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.reports.push(item);
  });
  return item;
}

export async function updateReport(id: string, patch: Partial<ReportLink>) {
  let updated: ReportLink | null = null;
  await updateStore((s) => {
    const idx = s.reports.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.reports[idx] = { ...s.reports[idx], ...patch, id, updated_at: nowIso() };
    updated = s.reports[idx];
  });
  return updated;
}

export async function deleteReport(id: string) {
  await updateStore((s) => {
    s.reports = s.reports.filter((c) => c.id !== id);
  });
}

export async function listPaidCampaigns() {
  const store = await readStore();
  return [...store.paid_campaigns].sort((a, b) => {
    const aDate = a.starts_at ?? a.created_at;
    const bDate = b.starts_at ?? b.created_at;
    return bDate.localeCompare(aDate);
  });
}

export async function getPaidCampaign(id: string) {
  const store = await readStore();
  return store.paid_campaigns.find((c) => c.id === id) ?? null;
}

export async function createPaidCampaign(
  input: Omit<PaidCampaign, "id" | "created_at" | "updated_at">
) {
  const item: PaidCampaign = {
    ...input,
    id: uid("pc"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.paid_campaigns.push(item);
  });
  return item;
}

export async function updatePaidCampaign(
  id: string,
  patch: Partial<PaidCampaign>
) {
  let updated: PaidCampaign | null = null;
  await updateStore((s) => {
    const idx = s.paid_campaigns.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.paid_campaigns[idx] = {
      ...s.paid_campaigns[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.paid_campaigns[idx];
  });
  return updated;
}

export async function deletePaidCampaign(id: string) {
  await updateStore((s) => {
    s.paid_campaigns = s.paid_campaigns.filter((c) => c.id !== id);
  });
}

export async function listAdvertisements() {
  const store = await readStore();
  return [...(store.advertisements ?? [])].sort((a, b) => {
    const aDate = a.starts_at ?? a.created_at;
    const bDate = b.starts_at ?? b.created_at;
    return bDate.localeCompare(aDate);
  });
}

export async function createAdvertisement(
  input: Omit<Advertisement, "id" | "created_at" | "updated_at">
) {
  const item: Advertisement = {
    ...input,
    id: uid("ad"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.advertisements.push(item);
  });
  return item;
}

export async function updateAdvertisement(
  id: string,
  patch: Partial<Advertisement>
) {
  let updated: Advertisement | null = null;
  await updateStore((s) => {
    const idx = s.advertisements.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.advertisements[idx] = {
      ...s.advertisements[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.advertisements[idx];
  });
  return updated;
}

export async function deleteAdvertisement(id: string) {
  await updateStore((s) => {
    s.advertisements = s.advertisements.filter((c) => c.id !== id);
  });
}

function decryptCredential(item: PlatformCredential): PlatformCredential {
  return {
    ...item,
    password: decryptCredentialSecret(item.password),
  };
}

function encryptCredentialFields(
  input: Partial<PlatformCredential>
): Partial<PlatformCredential> {
  if (input.password === undefined) return input;
  return {
    ...input,
    password: encryptCredentialSecret(String(input.password)),
  };
}

export async function listPlatformCredentials() {
  const store = await readStore();
  return [...(store.platform_credentials ?? [])]
    .map(decryptCredential)
    .sort((a, b) => a.platform.localeCompare(b.platform));
}

export async function createPlatformCredential(
  input: Omit<PlatformCredential, "id" | "created_at" | "updated_at">
) {
  const encrypted = encryptCredentialFields(input) as Omit<
    PlatformCredential,
    "id" | "created_at" | "updated_at"
  >;
  const item: PlatformCredential = {
    ...encrypted,
    id: uid("cred"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.platform_credentials.push(item);
  });
  return decryptCredential(item);
}

export async function updatePlatformCredential(
  id: string,
  patch: Partial<PlatformCredential>
) {
  let updated: PlatformCredential | null = null;
  const encryptedPatch = encryptCredentialFields(patch);
  await updateStore((s) => {
    const idx = s.platform_credentials.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.platform_credentials[idx] = {
      ...s.platform_credentials[idx],
      ...encryptedPatch,
      id,
      updated_at: nowIso(),
    };
    updated = s.platform_credentials[idx];
  });
  return updated ? decryptCredential(updated) : null;
}

export async function deletePlatformCredential(id: string) {
  await updateStore((s) => {
    s.platform_credentials = s.platform_credentials.filter((c) => c.id !== id);
  });
}

export async function listThemes() {
  const store = await readStore();
  const quarterOrder = { Q1: 1, Q2: 2, Q3: 3, Q4: 4 } as const;
  return [...store.themes].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return quarterOrder[a.quarter] - quarterOrder[b.quarter];
  });
}

export async function listThemeMains(themeId?: string) {
  const store = await readStore();
  return themeId
    ? store.theme_mains.filter((m) => m.theme_id === themeId)
    : store.theme_mains;
}

export async function listThemeOffshoots(mainId?: string) {
  const store = await readStore();
  return mainId
    ? store.theme_offshoots.filter((o) => o.main_content_id === mainId)
    : store.theme_offshoots;
}

export async function createTheme(
  input: Omit<QuarterlyTheme, "id" | "created_at" | "updated_at">
) {
  const item: QuarterlyTheme = {
    ...input,
    status: statusForThemeQuarter({
      quarter: input.quarter,
      year: input.year,
    }),
    id: uid("thm"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.themes.push(item);
  });
  return item;
}

export async function updateTheme(id: string, patch: Partial<QuarterlyTheme>) {
  let updated: QuarterlyTheme | null = null;
  await updateStore((s) => {
    const idx = s.themes.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const next = {
      ...s.themes[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    next.status = statusForThemeQuarter({
      quarter: next.quarter,
      year: next.year,
    });
    s.themes[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteTheme(id: string) {
  await updateStore((s) => {
    const mainIds = s.theme_mains
      .filter((m) => m.theme_id === id)
      .map((m) => m.id);
    s.themes = s.themes.filter((t) => t.id !== id);
    s.theme_mains = s.theme_mains.filter((m) => m.theme_id !== id);
    s.theme_offshoots = s.theme_offshoots.filter(
      (o) => !mainIds.includes(o.main_content_id)
    );
  });
}

export async function createThemeMain(
  input: Omit<ThemeMainContent, "id" | "created_at" | "updated_at">
) {
  const item: ThemeMainContent = {
    ...input,
    content_id: input.content_id ?? null,
    id: uid("tmc"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.theme_mains.push(item);
  });
  return item;
}

/**
 * Create a Content row + Theme main in one store write so neither can be
 * lost to a read/modify/write race between two separate updates.
 */
export async function createThemeMainWithContent(input: {
  theme_id: string;
  title: string;
  channel: string;
  owner: string;
  status: ContentStatus;
  notes?: string;
  content_type?: string;
}): Promise<{ item: ThemeMainContent; content: ContentItem } | null> {
  const themeId = String(input.theme_id ?? "").trim();
  if (!themeId) return null;

  const now = nowIso();
  const title = input.title.trim() || "Main content";
  const channel = input.channel.trim();
  const owner = input.owner.trim();
  const notes = (input.notes ?? "").trim();
  const status = input.status;

  const content: ContentItem = {
    id: uid("cnt"),
    title,
    channel: channel ? [channel] : ["Editorial"],
    content_type: input.content_type?.trim() || "Editorial",
    owner,
    due_date: null,
    deadline_date: null,
    status,
    category: "",
    priority: "",
    website: "",
    caption: "",
    theme_id: themeId,
    planable_url: "",
    planable_post_id: "",
    planable_group_id: "",
    planable_page_ids: [],
    last_synced_at: null,
    sync_source: "",
    asset_url: "",
    notes,
    created_at: now,
    updated_at: now,
  };

  const item: ThemeMainContent = {
    id: uid("tmc"),
    theme_id: themeId,
    content_id: content.id,
    title,
    channel,
    owner,
    status,
    notes,
    created_at: now,
    updated_at: now,
  };

  let created = false;
  await updateStore((s) => {
    if (!s.themes.some((t) => t.id === themeId)) return;
    s.content.push(content);
    s.theme_mains.push(item);
    created = true;
  });
  if (!created) return null;
  return { item, content };
}

/** Create a Content table row for a theme main if missing, and return both. */
export async function ensureThemeMainContentLink(mainId: string) {
  const store = await readStore();
  const main = store.theme_mains.find((m) => m.id === mainId);
  if (!main) return null;

  if (main.content_id) {
    const existing = store.content.find((c) => c.id === main.content_id);
    if (existing) return { main, content: existing };
  }

  const now = nowIso();
  const content: ContentItem = {
    id: uid("cnt"),
    title: main.title,
    channel: main.channel ? [main.channel] : ["Editorial"],
    content_type: "Editorial",
    owner: main.owner ?? "",
    due_date: null,
    deadline_date: null,
    status: main.status,
    category: "",
    priority: "",
    website: "",
    caption: "",
    theme_id: main.theme_id,
    planable_url: "",
    planable_post_id: "",
    planable_group_id: "",
    planable_page_ids: [],
    last_synced_at: null,
    sync_source: "",
    asset_url: "",
    notes: main.notes ?? "",
    created_at: now,
    updated_at: now,
  };

  let updatedMain: ThemeMainContent | null = null;
  await updateStore((s) => {
    const idx = s.theme_mains.findIndex((m) => m.id === mainId);
    if (idx === -1) return;
    s.content.push(content);
    const next: ThemeMainContent = {
      ...s.theme_mains[idx],
      content_id: content.id,
      updated_at: now,
    };
    s.theme_mains[idx] = next;
    updatedMain = next;
  });
  if (!updatedMain) return null;
  return { main: updatedMain, content };
}

export async function updateThemeMain(
  id: string,
  patch: Partial<ThemeMainContent>
): Promise<ThemeMainContent | null> {
  let updated: ThemeMainContent | null = null;
  await updateStore((s) => {
    const idx = s.theme_mains.findIndex((m) => m.id === id);
    if (idx === -1) return;
    const next: ThemeMainContent = {
      ...s.theme_mains[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    s.theme_mains[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteThemeMain(id: string) {
  await updateStore((s) => {
    s.theme_mains = s.theme_mains.filter((m) => m.id !== id);
    s.theme_offshoots = s.theme_offshoots.filter(
      (o) => o.main_content_id !== id
    );
  });
}

export async function createThemeOffshoot(
  input: Omit<ThemeOffshoot, "id" | "created_at" | "updated_at">
) {
  const item: ThemeOffshoot = {
    ...input,
    id: uid("tof"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.theme_offshoots.push(item);
  });
  return item;
}

export async function updateThemeOffshoot(
  id: string,
  patch: Partial<ThemeOffshoot>
) {
  let updated: ThemeOffshoot | null = null;
  await updateStore((s) => {
    const idx = s.theme_offshoots.findIndex((o) => o.id === id);
    if (idx === -1) return;
    s.theme_offshoots[idx] = {
      ...s.theme_offshoots[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.theme_offshoots[idx];
  });
  return updated;
}

export async function deleteThemeOffshoot(id: string) {
  await updateStore((s) => {
    s.theme_offshoots = s.theme_offshoots.filter((o) => o.id !== id);
  });
}

type MerchRpcError = { code?: string; message?: string };

function isMissingMerchRpc(error: MerchRpcError): boolean {
  const message = error.message ?? "";
  return (
    error.code === "PGRST202" ||
    /hub_merch_slice|hub_merch_catalogue_get|hub_merch_catalogue_upsert|hub_merch_catalogue_delete|hub_merch_order_insert|schema cache/i.test(
      message
    )
  );
}

type MerchSlice = {
  merch_catalogue: MerchCatalogueImage[];
  merch_inventory: MerchInventoryItem[];
  merch_orders: MerchOrder[];
};

/** Merch collections only — avoids downloading the rest of hub_store. */
async function readMerchSliceDirect(): Promise<MerchSlice | undefined> {
  if (!hasServiceRoleKey()) return undefined;
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("hub_merch_slice");
  if (error) {
    if (isMissingMerchRpc(error)) return undefined;
    throw new Error(error.message);
  }
  if (!data || typeof data !== "object") return undefined;
  const row = data as Record<string, unknown>;
  return {
    merch_catalogue: Array.isArray(row.merch_catalogue)
      ? (row.merch_catalogue as MerchCatalogueImage[])
      : [],
    merch_inventory: Array.isArray(row.merch_inventory)
      ? (row.merch_inventory as MerchInventoryItem[])
      : [],
    merch_orders: Array.isArray(row.merch_orders)
      ? (row.merch_orders as MerchOrder[])
      : [],
  };
}

function catalogueFromRpc(data: unknown): MerchCatalogueImage | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const row = data as MerchCatalogueImage;
  if (typeof row.product_id !== "string" || !row.product_id.trim()) return null;
  return row;
}

function orderFromRpc(data: unknown): MerchOrder | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const row = data as MerchOrder;
  if (typeof row.id !== "string" || !row.id.trim()) return null;
  return row;
}

export async function listMerchOrders() {
  const slice = await readMerchSliceDirect();
  const orders = slice ? slice.merch_orders : (await readStore()).merch_orders;
  return [...orders].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getMerchOrder(id: string) {
  const orders = await listMerchOrders();
  return orders.find((o) => o.id === id) ?? null;
}

export async function createMerchOrder(
  input: Omit<MerchOrder, "id" | "created_at" | "updated_at">
) {
  const items = normalizeMerchOrderItems(input);
  const primary = syncMerchOrderPrimaryFields(items);
  const item: MerchOrder = {
    ...input,
    ...primary,
    items,
    logo: primary.logo,
    requested_for_contact_id: input.requested_for_contact_id ?? null,
    created_by_user_id: input.created_by_user_id ?? null,
    id: uid("mrc"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  const maxAttempts = 4;
  let lastRpcError: string | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (!hasServiceRoleKey()) break;
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_merch_order_insert", {
      p_item: item,
    });
    if (!error) {
      forgetRemoteStore();
      const stored = orderFromRpc(data);
      if (!stored) throw new Error("Could not save clothing request");
      return stored;
    }
    if (isMissingMerchRpc(error)) break;
    lastRpcError = error.message || "Could not save clothing request";
    const retryable =
      /lock timeout|statement timeout|canceling statement|55P03|57014|502|524|timeout/i.test(
        lastRpcError
      );
    if (!retryable || attempt === maxAttempts - 1) {
      throw new Error(lastRpcError);
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  await updateStore((s) => {
    s.merch_orders.push(item);
  });
  return item;
}

export async function updateMerchOrder(
  id: string,
  patch: Partial<MerchOrder>
) {
  let updated: MerchOrder | null = null;
  await updateStore((s) => {
    const idx = s.merch_orders.findIndex((c) => c.id === id);
    if (idx === -1) return;
    const nextPatch = { ...patch };
    delete nextPatch.id;
    if (nextPatch.items !== undefined) {
      const items = normalizeMerchOrderItems({
        ...s.merch_orders[idx],
        ...nextPatch,
        items: nextPatch.items as MerchOrder["items"],
      });
      Object.assign(nextPatch, syncMerchOrderPrimaryFields(items), { items });
    }
    const nextOwner =
      nextPatch.created_by_user_id !== undefined
        ? nextPatch.created_by_user_id
        : (s.merch_orders[idx].created_by_user_id ?? null);
    const nextContactId =
      nextPatch.requested_for_contact_id !== undefined
        ? nextPatch.requested_for_contact_id
        : (s.merch_orders[idx].requested_for_contact_id ?? null);
    s.merch_orders[idx] = {
      ...s.merch_orders[idx],
      ...nextPatch,
      id,
      requested_for_contact_id: nextContactId,
      created_by_user_id: nextOwner,
      updated_at: nowIso(),
    };
    updated = s.merch_orders[idx];
  });
  return updated;
}

export async function deleteMerchOrder(id: string) {
  await updateStore((s) => {
    s.merch_orders = s.merch_orders.filter((c) => c.id !== id);
  });
}

export async function listMerchCatalogue() {
  try {
    const slice = await readMerchSliceDirect();
    if (slice) return [...(slice.merch_catalogue ?? [])];
  } catch (err) {
    console.error("[merch] catalogue slice failed; using fresh store", err);
  }
  // Fresh read so hide/restore is not masked by the short remote cache /tmp copy.
  return [...((await readStoreFresh()).merch_catalogue ?? [])];
}

export type MerchCataloguePatch = {
  image_url?: string;
  images?: MerchCatalogueImage["images"];
  label?: string;
  brand?: string;
  material?: string;
  description?: string;
  colours?: string[];
  colour_swatches?: MerchCatalogueImage["colour_swatches"];
  default_colour?: string;
  sizes?: string[];
  supplier_url?: string;
  /** Pass null to clear. */
  unit_cost?: number | null;
  hidden?: boolean;
  custom?: boolean;
};

function normalizeOptionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function normalizeColourList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const colours = value
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter(Boolean);
  return colours;
}

function normalizeColourSwatches(
  value: unknown
): MerchCatalogueImage["colour_swatches"] | undefined {
  if (!Array.isArray(value)) return undefined;
  const swatches = value
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const row = entry as { name?: unknown; hex?: unknown };
      const name = typeof row.name === "string" ? row.name.trim() : "";
      const hex = typeof row.hex === "string" ? row.hex.trim() : "";
      if (!name) return null;
      return { name, hex: hex || "#94A3B8" };
    })
    .filter((c): c is { name: string; hex: string } => Boolean(c));
  return swatches;
}

function normalizeCatalogueImages(
  value: unknown
): MerchCatalogueImage["images"] | undefined {
  if (!Array.isArray(value)) return undefined;
  const images: NonNullable<MerchCatalogueImage["images"]> = [];
  value.forEach((entry, i) => {
    if (!entry || typeof entry !== "object") return;
    const row = entry as { url?: unknown; colour?: unknown; sort?: unknown };
    const url = typeof row.url === "string" ? row.url.trim() : "";
    if (!url) return;
    const colour =
      typeof row.colour === "string" ? row.colour.trim() : "";
    const sort =
      typeof row.sort === "number" && Number.isFinite(row.sort)
        ? row.sort
        : i;
    images.push({
      url,
      ...(colour ? { colour } : {}),
      sort,
    });
  });
  return images;
}

function normalizeSizeList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
}

/** True when the row still carries any stored override / image. */
function catalogueRowHasContent(row: MerchCatalogueImage): boolean {
  return Boolean(
    row.custom ||
      row.hidden ||
      row.image_url?.trim() ||
      (row.images && row.images.length > 0) ||
      row.label?.trim() ||
      row.brand?.trim() ||
      row.material?.trim() ||
      row.description?.trim() ||
      (row.colours && row.colours.length > 0) ||
      (row.colour_swatches && row.colour_swatches.length > 0) ||
      (row.sizes && row.sizes.length > 0) ||
      row.supplier_url?.trim() ||
      row.default_colour?.trim() ||
      (typeof row.unit_cost === "number" && Number.isFinite(row.unit_cost))
  );
}

function normalizeUnitCost(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100) / 100;
}

function buildMerchCatalogueRow(
  id: string,
  patch: MerchCataloguePatch,
  list: MerchCatalogueImage[],
  prev: MerchCatalogueImage | undefined
): {
  next: MerchCatalogueImage | null;
  oldLabel: string;
  newLabel: string;
  needsRenameCascade: boolean;
} {
  const base = clothingProductById(id);
  const isCustom =
    patch.custom === true ||
    prev?.custom === true ||
    (!base && (Boolean(prev) || Boolean(patch.label)));
  const oldLabel =
    effectiveProductLabel(id, list) ??
    prev?.label?.trim() ??
    base?.label ??
    id;

  const images =
    patch.images !== undefined
      ? normalizeCatalogueImages(patch.images)
      : prev?.images;
  const primaryFromImages = images?.find((img) => img.url?.trim())?.url;

  const next: MerchCatalogueImage = {
    product_id: id,
    image_url:
      patch.image_url !== undefined
        ? patch.image_url.trim()
        : primaryFromImages || prev?.image_url || "",
    updated_at: nowIso(),
  };

  if (images?.length) next.images = images;
  else if (prev?.images?.length && patch.images === undefined) {
    next.images = prev.images;
  }

  if (isCustom) next.custom = true;

  if (patch.label !== undefined) {
    const label = normalizeOptionalText(patch.label);
    if (label) next.label = label;
  } else if (prev?.label?.trim()) {
    next.label = prev.label.trim();
  } else if (isCustom && base?.label) {
    next.label = base.label;
  }

  if (isCustom && !next.label?.trim()) {
    return { next: null, oldLabel, newLabel: oldLabel, needsRenameCascade: false };
  }

  if (patch.brand !== undefined) {
    const brand = normalizeOptionalText(patch.brand);
    if (brand) next.brand = brand;
  } else if (prev?.brand?.trim()) {
    next.brand = prev.brand.trim();
  }

  if (patch.material !== undefined) {
    const material = normalizeOptionalText(patch.material);
    if (material) next.material = material;
  } else if (prev?.material?.trim()) {
    next.material = prev.material.trim();
  }

  if (patch.description !== undefined) {
    const description = normalizeOptionalText(patch.description);
    if (description) next.description = description;
  } else if (prev?.description?.trim()) {
    next.description = prev.description.trim();
  }

  if (patch.colour_swatches !== undefined) {
    const swatches = normalizeColourSwatches(patch.colour_swatches);
    if (swatches?.length) {
      next.colour_swatches = swatches;
      next.colours = swatches.map((c) => c.name);
    }
  } else if (patch.colours !== undefined) {
    const colours = normalizeColourList(patch.colours);
    if (colours?.length) {
      next.colours = colours;
      if (prev?.colour_swatches?.length) {
        next.colour_swatches = prev.colour_swatches.filter((c) =>
          colours.includes(c.name)
        );
      }
    }
  } else {
    if (prev?.colours?.length) next.colours = [...prev.colours];
    if (prev?.colour_swatches?.length) {
      next.colour_swatches = [...prev.colour_swatches];
    }
  }

  if (patch.default_colour !== undefined) {
    const defaultColour = normalizeOptionalText(patch.default_colour);
    if (defaultColour) next.default_colour = defaultColour;
  } else if (prev?.default_colour?.trim()) {
    next.default_colour = prev.default_colour.trim();
  }

  if (patch.sizes !== undefined) {
    const sizes = normalizeSizeList(patch.sizes);
    if (sizes?.length) next.sizes = sizes;
  } else if (prev?.sizes?.length) {
    next.sizes = [...prev.sizes];
  }

  if (patch.supplier_url !== undefined) {
    const supplier = normalizeOptionalText(patch.supplier_url);
    if (supplier) next.supplier_url = supplier;
  } else if (prev?.supplier_url?.trim()) {
    next.supplier_url = prev.supplier_url.trim();
  }

  if (patch.unit_cost !== undefined) {
    const unitCost = normalizeUnitCost(patch.unit_cost);
    if (unitCost !== undefined) {
      next.unit_cost = unitCost;
    }
  } else if (
    typeof prev?.unit_cost === "number" &&
    Number.isFinite(prev.unit_cost)
  ) {
    next.unit_cost = prev.unit_cost;
  }

  if (patch.hidden !== undefined) {
    if (patch.hidden) next.hidden = true;
  } else if (prev?.hidden) {
    next.hidden = true;
  }

  const newLabel = next.label?.trim() || base?.label || oldLabel;
  return {
    next: catalogueRowHasContent(next) ? next : null,
    oldLabel,
    newLabel,
    needsRenameCascade: oldLabel !== newLabel,
  };
}

async function upsertMerchCatalogueDirect(
  next: MerchCatalogueImage
): Promise<MerchCatalogueImage | null | undefined> {
  if (!hasServiceRoleKey()) return undefined;
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("hub_merch_catalogue_upsert", {
    p_item: next,
  });
  if (error) {
    if (isMissingMerchRpc(error)) return undefined;
    throw new Error(error.message);
  }
  forgetRemoteStore();
  return catalogueFromRpc(data);
}

async function deleteMerchCatalogueDirect(
  productId: string
): Promise<boolean | undefined> {
  if (!hasServiceRoleKey()) return undefined;
  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("hub_merch_catalogue_delete", {
    p_product_id: productId,
  });
  if (error) {
    if (isMissingMerchRpc(error)) return undefined;
    throw new Error(error.message);
  }
  forgetRemoteStore();
  return data === true;
}

/**
 * Upsert catalogue product (built-in override or custom).
 * Renaming `label` also rewrites matching merch order / inventory item strings.
 */
export async function upsertMerchCatalogue(
  productId: string,
  patch: MerchCataloguePatch
) {
  const id = productId.trim();
  if (!id) return null;

  const list = await listMerchCatalogue();
  const prev = list.find((c) => c.product_id === id);
  const built = buildMerchCatalogueRow(id, patch, list, prev);

  // Label renames still need a full-store write so orders/inventory stay in sync.
  if (!built.needsRenameCascade) {
    if (!built.next) {
      const deleted = await deleteMerchCatalogueDirect(id);
      if (deleted !== undefined) return null;
    } else {
      const stored = await upsertMerchCatalogueDirect(built.next);
      if (stored !== undefined) {
        if (!stored) throw new Error("Could not save clothing product");
        return stored;
      }
    }
  }

  let updated: MerchCatalogueImage | null = null;
  await updateStore((s) => {
    const storeList = s.merch_catalogue ?? [];
    const idx = storeList.findIndex((c) => c.product_id === id);
    const storePrev = idx >= 0 ? storeList[idx] : undefined;
    const rebuilt = buildMerchCatalogueRow(id, patch, storeList, storePrev);
    const next = rebuilt.next;
    const oldLabel = rebuilt.oldLabel;
    const newLabel = rebuilt.newLabel;

    if (rebuilt.needsRenameCascade) {
      s.merch_orders = s.merch_orders.map((order) => {
        let changed = order.item === oldLabel;
        const items = order.items?.map((line) => {
          if (line.item !== oldLabel) return line;
          changed = true;
          return { ...line, item: newLabel };
        });
        if (!changed) return order;
        return {
          ...order,
          item: order.item === oldLabel ? newLabel : order.item,
          ...(items ? { items } : {}),
          updated_at: nowIso(),
        };
      });
      s.merch_inventory = s.merch_inventory.map((row) =>
        row.item === oldLabel
          ? { ...row, item: newLabel, updated_at: nowIso() }
          : row
      );
    }

    if (!next) {
      s.merch_catalogue = storeList.filter((c) => c.product_id !== id);
      updated = null;
      return;
    }

    if (idx === -1) {
      s.merch_catalogue = [...storeList, next];
    } else {
      s.merch_catalogue = storeList.map((c, i) => (i === idx ? next : c));
    }
    updated = next;
  });
  return updated;
}

export async function upsertMerchCatalogueImage(
  productId: string,
  imageUrl: string
) {
  return upsertMerchCatalogue(productId, { image_url: imageUrl });
}

export async function listMerchInventory() {
  const slice = await readMerchSliceDirect();
  const inventory = slice
    ? slice.merch_inventory
    : (await readStore()).merch_inventory;
  return [...inventory].sort((a, b) => {
    const itemCmp = a.item.localeCompare(b.item);
    if (itemCmp !== 0) return itemCmp;
    const fitCmp = (a.fit || "").localeCompare(b.fit || "");
    if (fitCmp !== 0) return fitCmp;
    return a.size.localeCompare(b.size);
  });
}

export async function createMerchInventoryItem(
  input: Omit<MerchInventoryItem, "id" | "created_at" | "updated_at">
) {
  const item: MerchInventoryItem = {
    ...input,
    id: uid("inv"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.merch_inventory.push(item);
  });
  return item;
}

export async function updateMerchInventoryItem(
  id: string,
  patch: Partial<MerchInventoryItem>
) {
  let updated: MerchInventoryItem | null = null;
  await updateStore((s) => {
    const idx = s.merch_inventory.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.merch_inventory[idx] = {
      ...s.merch_inventory[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.merch_inventory[idx];
  });
  return updated;
}

export async function deleteMerchInventoryItem(id: string) {
  await updateStore((s) => {
    s.merch_inventory = s.merch_inventory.filter((c) => c.id !== id);
  });
}

export async function listMerchIssuedKit() {
  const store = await readStore();
  if (!store.merch_issued_kit?.length) {
    const { buildIssuedKitSeed } = await import(
      "@/lib/merch/previous-orders-seed"
    );
    const seeded = buildIssuedKitSeed(nowIso());
    await updateStore((s) => {
      if (!s.merch_issued_kit?.length) s.merch_issued_kit = seeded;
    });
    return seeded;
  }
  return [...store.merch_issued_kit].sort((a, b) => {
    if (a.year !== b.year) return b.year - a.year;
    return a.name.localeCompare(b.name);
  });
}

export async function replaceMerchIssuedKit(people: MerchIssuedPerson[]) {
  const next: MerchIssuedPerson[] = people.map((person) => {
    const source: MerchIssuedPerson["source"] =
      person.source === "delivered" || person.source === "manual"
        ? person.source
        : "original";
    return {
      ...person,
      id: person.id || uid("iss"),
      name: person.name.trim() || "Unknown",
      year: Number.isFinite(person.year)
        ? person.year
        : new Date().getFullYear(),
      lines: (person.lines ?? []).map((line, index) => ({
        id: line.id || `line_${index}`,
        item: String(line.item ?? "").trim(),
        size: String(line.size ?? "").trim(),
        quantity:
          Number.isFinite(Number(line.quantity)) && Number(line.quantity) > 0
            ? Math.floor(Number(line.quantity))
            : 1,
        colour: String(line.colour ?? "").trim(),
        note: String(line.note ?? "").trim(),
      })),
      source,
      merch_order_id: person.merch_order_id ?? null,
      created_at: person.created_at || nowIso(),
      updated_at: nowIso(),
    };
  });
  await updateStore((s) => {
    s.merch_issued_kit = next;
  });
  return next;
}

function normalizeStaffRequest(item: StaffRequest): StaffRequest {
  return {
    ...item,
    category: item.category ?? "",
    attachment_url: item.attachment_url ?? "",
  };
}

export async function listStaffRequests() {
  const store = await readStore();
  return [...store.staff_requests]
    .map(normalizeStaffRequest)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getStaffRequest(id: string) {
  const store = await readStore();
  const item = store.staff_requests.find((c) => c.id === id);
  return item ? normalizeStaffRequest(item) : null;
}

export async function createStaffRequest(
  input: Omit<StaffRequest, "id" | "created_at" | "updated_at">
) {
  const item: StaffRequest = {
    ...input,
    category: input.category ?? "",
    attachment_url: input.attachment_url ?? "",
    id: uid("sr"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.staff_requests.push(item);
  });
  return item;
}

export async function updateStaffRequest(
  id: string,
  patch: Partial<StaffRequest>
) {
  let updated: StaffRequest | null = null;
  await updateStore((s) => {
    const idx = s.staff_requests.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.staff_requests[idx] = {
      ...s.staff_requests[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.staff_requests[idx];
  });
  return updated;
}

export async function deleteStaffRequest(id: string) {
  await updateStore((s) => {
    s.staff_requests = s.staff_requests.filter((c) => c.id !== id);
  });
}

function awardFromEvent(event: EventItem): AwardEntry {
  const year =
    Number(String(event.starts_at).slice(0, 4)) || new Date().getFullYear();
  return {
    id: `awd_from_${event.id}`,
    title: event.title,
    organisation: "",
    category: "",
    year,
    status: "watching",
    submission_deadline: null,
    ceremony_at: event.starts_at ? event.starts_at.slice(0, 10) : null,
    owner: "",
    event_id: event.id,
    notes: event.notes || "",
    created_at: event.created_at,
    updated_at: event.updated_at,
  };
}

/** Seed awards from Events typed/named as awards when the awards list is empty. */
async function ensureAwardsFromEvents() {
  const store = await readStore();
  if ((store.awards ?? []).length > 0) return;
  const fromEvents = store.events.filter(
    (e) =>
      /award/i.test(e.event_type) ||
      /award/i.test(e.title)
  );
  if (!fromEvents.length) return;
  await updateStore((s) => {
    if ((s.awards ?? []).length > 0) return;
    s.awards = fromEvents.map(awardFromEvent);
  });
}

export async function listAwards() {
  await ensureAwardsFromEvents();
  const store = await readStore();
  return [...(store.awards ?? [])].sort((a, b) => {
    const da =
      a.submission_deadline || a.ceremony_at || `${a.year}-12-31`;
    const db =
      b.submission_deadline || b.ceremony_at || `${b.year}-12-31`;
    return da.localeCompare(db);
  });
}

export async function createAward(
  input: Omit<AwardEntry, "id" | "created_at" | "updated_at">
) {
  const item: AwardEntry = {
    ...input,
    id: uid("awd"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    s.awards.push(item);
  });
  return item;
}

export async function updateAward(id: string, patch: Partial<AwardEntry>) {
  let updated: AwardEntry | null = null;
  await updateStore((s) => {
    const idx = s.awards.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.awards[idx] = {
      ...s.awards[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.awards[idx];
  });
  return updated;
}

export async function deleteAward(id: string) {
  await updateStore((s) => {
    s.awards = s.awards.filter((c) => c.id !== id);
  });
}

export async function listTasks(options?: {
  relatedType?: string;
  relatedId?: string;
}) {
  const store = await readStore();
  let tasks = [...(store.tasks ?? [])]
    .map((t) => ({
      ...t,
      start_date: t.start_date ?? null,
      owner_user_id: t.owner_user_id ?? null,
      related_type: t.related_type ?? "",
      related_id: t.related_id ?? null,
    }));
  if (options?.relatedType && options?.relatedId) {
    tasks = tasks.filter(
      (t) =>
        (t.related_type || "") === options.relatedType &&
        t.related_id === options.relatedId
    );
  }
  return tasks.sort((a, b) => {
    const rank = (status: string) => {
      const s = status.trim().toLowerCase();
      if (s === "todo") return 0;
      if (s.includes("wait")) return 1;
      if (s === "doing" || s === "inprogress" || s.includes("progress")) return 2;
      if (
        s === "done" ||
        s === "completed" ||
        s === "complete" ||
        s.includes("complet")
      ) {
        return 9;
      }
      return 5;
    };
    const sr = rank(a.status) - rank(b.status);
    if (sr !== 0) return sr;
    const da = a.due_date || "9999-12-31";
    const db = b.due_date || "9999-12-31";
    return da.localeCompare(db);
  });
}

export async function createTask(
  input: Omit<HubTask, "id" | "created_at" | "updated_at">
) {
  const ownerUserId =
    input.owner_user_id ??
    matchOwnerUserId(input.owner, await loadOwnerDirectory());
  const item: HubTask = {
    ...input,
    start_date: input.start_date || null,
    owner_user_id: ownerUserId,
    related_type: input.related_type || "",
    related_id: input.related_id || null,
    id: uid("tsk"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.tasks) s.tasks = [];
    // Idempotent across CAS retries — never insert the same id twice.
    if (s.tasks.some((t) => t.id === item.id)) return;
    s.tasks.push(item);
  });
  return item;
}

export async function updateTask(id: string, patch: Partial<HubTask>) {
  const nextPatch = { ...patch };
  if (patch.owner !== undefined && patch.owner_user_id === undefined) {
    nextPatch.owner_user_id = matchOwnerUserId(
      patch.owner,
      await loadOwnerDirectory()
    );
  }
  let updated: HubTask | null = null;
  await updateStore((s) => {
    if (!s.tasks) s.tasks = [];
    const idx = s.tasks.findIndex((c) => c.id === id);
    if (idx === -1) return;
    s.tasks[idx] = {
      ...s.tasks[idx],
      ...nextPatch,
      id,
      updated_at: nowIso(),
    };
    updated = s.tasks[idx];
  });
  return updated;
}

export async function deleteTask(id: string) {
  await updateStore((s) => {
    s.tasks = (s.tasks ?? []).filter((c) => c.id !== id);
  });
}

export async function listHubUsers() {
  const store = await readStore();
  return [...(store.hub_users ?? [])].sort((a, b) => {
    const byRole =
      HUB_ACCESS_ROLE_ORDER[a.role] - HUB_ACCESS_ROLE_ORDER[b.role];
    if (byRole !== 0) return byRole;
    return a.full_name.localeCompare(b.full_name);
  });
}

/** Resolve Admin → Users directory role for a signed-in email. */
export async function getHubAccessRoleByEmail(
  email: string
): Promise<HubAccessRole | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const users = await listHubUsers();
  return users.find((u) => u.email === normalized)?.role ?? null;
}

export async function createHubUser(
  input: Omit<HubUser, "id" | "created_at" | "updated_at"> & {
    organisation?: string;
  }
) {
  const item: HubUser = {
    email: input.email.trim().toLowerCase(),
    full_name: input.full_name.trim() || input.email.trim(),
    role: normalizeHubAccessRole(input.role),
    notes: input.notes ?? "",
    website_chat: input.website_chat === true,
    last_sign_in_at: input.last_sign_in_at ?? null,
    id: uid("usr"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.hub_users) s.hub_users = [];
    s.hub_users.push(item);
  });
  await ensureContactForUser({
    userId: item.id,
    email: item.email,
    full_name: item.full_name,
    organisation: input.organisation,
    notes: item.notes,
  });
  return item;
}

export async function updateHubUser(id: string, patch: Partial<HubUser>) {
  // Object holder so TS tracks mutations from inside the updateStore callback.
  const result: { updated: HubUser | null; emailChanged: boolean } = {
    updated: null,
    emailChanged: false,
  };
  await updateStore((s) => {
    if (!s.hub_users) s.hub_users = [];
    const idx = s.hub_users.findIndex((u) => u.id === id);
    if (idx === -1) return;
    const next = {
      ...s.hub_users[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    if (patch.role !== undefined) next.role = normalizeHubAccessRole(patch.role);
    if (patch.email !== undefined) {
      next.email = patch.email.trim().toLowerCase();
      result.emailChanged = next.email !== s.hub_users[idx].email;
    }
    if (patch.full_name !== undefined) next.full_name = patch.full_name.trim();
    s.hub_users[idx] = next;
    result.updated = s.hub_users[idx];
  });
  if (result.updated && result.emailChanged) {
    await ensureContactForUser({
      userId: result.updated.id,
      email: result.updated.email,
      full_name: result.updated.full_name,
      notes: result.updated.notes,
      createIfMissing: false,
    });
  }
  return result.updated;
}

export async function deleteHubUser(id: string) {
  await updateStore((s) => {
    s.hub_users = (s.hub_users ?? []).filter((u) => u.id !== id);
  });
}

export async function listAccessRequests() {
  const store = await readStore();
  return [...(store.access_requests ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
}

export async function createAccessRequest(
  input: Omit<AccessRequest, "id" | "created_at" | "updated_at">
) {
  const item: AccessRequest = {
    ...input,
    email: input.email.trim().toLowerCase(),
    full_name: input.full_name.trim() || input.email.trim(),
    organisation: input.organisation ?? "",
    reason: input.reason ?? "",
    id: uid("ar"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.access_requests) s.access_requests = [];
    s.access_requests.push(item);
  });
  return item;
}

export async function updateAccessRequest(
  id: string,
  patch: Partial<AccessRequest>
) {
  let updated: AccessRequest | null = null;
  await updateStore((s) => {
    if (!s.access_requests) s.access_requests = [];
    const idx = s.access_requests.findIndex((r) => r.id === id);
    if (idx === -1) return;
    s.access_requests[idx] = {
      ...s.access_requests[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.access_requests[idx];
  });
  return updated;
}

export async function deleteAccessRequest(id: string) {
  await updateStore((s) => {
    s.access_requests = (s.access_requests ?? []).filter((r) => r.id !== id);
  });
}

export async function findPendingAccessRequestByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  const all = await listAccessRequests();
  return (
    all.find((r) => r.email === normalized && r.status === "pending") ?? null
  );
}

function sortBudgetLines(lines: BudgetLine[]) {
  return [...lines].sort((a, b) => {
    if (a.group !== b.group) {
      return a.group === "committed" ? -1 : 1;
    }
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.name.localeCompare(b.name);
  });
}

export async function listBudgetLines() {
  const store = await readStore();
  return sortBudgetLines(store.budget_lines ?? []);
}

export async function getBudgetMeta() {
  const store = await readStore();
  return store.budget_meta;
}

export async function createBudgetLine(
  input: Omit<BudgetLine, "id" | "created_at" | "updated_at">
) {
  const item: BudgetLine = {
    ...input,
    id: uid("bln"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.budget_lines) s.budget_lines = [];
    s.budget_lines.push(item);
  });
  return item;
}

export async function updateBudgetLine(
  id: string,
  patch: Partial<
    Pick<
      BudgetLine,
      | "name"
      | "code"
      | "group"
      | "planned"
      | "marketing"
      | "sponsorship"
      | "travel"
      | "prior_year"
      | "notes"
      | "sort_order"
      | "children"
    >
  >
) {
  let updated: BudgetLine | null = null;
  await updateStore((s) => {
    if (!s.budget_lines) s.budget_lines = [];
    const idx = s.budget_lines.findIndex((line) => line.id === id);
    if (idx === -1) return;
    s.budget_lines[idx] = {
      ...s.budget_lines[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.budget_lines[idx];
  });
  return updated;
}

export async function deleteBudgetLine(id: string) {
  await updateStore((s) => {
    s.budget_lines = (s.budget_lines ?? []).filter((line) => line.id !== id);
    s.budget_payments = (s.budget_payments ?? []).filter(
      (payment) => payment.budget_line_id !== id
    );
  });
}

export async function listBudgetPayments() {
  const store = await readStore();
  return [...(store.budget_payments ?? [])].sort((a, b) => {
    const aDate = a.paid_at ?? a.created_at;
    const bDate = b.paid_at ?? b.created_at;
    return bDate.localeCompare(aDate);
  });
}

export async function createBudgetPayment(
  input: Omit<BudgetPayment, "id" | "created_at" | "updated_at">
) {
  const item: BudgetPayment = {
    ...input,
    id: uid("pay"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.budget_payments) s.budget_payments = [];
    s.budget_payments.push(item);
  });
  return item;
}

export async function updateBudgetPayment(
  id: string,
  patch: Partial<
    Pick<
      BudgetPayment,
      | "budget_line_id"
      | "paid_at"
      | "supplier"
      | "description"
      | "amount"
      | "status"
      | "invoice_url"
      | "event_id"
      | "theme_id"
    >
  >
) {
  let updated: BudgetPayment | null = null;
  await updateStore((s) => {
    if (!s.budget_payments) s.budget_payments = [];
    const idx = s.budget_payments.findIndex((payment) => payment.id === id);
    if (idx === -1) return;
    s.budget_payments[idx] = {
      ...s.budget_payments[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.budget_payments[idx];
  });
  return updated;
}

export async function deleteBudgetPayment(id: string) {
  await updateStore((s) => {
    s.budget_payments = (s.budget_payments ?? []).filter(
      (payment) => payment.id !== id
    );
  });
}

// —— PR module (media lists, pitches, coverage, monitoring) ——

function normalizeMediaList(list: MediaList): MediaList {
  const kind =
    list.list_kind === "marketing" || list.list_kind === "mixed"
      ? list.list_kind
      : "press";
  return {
    ...list,
    contact_ids: Array.isArray(list.contact_ids) ? list.contact_ids : [],
    list_kind: kind,
    source: list.source ?? "",
    portal_list_id: list.portal_list_id ?? null,
  };
}

function normalizePrPitch(p: PrPitch): PrPitch {
  const listIds = Array.isArray(p.list_ids)
    ? p.list_ids
    : p.media_list_id
      ? [p.media_list_id]
      : [];
  const status =
    p.status === "exported" ||
    p.status === "sent_external" ||
    p.status === "archived"
      ? p.status
      : "draft";
  return {
    ...p,
    status,
    channel: p.channel === "marketing" ? "marketing" : "pr",
    preview_text: p.preview_text ?? "",
    from_name: p.from_name ?? "Peters & May Marketing",
    from_email: p.from_email ?? "marketing@petersandmay.com",
    campaign_tag: p.campaign_tag ?? "",
    theme_id: p.theme_id ?? null,
    media_list_id: p.media_list_id ?? listIds[0] ?? null,
    list_ids: listIds,
    recipient_ids: Array.isArray(p.recipient_ids) ? p.recipient_ids : [],
    content_id: p.content_id ?? null,
    event_id: p.event_id ?? null,
    exported_at: p.exported_at ?? null,
    hubspot_url: p.hubspot_url ?? "",
    parent_draft_id: p.parent_draft_id ?? null,
    notes: p.notes ?? "",
    created_by: p.created_by ?? "",
  };
}

export async function listMediaLists() {
  const store = await readStore();
  return [...(store.media_lists ?? [])]
    .map(normalizeMediaList)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createMediaList(
  input: Omit<MediaList, "id" | "created_at" | "updated_at">
) {
  const item = normalizeMediaList({
    ...input,
    contact_ids: Array.isArray(input.contact_ids) ? input.contact_ids : [],
    list_kind: input.list_kind ?? "press",
    source: input.source ?? "",
    id: uid("ml"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.media_lists) s.media_lists = [];
    s.media_lists.push(item);
  });
  return item;
}

export async function updateMediaList(id: string, patch: Partial<MediaList>) {
  let updated: MediaList | null = null;
  await updateStore((s) => {
    if (!s.media_lists) s.media_lists = [];
    const idx = s.media_lists.findIndex((x) => x.id === id);
    if (idx === -1) return;
    s.media_lists[idx] = normalizeMediaList({
      ...normalizeMediaList(s.media_lists[idx]),
      ...patch,
      id,
      contact_ids: Array.isArray(patch.contact_ids)
        ? patch.contact_ids
        : s.media_lists[idx].contact_ids,
      updated_at: nowIso(),
    });
    updated = s.media_lists[idx];
  });
  return updated;
}

export async function deleteMediaList(id: string) {
  await updateStore((s) => {
    s.media_lists = (s.media_lists ?? []).filter((x) => x.id !== id);
  });
}

export type PortalListMemberInput = {
  portalContactId: string;
  email: string;
  name: string;
  organisation: string;
};

function portalContactFromMember(
  member: PortalListMemberInput,
  existing: Contact | null,
  now: string
): Contact {
  const email = member.email.trim().toLowerCase();
  const name = member.name.trim() || existing?.name?.trim() || email;
  const organisation =
    existing?.organisation?.trim() || member.organisation.trim();
  const tags = new Set(existing?.tags ?? []);
  tags.add("portal");
  return normalizeContact({
    ...(existing ?? {
      id: uid("ctc"),
      kind: "person",
      role: "",
      phone: "",
      website: "",
      services: "",
      notes: "",
      user_id: null,
      is_press: false,
      beat: "",
      outlet: "",
      country: "",
      preferred_topics: "",
      last_contacted_at: null,
      created_at: now,
    }),
    name,
    organisation,
    email,
    tags: [...tags],
    marketing_consent: true,
    portal_contact_id: member.portalContactId || existing?.portal_contact_id || null,
    updated_at: now,
  });
}

/** Create or refresh one Portal list and its members in a single store write. */
export async function applyPortalSharedList(input: {
  portalListId: string;
  name: string;
  description: string;
  members: PortalListMemberInput[];
}): Promise<number> {
  let count = 0;
  const prebuiltIds = await upsertPortalMembers(input.members);
  await updateStore((s) => {
    if (!s.contacts) s.contacts = [];
    if (!s.media_lists) s.media_lists = [];
    if (!s.email_audiences) s.email_audiences = [];
    const now = nowIso();
    const contactIds: string[] = [];
    if (prebuiltIds) {
      contactIds.push(...prebuiltIds);
    } else {
    const byEmail = new Map<string, number>();
    s.contacts.forEach((contact, index) => {
      const email = (contact.email || "").trim().toLowerCase();
      if (email && !byEmail.has(email)) byEmail.set(email, index);
    });

    const seen = new Set<string>();
    for (const member of input.members) {
      const email = member.email.trim().toLowerCase();
      if (!email || seen.has(email)) continue;
      seen.add(email);
      const idx = byEmail.get(email);
      const existing = idx == null ? null : normalizeContact(s.contacts[idx]);
      const next = portalContactFromMember(member, existing, now);
      if (idx == null) {
        byEmail.set(email, s.contacts.length);
        s.contacts.push(next);
      } else {
        s.contacts[idx] = next;
      }
      contactIds.push(next.id);
    }
    }

    const source = `portal-list:${input.portalListId}`;
    let listIdx = s.media_lists.findIndex(
      (item) =>
        item.portal_list_id === input.portalListId || item.source === source
    );
    if (listIdx === -1) {
      s.media_lists.push(
        normalizeMediaList({
          id: uid("ml"),
          name: input.name,
          description: input.description,
          contact_ids: contactIds,
          list_kind: "marketing",
          source,
          portal_list_id: input.portalListId,
          created_at: now,
          updated_at: now,
        })
      );
      listIdx = s.media_lists.length - 1;
    } else {
      const prev = normalizeMediaList(s.media_lists[listIdx]);
      s.media_lists[listIdx] = normalizeMediaList({
        ...prev,
        name: input.name,
        description: input.description,
        contact_ids: contactIds,
        list_kind: "marketing",
        source,
        portal_list_id: input.portalListId,
        updated_at: now,
      });
    }

    const mediaId = s.media_lists[listIdx].id;
    const audIdx = s.email_audiences.findIndex(
      (item) => item.portal_list_id === input.portalListId
    );
    if (audIdx === -1) {
      s.email_audiences.push(
        normalizeEmailAudience({
          id: uid("eaud"),
          name: input.name,
          description: input.description,
          list_ids: [mediaId],
          contact_ids: [],
          filter: { tags: [], country: "" },
          exclude_unsubscribed: true,
          portal_list_id: input.portalListId,
          created_at: now,
          updated_at: now,
        })
      );
    } else {
      const prev = normalizeEmailAudience(s.email_audiences[audIdx]);
      const listIds = prev.list_ids.includes(mediaId)
        ? prev.list_ids
        : [...prev.list_ids, mediaId];
      s.email_audiences[audIdx] = normalizeEmailAudience({
        ...prev,
        name: input.name,
        description: input.description,
        list_ids: listIds,
        exclude_unsubscribed: true,
        portal_list_id: input.portalListId,
        updated_at: now,
      });
    }
    count = contactIds.length;
  });
  return count;
}

export async function clearRetiredPortalLists(activeIds: string[]) {
  const active = new Set(activeIds);
  await updateStore((s) => {
    const retiredListIds = new Set<string>();
    for (const list of s.media_lists ?? []) {
      if (!list.portal_list_id || active.has(list.portal_list_id)) continue;
      retiredListIds.add(list.id);
    }
    const removedAudienceIds = new Set<string>();
    for (const audience of s.email_audiences ?? []) {
      if (!audience.portal_list_id || active.has(audience.portal_list_id)) continue;
      removedAudienceIds.add(audience.id);
    }
    if (retiredListIds.size === 0 && removedAudienceIds.size === 0) return;

    s.media_lists = (s.media_lists ?? []).filter(
      (list) => !retiredListIds.has(list.id)
    );
    s.email_audiences = (s.email_audiences ?? []).flatMap((audience) => {
      const listIds = (audience.list_ids ?? []).filter(
        (id) => !retiredListIds.has(id)
      );
      if (removedAudienceIds.has(audience.id)) return [];
      if (listIds.length === (audience.list_ids ?? []).length) return [audience];
      return [{ ...audience, list_ids: listIds, updated_at: nowIso() }];
    });

    for (const campaign of s.email_campaigns ?? []) {
      const status = campaign.status;
      const editable = status === "draft" || status === "scheduled" || !status;
      if (
        editable &&
        campaign.audience_id &&
        removedAudienceIds.has(campaign.audience_id)
      ) {
        campaign.audience_id = null;
      }
      if (
        campaign.exclude_audience_id &&
        removedAudienceIds.has(campaign.exclude_audience_id)
      ) {
        campaign.exclude_audience_id = null;
      }
      if (Array.isArray(campaign.list_ids)) {
        campaign.list_ids = campaign.list_ids.filter(
          (id) => !retiredListIds.has(id)
        );
      }
    }

    for (const pitch of s.pr_pitches ?? []) {
      if (Array.isArray(pitch.list_ids)) {
        pitch.list_ids = pitch.list_ids.filter((id) => !retiredListIds.has(id));
      }
      if (pitch.media_list_id && retiredListIds.has(pitch.media_list_id)) {
        pitch.media_list_id = pitch.list_ids?.[0] ?? null;
      }
    }
  });
}

/** Upsert Portal opt-in contacts in one store write. Returns hub contact ids. */
export async function upsertPortalAudienceContacts(
  members: PortalListMemberInput[]
): Promise<string[]> {
  const fromTable = await upsertPortalMembers(members);
  if (fromTable) return fromTable;
  const ids: string[] = [];
  await updateStore((s) => {
    if (!s.contacts) s.contacts = [];
    const now = nowIso();
    const byEmail = new Map<string, number>();
    s.contacts.forEach((contact, index) => {
      const email = (contact.email || "").trim().toLowerCase();
      if (email && !byEmail.has(email)) byEmail.set(email, index);
    });
    ids.length = 0;
    const seen = new Set<string>();
    for (const member of members) {
      const email = member.email.trim().toLowerCase();
      if (!email || seen.has(email)) continue;
      seen.add(email);
      const idx = byEmail.get(email);
      const existing = idx == null ? null : normalizeContact(s.contacts[idx]);
      const next = portalContactFromMember(member, existing, now);
      if (idx == null) {
        byEmail.set(email, s.contacts.length);
        s.contacts.push(next);
      } else {
        s.contacts[idx] = next;
      }
      ids.push(next.id);
    }
  });
  return ids;
}

export async function revokePortalConsentExcept(keepIds: Set<string>) {
  const storeForLists = await readStore();
  const listed: string[] = [];
  for (const list of storeForLists.media_lists ?? []) {
    if (!list.portal_list_id && list.source !== "portal") continue;
    for (const id of list.contact_ids ?? []) listed.push(id);
  }
  const fromTable = await revokeStoredConsent([...keepIds], listed);
  if (fromTable !== null) return fromTable;
  let removed = 0;
  await updateStore((s) => {
    removed = 0;
    const now = nowIso();
    const listed = new Set<string>();
    for (const list of s.media_lists ?? []) {
      if (!list.portal_list_id && list.source !== "portal") continue;
      for (const id of list.contact_ids ?? []) listed.add(id);
    }
    for (let i = 0; i < (s.contacts ?? []).length; i++) {
      const contact = normalizeContact(s.contacts[i]);
      if (!contact.portal_contact_id) continue;
      if (keepIds.has(contact.id) || listed.has(contact.id)) continue;
      if (contact.marketing_consent === false) continue;
      s.contacts[i] = {
        ...contact,
        marketing_consent: false,
        updated_at: now,
      };
      removed += 1;
    }
  });
  return removed;
}

export async function listPrPitches() {
  const store = await readStore();
  return [...(store.pr_pitches ?? [])]
    .map(normalizePrPitch)
    .sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
}

export async function createPrPitch(
  input: Omit<PrPitch, "id" | "created_at" | "updated_at">
) {
  const listIds = Array.isArray(input.list_ids)
    ? input.list_ids
    : input.media_list_id
      ? [input.media_list_id]
      : [];
  const item = normalizePrPitch({
    ...input,
    status: (input.status as PrPitchStatus) || "draft",
    channel: input.channel === "marketing" ? "marketing" : "pr",
    preview_text: input.preview_text ?? "",
    from_name: input.from_name ?? "Peters & May Marketing",
    from_email: input.from_email ?? "marketing@petersandmay.com",
    campaign_tag: input.campaign_tag ?? "",
    theme_id: input.theme_id ?? null,
    media_list_id: input.media_list_id ?? listIds[0] ?? null,
    list_ids: listIds,
    recipient_ids: Array.isArray(input.recipient_ids)
      ? input.recipient_ids
      : [],
    content_id: input.content_id ?? null,
    event_id: input.event_id ?? null,
    exported_at: input.exported_at ?? null,
    hubspot_url: input.hubspot_url ?? "",
    parent_draft_id: input.parent_draft_id ?? null,
    notes: input.notes ?? "",
    created_by: input.created_by ?? "",
    id: uid("pitch"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.pr_pitches) s.pr_pitches = [];
    s.pr_pitches.push(item);
  });
  return item;
}

export async function updatePrPitch(id: string, patch: Partial<PrPitch>) {
  let updated: PrPitch | null = null;
  await updateStore((s) => {
    if (!s.pr_pitches) s.pr_pitches = [];
    const idx = s.pr_pitches.findIndex((x) => x.id === id);
    if (idx === -1) return;
    s.pr_pitches[idx] = normalizePrPitch({
      ...normalizePrPitch(s.pr_pitches[idx]),
      ...patch,
      id,
      updated_at: nowIso(),
    });
    updated = s.pr_pitches[idx];
  });
  return updated;
}

export async function deletePrPitch(id: string) {
  await updateStore((s) => {
    s.pr_pitches = (s.pr_pitches ?? []).filter((x) => x.id !== id);
  });
}

function normalizePrCoverage(item: Partial<PrCoverage> & { id: string }): PrCoverage {
  return {
    id: item.id,
    title: String(item.title ?? "").trim() || "Untitled clip",
    url: String(item.url ?? ""),
    outlet: String(item.outlet ?? ""),
    published_at: item.published_at || null,
    sentiment: (item.sentiment as PrCoverageSentiment) || "",
    notes: String(item.notes ?? ""),
    channel: normalizePrCoverageChannel(item.channel) as PrCoverageChannel,
    screenshot_url: String(item.screenshot_url ?? "").trim(),
    audience: parseOptionalMetric(item.audience),
    estimated_views: parseOptionalMetric(item.estimated_views),
    domain_authority: parseDomainAuthority(item.domain_authority),
    pitch_id: item.pitch_id ?? null,
    content_id: item.content_id ?? null,
    event_id: item.event_id ?? null,
    monitor_mention_id: item.monitor_mention_id ?? null,
    created_at: item.created_at ?? nowIso(),
    updated_at: item.updated_at ?? nowIso(),
  };
}

export async function listPrCoverage() {
  const store = await readStore();
  return [...(store.pr_coverage ?? [])]
    .map((row) => normalizePrCoverage(row))
    .sort((a, b) => {
      const da = a.published_at || a.created_at;
      const db = b.published_at || b.created_at;
      return new Date(db).getTime() - new Date(da).getTime();
    });
}

export async function getPrCoverage(id: string): Promise<PrCoverage | null> {
  const store = await readStore();
  const row = (store.pr_coverage ?? []).find((x) => x.id === id);
  return row ? normalizePrCoverage(row) : null;
}

export async function createPrCoverage(
  input: Omit<PrCoverage, "id" | "created_at" | "updated_at">
) {
  const item = normalizePrCoverage({
    ...input,
    id: uid("cov"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.pr_coverage) s.pr_coverage = [];
    s.pr_coverage.push(item);
  });
  return item;
}

export async function updatePrCoverage(
  id: string,
  patch: Partial<PrCoverage>
) {
  let updated: PrCoverage | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage) s.pr_coverage = [];
    const idx = s.pr_coverage.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const next = normalizePrCoverage({
      ...s.pr_coverage[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    });
    s.pr_coverage[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deletePrCoverage(id: string) {
  await updateStore((s) => {
    s.pr_coverage = (s.pr_coverage ?? []).filter((x) => x.id !== id);
  });
}

export async function listPrCoverageReports() {
  const store = await readStore();
  return [...(store.pr_coverage_reports ?? [])]
    .map((row) => normalizePrCoverageReport(row))
    .sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
}

export async function getPrCoverageReport(
  id: string
): Promise<PrCoverageReport | null> {
  const store = await readStore();
  const row = (store.pr_coverage_reports ?? []).find((x) => x.id === id);
  return row ? normalizePrCoverageReport(row) : null;
}

export async function createPrCoverageReport(input: {
  title?: string;
  summary?: string;
  status?: PrCoverageReport["status"];
  coverage_ids?: string[];
}): Promise<PrCoverageReport> {
  const coverage = await listPrCoverage();
  const byId = new Map(coverage.map((c) => [c.id, c]));
  const ids = Array.isArray(input.coverage_ids) ? input.coverage_ids : [];
  const items: PrCoverageReportItem[] = [];
  ids.forEach((coverageId, index) => {
    const clip = byId.get(coverageId);
    if (!clip) return;
    items.push(snapshotCoverageItem(clip, index));
  });
  const item = normalizePrCoverageReport({
    id: uid("cvr"),
    title: String(input.title ?? "").trim() || "Untitled coverage report",
    summary: String(input.summary ?? ""),
    status: input.status === "published" ? "published" : "draft",
    items,
    share_token: "",
    share_enabled: false,
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    s.pr_coverage_reports.push(item);
  });
  return item;
}

export async function updatePrCoverageReport(
  id: string,
  patch: Partial<PrCoverageReport>
): Promise<PrCoverageReport | null> {
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const safePatch = omitCoverageReportSharePatch(
      patch
    ) as Partial<PrCoverageReport>;
    const next = normalizePrCoverageReport({
      ...prev,
      ...safePatch,
      id,
      share_token: prev.share_token,
      share_enabled: prev.share_enabled,
      items: Array.isArray(safePatch.items) ? safePatch.items : prev.items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deletePrCoverageReport(id: string) {
  await updateStore((s) => {
    s.pr_coverage_reports = (s.pr_coverage_reports ?? []).filter(
      (x) => x.id !== id
    );
  });
}

export async function addItemsToPrCoverageReport(
  id: string,
  coverageIds: string[]
): Promise<PrCoverageReport | null> {
  const coverage = await listPrCoverage();
  const byId = new Map(coverage.map((c) => [c.id, c]));
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const existing = new Set(prev.items.map((item) => item.coverage_id));
    const items = [...prev.items];
    let order =
      items.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1;
    for (const coverageId of coverageIds) {
      if (existing.has(coverageId)) continue;
      const clip = byId.get(coverageId);
      if (!clip) continue;
      items.push(snapshotCoverageItem(clip, order));
      existing.add(coverageId);
      order += 1;
    }
    const next = normalizePrCoverageReport({
      ...prev,
      items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

export async function removeItemFromPrCoverageReport(
  id: string,
  coverageId: string
): Promise<PrCoverageReport | null> {
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const items = prev.items
      .filter((item) => item.coverage_id !== coverageId)
      .map((item, index) => ({ ...item, sort_order: index }));
    const next = normalizePrCoverageReport({
      ...prev,
      items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

export async function reorderPrCoverageReportItems(
  id: string,
  coverageIds: string[]
): Promise<PrCoverageReport | null> {
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const byId = new Map(prev.items.map((item) => [item.coverage_id, item]));
    const items: PrCoverageReportItem[] = [];
    coverageIds.forEach((coverageId, index) => {
      const item = byId.get(coverageId);
      if (!item) return;
      items.push({ ...item, sort_order: index });
      byId.delete(coverageId);
    });
    [...byId.values()]
      .sort((a, b) => a.sort_order - b.sort_order)
      .forEach((item) => {
        items.push({ ...item, sort_order: items.length });
      });
    const next = normalizePrCoverageReport({
      ...prev,
      items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

export async function refreshPrCoverageReportItem(
  id: string,
  coverageId: string
): Promise<PrCoverageReport | null> {
  const clip = await getPrCoverage(coverageId);
  if (!clip) return null;
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const items = prev.items.map((item) =>
      item.coverage_id === coverageId
        ? snapshotCoverageItem(clip, item.sort_order)
        : item
    );
    const next = normalizePrCoverageReport({
      ...prev,
      items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

export async function updatePrCoverageReportItem(
  id: string,
  coverageId: string,
  patch: Partial<PrCoverageReportItem>
): Promise<PrCoverageReport | null> {
  let updated: PrCoverageReport | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const items = prev.items.map((item) =>
      item.coverage_id === coverageId
        ? normalizePrCoverageReportItem({ ...item, ...patch }, item.sort_order)
        : item
    );
    const next = normalizePrCoverageReport({
      ...prev,
      items,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    updated = next;
  });
  return updated;
}

/** AI-fill empty outlet / metric fields on a coverage book (and source clips). */
export async function enrichPrCoverageReportMetrics(
  id: string,
  options?: { onlyMissing?: boolean }
): Promise<{
  item: PrCoverageReport;
  enriched: number;
  skipped: number;
  errors: string[];
} | null> {
  const report = await getPrCoverageReport(id);
  if (!report) return null;

  const { buildCoverageReportEnrichmentPlan } = await import(
    "@/lib/pr/coverage-ai-enrich"
  );
  const plan = await buildCoverageReportEnrichmentPlan({
    title: report.title,
    summary: report.summary,
    items: report.items,
    onlyMissing: options?.onlyMissing !== false,
  });

  for (const row of plan.patches) {
    const sourceKeys = Object.keys(row.sourcePatch).filter(
      (key) => row.sourcePatch[key as keyof typeof row.sourcePatch] !== undefined
    );
    if (sourceKeys.length > 0) {
      await updatePrCoverage(row.coverage_id, row.sourcePatch);
    }
    await updatePrCoverageReportItem(id, row.coverage_id, row.patch);
  }

  if (plan.summary) {
    await updatePrCoverageReport(id, { summary: plan.summary });
  }

  const item = await getPrCoverageReport(id);
  if (!item) return null;
  return {
    item,
    enriched: plan.enriched,
    skipped: plan.skipped,
    errors: plan.errors,
  };
}

export async function setPrCoverageReportShare(
  id: string,
  enabled: boolean
): Promise<{ share_token: string; share_enabled: boolean } | null> {
  let result: { share_token: string; share_enabled: boolean } | null = null;
  await updateStore((s) => {
    if (!s.pr_coverage_reports) s.pr_coverage_reports = [];
    const idx = s.pr_coverage_reports.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizePrCoverageReport(s.pr_coverage_reports[idx]);
    const share_token = ensureCoverageReportShareToken(prev.share_token);
    const next = normalizePrCoverageReport({
      ...prev,
      share_token,
      share_enabled: enabled,
      status: enabled ? "published" : prev.status,
      updated_at: nowIso(),
    });
    s.pr_coverage_reports[idx] = next;
    result = { share_token, share_enabled: enabled };
  });
  return result;
}

export async function getPublicCoverageReportByShareToken(token: string) {
  const trimmed = token.trim();
  if (!isShareToken(trimmed)) return null;
  const store = await readStore();
  const row = (store.pr_coverage_reports ?? []).find(
    (report) =>
      report.share_enabled === true &&
      (report.share_token ?? "").trim() === trimmed
  );
  return row ? normalizePrCoverageReport(row) : null;
}

function normalizeMonitorQuery(q: PrMonitorQuery): PrMonitorQuery {
  return {
    ...q,
    languages: String(q.languages ?? "").trim(),
    exclusions: String(q.exclusions ?? ""),
    active: q.active !== false,
    last_run_at: q.last_run_at ?? null,
    notes: String(q.notes ?? ""),
  };
}

export async function listPrMonitorQueries() {
  const store = await readStore();
  return [...(store.pr_monitor_queries ?? [])]
    .map(normalizeMonitorQuery)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createPrMonitorQuery(
  input: Omit<PrMonitorQuery, "id" | "created_at" | "updated_at">
) {
  const item: PrMonitorQuery = {
    ...input,
    languages: String(input.languages ?? "").trim(),
    active: input.active !== false,
    last_run_at: input.last_run_at ?? null,
    id: uid("pmq"),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.pr_monitor_queries) s.pr_monitor_queries = [];
    s.pr_monitor_queries.push(item);
  });
  return item;
}

export async function updatePrMonitorQuery(
  id: string,
  patch: Partial<PrMonitorQuery>
) {
  let updated: PrMonitorQuery | null = null;
  await updateStore((s) => {
    if (!s.pr_monitor_queries) s.pr_monitor_queries = [];
    const idx = s.pr_monitor_queries.findIndex((x) => x.id === id);
    if (idx === -1) return;
    s.pr_monitor_queries[idx] = {
      ...s.pr_monitor_queries[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    };
    updated = s.pr_monitor_queries[idx];
  });
  return updated;
}

export async function deletePrMonitorQuery(id: string) {
  await updateStore((s) => {
    s.pr_monitor_queries = (s.pr_monitor_queries ?? []).filter(
      (x) => x.id !== id
    );
  });
}

export async function listPrMonitorMentions() {
  const store = await readStore();
  return [...(store.pr_monitor_mentions ?? [])]
    .map((m) => normalizeMonitorMention(m))
    .sort((a, b) => compareMentionsByDate(a, b, "newest"));
}

export async function upsertPrMonitorMentions(
  mentions: Omit<PrMonitorMention, "id" | "created_at" | "updated_at">[]
) {
  const created: PrMonitorMention[] = [];
  await updateStore((s) => {
    if (!s.pr_monitor_mentions) s.pr_monitor_mentions = [];
    const byExternal = new Map(
      s.pr_monitor_mentions.map((m) => [m.external_id, m])
    );
    for (const input of mentions) {
      if (input.external_id && byExternal.has(input.external_id)) continue;
      const item = normalizeMonitorMention({
        ...input,
        status: (input.status as PrMonitorMentionStatus) || "new",
        id: uid("pmm"),
        created_at: nowIso(),
        updated_at: nowIso(),
      });
      s.pr_monitor_mentions.push(item);
      byExternal.set(item.external_id, item);
      created.push(item);
    }
  });
  return created;
}

/**
 * Persist a monitoring run in one hub-store write: new mentions + query last_run_at.
 * Avoids a second CAS that commonly hit StoreConflictError under load.
 */
export async function saveMonitorQueryRun(
  queryId: string,
  mentions: Omit<PrMonitorMention, "id" | "created_at" | "updated_at">[]
) {
  const created: PrMonitorMention[] = [];
  const ranAt = nowIso();
  await updateStore((s) => {
    if (!s.pr_monitor_mentions) s.pr_monitor_mentions = [];
    if (!s.pr_monitor_queries) s.pr_monitor_queries = [];
    const byExternal = new Map(
      s.pr_monitor_mentions.map((m) => [m.external_id, m])
    );
    for (const input of mentions) {
      if (input.external_id && byExternal.has(input.external_id)) continue;
      const item = normalizeMonitorMention({
        ...input,
        status: (input.status as PrMonitorMentionStatus) || "new",
        id: uid("pmm"),
        created_at: ranAt,
        updated_at: ranAt,
      });
      s.pr_monitor_mentions.push(item);
      byExternal.set(item.external_id, item);
      created.push(item);
    }
    const idx = s.pr_monitor_queries.findIndex((x) => x.id === queryId);
    if (idx !== -1) {
      s.pr_monitor_queries[idx] = {
        ...s.pr_monitor_queries[idx],
        last_run_at: ranAt,
        updated_at: ranAt,
      };
    }
  });
  return created;
}

export async function updatePrMonitorMention(
  id: string,
  patch: Partial<PrMonitorMention>
) {
  let updated: PrMonitorMention | null = null;
  await updateStore((s) => {
    if (!s.pr_monitor_mentions) s.pr_monitor_mentions = [];
    const idx = s.pr_monitor_mentions.findIndex((x) => x.id === id);
    if (idx === -1) return;
    s.pr_monitor_mentions[idx] = normalizeMonitorMention({
      ...s.pr_monitor_mentions[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    });
    updated = s.pr_monitor_mentions[idx];
  });
  return updated;
}

export async function getPrMonitorSettings(): Promise<PrMonitorSettings> {
  const store = await readStore();
  return normalizeMonitorSettings(store.pr_monitor_settings);
}

export async function updatePrMonitorSettings(
  patch: Partial<PrMonitorSettings>
): Promise<PrMonitorSettings> {
  let next = normalizeMonitorSettings(patch);
  await updateStore((s) => {
    next = normalizeMonitorSettings({
      ...s.pr_monitor_settings,
      ...patch,
      updated_at: nowIso(),
    });
    s.pr_monitor_settings = next;
  });
  return next;
}

export async function deletePrMonitorMention(id: string) {
  await updateStore((s) => {
    s.pr_monitor_mentions = (s.pr_monitor_mentions ?? []).filter(
      (x) => x.id !== id
    );
  });
}

/** Published or due scheduled releases filed on a newsroom. */
export async function listPublishedPressReleases() {
  const store = await readStore();
  const now = new Date();
  return store.content
    .map(withContentPlanableDefaults)
    .filter((c) => isNewsroomIndexRelease(c, now))
    .sort((a, b) => {
      const da = a.due_date || a.updated_at;
      const db = b.due_date || b.updated_at;
      return new Date(db).getTime() - new Date(da).getTime();
    });
}

/** Public story page, including a published standalone release. */
export async function getPublishedPressRelease(id: string) {
  const store = await readStore();
  const item = store.content
    .map(withContentPlanableDefaults)
    .find((row) => row.id === id);
  if (!item || !isPublicReleasePage(item)) return null;
  return item;
}

/** Any press release, including drafts, for the staff preview. */
export async function getPressRelease(id: string) {
  const store = await readStore();
  const item = store.content
    .map(withContentPlanableDefaults)
    .find((row) => row.id === id);
  if (!item || !isPressRelease(item)) return null;
  return item;
}

export async function getEmailSettings(): Promise<EmailSettings> {
  const store = await readStore();
  return normalizeEmailSettings(store.email_settings);
}

export async function updateEmailSettings(
  patch: Partial<EmailSettings>
): Promise<EmailSettings> {
  let next: EmailSettings = normalizeEmailSettings(patch);
  await updateStore((s) => {
    next = normalizeEmailSettings({
      ...s.email_settings,
      ...patch,
      updated_at: nowIso(),
    });
    s.email_settings = next;
  });
  return next;
}

export async function getNewsroomSettings(): Promise<NewsroomSettings> {
  const store = await readStore();
  return normalizeNewsroomSettings(store.newsroom_settings);
}

export async function updateNewsroomSettings(
  patch: Partial<NewsroomSettings>
): Promise<NewsroomSettings> {
  let next: NewsroomSettings = normalizeNewsroomSettings(patch);
  await updateStore((s) => {
    next = normalizeNewsroomSettings({
      ...s.newsroom_settings,
      ...patch,
      updated_at: nowIso(),
    });
    s.newsroom_settings = next;
  });
  return next;
}

function normalizeAudienceFilter(
  filter?: Partial<EmailAudienceFilter> | null
): EmailAudienceFilter {
  return {
    tags: Array.isArray(filter?.tags) ? filter!.tags.map(String) : [],
    country: filter?.country ?? "",
  };
}

function normalizeEmailStats(
  stats?: Partial<EmailCampaignStats> | null
): EmailCampaignStats {
  const recipients = Number(stats?.recipients) || 0;
  const delivered = Number(stats?.delivered) || 0;
  const whole = delivered || recipients;
  const opened = Number(stats?.opened) || 0;
  const clicked = Number(stats?.clicked) || 0;
  // Unique engagement cannot exceed the audience. Cap raced / prefetch counters.
  return {
    recipients,
    delivered,
    opened: whole > 0 ? Math.min(opened, whole) : opened,
    clicked: whole > 0 ? Math.min(clicked, whole) : clicked,
    bounced: Number(stats?.bounced) || 0,
    complained: Number(stats?.complained) || 0,
    unsubscribed: Number(stats?.unsubscribed) || 0,
  };
}

const EMAIL_CAMPAIGN_STATUSES: EmailCampaignStatus[] = [
  "draft",
  "scheduled",
  "sending",
  "sent",
  "failed",
  "cancelled",
];

function normalizeEmailCampaignStatus(
  status: unknown
): EmailCampaignStatus {
  return EMAIL_CAMPAIGN_STATUSES.includes(status as EmailCampaignStatus)
    ? (status as EmailCampaignStatus)
    : "draft";
}

function normalizeEmailTemplate(
  t: Partial<EmailTemplate> & { id: string }
): EmailTemplate {
  return {
    id: t.id,
    name: t.name ?? "Untitled template",
    subject_default: t.subject_default ?? "",
    preview_text_default: t.preview_text_default ?? "",
    html_body: t.html_body ?? "",
    design: normalizeEmailDesign(t.design),
    share_token: (t.share_token ?? "").trim(),
    share_enabled: t.share_enabled === true,
    client_share_token: (t.client_share_token ?? "").trim(),
    client_share_enabled: t.client_share_enabled === true,
    share_latest_decision: t.share_latest_decision ?? "",
    share_latest_approved_by: t.share_latest_approved_by ?? "",
    share_latest_responded_at: t.share_latest_responded_at ?? null,
    created_at: t.created_at ?? nowIso(),
    updated_at: t.updated_at ?? nowIso(),
  };
}

function normalizeEmailAudience(
  a: Partial<EmailAudience> & { id: string }
): EmailAudience {
  return {
    id: a.id,
    name: a.name ?? "Untitled audience",
    description: a.description ?? "",
    list_ids: Array.isArray(a.list_ids) ? a.list_ids : [],
    contact_ids: Array.isArray(a.contact_ids) ? a.contact_ids : [],
    filter: normalizeAudienceFilter(a.filter),
    exclude_unsubscribed: a.exclude_unsubscribed !== false,
    portal_list_id: a.portal_list_id ?? null,
    created_at: a.created_at ?? nowIso(),
    updated_at: a.updated_at ?? nowIso(),
  };
}

function normalizeEmailCampaign(
  c: Partial<EmailCampaign> & { id: string }
): EmailCampaign {
  return {
    id: c.id,
    title: c.title ?? "Untitled campaign",
    status: normalizeEmailCampaignStatus(c.status),
    subject: c.subject ?? "",
    preview_text: c.preview_text ?? "",
    from_name: c.from_name ?? "Peters & May Marketing",
    from_email: c.from_email ?? "hello@petersandmay.com",
    html_body: c.html_body ?? "",
    design: normalizeEmailDesign(c.design),
    template_id: c.template_id ?? null,
    audience_id: c.audience_id ?? null,
    exclude_audience_id: c.exclude_audience_id ?? null,
    list_ids: Array.isArray(c.list_ids) ? c.list_ids : [],
    recipient_ids: Array.isArray(c.recipient_ids) ? c.recipient_ids : [],
    brief: c.brief ?? "",
    hubspot_url: c.hubspot_url ?? "",
    theme_id: c.theme_id ?? null,
    content_id: c.content_id ?? null,
    folder: c.folder ?? "",
    category: emailCampaignCategory(c),
    follow_up_of: c.follow_up_of ?? null,
    adj_open_rate:
      c.adj_open_rate == null || Number.isNaN(Number(c.adj_open_rate))
        ? null
        : Number(c.adj_open_rate),
    adj_click_rate:
      c.adj_click_rate == null || Number.isNaN(Number(c.adj_click_rate))
        ? null
        : Number(c.adj_click_rate),
    scheduled_at: c.scheduled_at ?? null,
    sent_at: c.sent_at ?? null,
    send_claim: c.send_claim ?? "",
    send_heartbeat_at: c.send_heartbeat_at ?? null,
    share_token: (c.share_token ?? "").trim(),
    share_enabled: c.share_enabled === true,
    client_share_token: (c.client_share_token ?? "").trim(),
    client_share_enabled: c.client_share_enabled === true,
    share_latest_decision: c.share_latest_decision ?? "",
    share_latest_approved_by: c.share_latest_approved_by ?? "",
    share_latest_responded_at: c.share_latest_responded_at ?? null,
    stats: normalizeEmailStats(c.stats),
    last_error: c.last_error ?? "",
    created_by: c.created_by ?? "",
    created_at: c.created_at ?? nowIso(),
    updated_at: c.updated_at ?? nowIso(),
  };
}

export async function listEmailTemplates() {
  let store = await readStore();
  if (
    !(store.email_templates ?? []).some(
      (template) => template.id === PRESS_PITCH_TEMPLATE_ID
    )
  ) {
    await updateStore((current) => {
      if (!current.email_templates) current.email_templates = [];
      if (
        current.email_templates.some(
          (template) => template.id === PRESS_PITCH_TEMPLATE_ID
        )
      ) {
        return;
      }
      current.email_templates.push(pressPitchTemplateRecord(nowIso()));
    });
    store = await readStore();
  }
  return [...(store.email_templates ?? [])]
    .map(normalizeEmailTemplate)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getEmailTemplate(id: string) {
  const store = await readStore();
  const found = (store.email_templates ?? []).find((x) => x.id === id);
  return found ? normalizeEmailTemplate(found) : null;
}

export async function createEmailTemplate(
  input: Omit<EmailTemplate, "id" | "created_at" | "updated_at">
) {
  const item = normalizeEmailTemplate({
    ...input,
    id: uid("etpl"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.email_templates) s.email_templates = [];
    s.email_templates.push(item);
  });
  return item;
}

export async function updateEmailTemplate(
  id: string,
  patch: Partial<EmailTemplate>
): Promise<EmailTemplate | null> {
  let updated: EmailTemplate | null = null;
  await updateStore((s) => {
    if (!s.email_templates) s.email_templates = [];
    const idx = s.email_templates.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailTemplate(s.email_templates[idx]);
    const next = normalizeEmailTemplate({
      ...prev,
      ...patch,
      id,
      share_token: prev.share_token ?? "",
      share_enabled: prev.share_enabled === true,
      updated_at: nowIso(),
    });
    s.email_templates[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteEmailTemplate(id: string) {
  await updateStore((s) => {
    s.email_templates = (s.email_templates ?? []).filter((x) => x.id !== id);
  });
}

/** Turn an unlisted staff or client draft approval link on or off. */
export async function setEmailTemplateShare(
  id: string,
  enabled: boolean,
  patch?: Partial<EmailTemplate>,
  audience: ShareAudienceParam = "staff"
): Promise<{ share_token: string; share_enabled: boolean } | null> {
  const { generateShareToken, isShareToken } = await import(
    "@/lib/social/post-share"
  );
  let result: { share_token: string; share_enabled: boolean } | null = null;
  await updateStore((s) => {
    if (!s.email_templates) s.email_templates = [];
    const idx = s.email_templates.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailTemplate(s.email_templates[idx]);
    if (audience === "client") {
      const share_token = isShareToken(prev.client_share_token ?? "")
        ? prev.client_share_token!
        : generateShareToken();
      s.email_templates[idx] = normalizeEmailTemplate({
        ...prev,
        ...(enabled ? patch : undefined),
        id,
        client_share_token: share_token,
        client_share_enabled: enabled,
        updated_at: nowIso(),
      });
      result = { share_token, share_enabled: enabled };
      return;
    }
    const share_token = isShareToken(prev.share_token ?? "")
      ? prev.share_token!
      : generateShareToken();
    s.email_templates[idx] = normalizeEmailTemplate({
      ...prev,
      ...(enabled ? patch : undefined),
      id,
      share_token,
      share_enabled: enabled,
      updated_at: nowIso(),
    });
    result = { share_token, share_enabled: enabled };
  });
  return result;
}

export async function listEmailAudiences() {
  const store = await readStore();
  return [...(store.email_audiences ?? [])]
    .map(normalizeEmailAudience)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createEmailAudience(
  input: Omit<EmailAudience, "id" | "created_at" | "updated_at">
) {
  const item = normalizeEmailAudience({
    ...input,
    list_ids: Array.isArray(input.list_ids) ? input.list_ids : [],
    contact_ids: Array.isArray(input.contact_ids) ? input.contact_ids : [],
    filter: normalizeAudienceFilter(input.filter),
    exclude_unsubscribed: input.exclude_unsubscribed !== false,
    id: uid("eaud"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.email_audiences) s.email_audiences = [];
    s.email_audiences.push(item);
  });
  return item;
}

export async function updateEmailAudience(
  id: string,
  patch: Partial<EmailAudience>
): Promise<EmailAudience | null> {
  let updated: EmailAudience | null = null;
  await updateStore((s) => {
    if (!s.email_audiences) s.email_audiences = [];
    const idx = s.email_audiences.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailAudience(s.email_audiences[idx]);
    const next = normalizeEmailAudience({
      ...prev,
      ...patch,
      id,
      list_ids: Array.isArray(patch.list_ids) ? patch.list_ids : prev.list_ids,
      contact_ids: Array.isArray(patch.contact_ids)
        ? patch.contact_ids
        : prev.contact_ids,
      filter: patch.filter
        ? normalizeAudienceFilter(patch.filter)
        : prev.filter,
      updated_at: nowIso(),
    });
    s.email_audiences[idx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteEmailAudience(id: string) {
  await updateStore((s) => {
    s.email_audiences = (s.email_audiences ?? []).filter((x) => x.id !== id);
  });
}

export async function listEmailGallery(): Promise<EmailGalleryImage[]> {
  const store = await readStore();
  return [...(store.email_gallery ?? [])].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function addEmailGalleryImage(input: {
  name: string;
  url: string;
}): Promise<EmailGalleryImage> {
  const item: EmailGalleryImage = {
    id: uid("egimg"),
    name: input.name.slice(0, 200),
    url: input.url,
    created_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.email_gallery) s.email_gallery = [];
    s.email_gallery.unshift(item);
  });
  return item;
}

export async function listEmailCampaigns() {
  const store = await readStore();
  return [...(store.email_campaigns ?? [])]
    .map(normalizeEmailCampaign)
    .sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
}

export async function getEmailCampaign(id: string) {
  const store = await readStore();
  const found = (store.email_campaigns ?? []).find((x) => x.id === id);
  return found ? normalizeEmailCampaign(found) : null;
}

export async function createEmailCampaign(
  input: Omit<
    EmailCampaign,
    | "id"
    | "created_at"
    | "updated_at"
    | "stats"
    | "folder"
    | "follow_up_of"
    | "adj_open_rate"
    | "adj_click_rate"
    | "category"
  > & {
    stats?: EmailCampaignStats;
    folder?: string;
    follow_up_of?: string | null;
    adj_open_rate?: number | null;
    adj_click_rate?: number | null;
    category?: EmailCampaign["category"];
  }
) {
  const item = normalizeEmailCampaign({
    ...input,
    status: normalizeEmailCampaignStatus(input.status),
    list_ids: Array.isArray(input.list_ids) ? input.list_ids : [],
    recipient_ids: Array.isArray(input.recipient_ids)
      ? input.recipient_ids
      : [],
    stats: input.stats ?? EMPTY_EMAIL_CAMPAIGN_STATS,
    id: uid("ecamp"),
    created_at: nowIso(),
    updated_at: nowIso(),
  });
  await updateStore((s) => {
    if (!s.email_campaigns) s.email_campaigns = [];
    s.email_campaigns.push(item);
  });
  return item;
}

export async function updateEmailCampaign(
  id: string,
  patch: Partial<EmailCampaign>
): Promise<EmailCampaign | null> {
  let updated: EmailCampaign | null = null;
  await updateStore((s) => {
    if (!s.email_campaigns) s.email_campaigns = [];
    const idx = s.email_campaigns.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns[idx]);
    const next = normalizeEmailCampaign({
      ...prev,
      ...patch,
      id,
      status:
        patch.status !== undefined
          ? normalizeEmailCampaignStatus(patch.status)
          : prev.status,
      list_ids: Array.isArray(patch.list_ids) ? patch.list_ids : prev.list_ids,
      recipient_ids: Array.isArray(patch.recipient_ids)
        ? patch.recipient_ids
        : prev.recipient_ids,
      stats: patch.stats
        ? normalizeEmailStats(patch.stats)
        : prev.stats,
      // Only the claim helpers below may change who owns a send.
      send_claim: prev.send_claim,
      send_heartbeat_at: prev.send_heartbeat_at,
      // Share links change only through setEmailCampaignShare.
      share_token: prev.share_token ?? "",
      share_enabled: prev.share_enabled === true,
      updated_at: nowIso(),
    });
    s.email_campaigns[idx] = next;
    updated = next;
  });
  return updated;
}

/** Persist event-projected counters without moving Last updated. */
export async function syncEmailCampaignStats(
  id: string,
  stats: EmailCampaignStats
): Promise<EmailCampaign | null> {
  let updated: EmailCampaign | null = null;
  await updateStore((s) => {
    if (!s.email_campaigns) s.email_campaigns = [];
    const idx = s.email_campaigns.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns[idx]);
    const next = normalizeEmailCampaign({
      ...prev,
      stats,
      updated_at: prev.updated_at,
    });
    s.email_campaigns[idx] = next;
    updated = next;
  });
  return updated;
}

/** Turn an unlisted staff or client draft approval link on or off. */
export async function setEmailCampaignShare(
  id: string,
  enabled: boolean,
  patch?: Partial<EmailCampaign>,
  audience: ShareAudienceParam = "staff"
): Promise<{ share_token: string; share_enabled: boolean } | null> {
  const { generateShareToken, isShareToken } = await import(
    "@/lib/social/post-share"
  );
  let result: { share_token: string; share_enabled: boolean } | null = null;
  await updateStore((s) => {
    if (!s.email_campaigns) s.email_campaigns = [];
    const idx = s.email_campaigns.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns[idx]);
    const content = enabled && patch ? patch : {};
    if (audience === "client") {
      const share_token = isShareToken(prev.client_share_token ?? "")
        ? prev.client_share_token!
        : generateShareToken();
      s.email_campaigns[idx] = normalizeEmailCampaign({
        ...prev,
        ...content,
        id,
        status:
          content.status !== undefined
            ? normalizeEmailCampaignStatus(content.status)
            : prev.status,
        list_ids: Array.isArray(content.list_ids)
          ? content.list_ids
          : prev.list_ids,
        recipient_ids: Array.isArray(content.recipient_ids)
          ? content.recipient_ids
          : prev.recipient_ids,
        stats: content.stats ? normalizeEmailStats(content.stats) : prev.stats,
        send_claim: prev.send_claim,
        send_heartbeat_at: prev.send_heartbeat_at,
        client_share_token: share_token,
        client_share_enabled: enabled,
        updated_at: nowIso(),
      });
      result = { share_token, share_enabled: enabled };
      return;
    }
    const share_token = isShareToken(prev.share_token ?? "")
      ? prev.share_token!
      : generateShareToken();
    s.email_campaigns[idx] = normalizeEmailCampaign({
      ...prev,
      ...content,
      id,
      status:
        content.status !== undefined
          ? normalizeEmailCampaignStatus(content.status)
          : prev.status,
      list_ids: Array.isArray(content.list_ids) ? content.list_ids : prev.list_ids,
      recipient_ids: Array.isArray(content.recipient_ids)
        ? content.recipient_ids
        : prev.recipient_ids,
      stats: content.stats ? normalizeEmailStats(content.stats) : prev.stats,
      send_claim: prev.send_claim,
      send_heartbeat_at: prev.send_heartbeat_at,
      share_token,
      share_enabled: enabled,
      updated_at: nowIso(),
    });
    result = { share_token, share_enabled: enabled };
  });
  return result;
}

/** Public draft preview. Null when the token is unknown or the link is off. */
export async function getPublicEmailByShareToken(token: string) {
  const { isShareToken } = await import("@/lib/social/post-share");
  const { toPublicEmailDraft } = await import("@/lib/email/share");
  const { matchShareAudience } = await import("@/lib/share/review");
  const trimmed = token.trim();
  if (!isShareToken(trimmed)) return null;
  const store = await readStore();
  for (const row of store.email_campaigns ?? []) {
    const campaign = normalizeEmailCampaign(row);
    const audience = matchShareAudience({
      token: trimmed,
      staffToken: campaign.share_token,
      staffEnabled: campaign.share_enabled,
      clientToken: campaign.client_share_token,
      clientEnabled: campaign.client_share_enabled,
    });
    if (!audience) continue;
    const draft = toPublicEmailDraft(
      {
        share_enabled: true,
        share_token: trimmed,
        client_share_token: campaign.client_share_token,
        client_share_enabled: campaign.client_share_enabled,
        title: campaign.title,
        subject: campaign.subject,
        html_body: campaign.html_body,
        sent: campaign.status === "sent" || campaign.status === "sending",
        id: campaign.id,
        kind: "campaign",
      },
      trimmed,
      audience
    );
    if (draft) return draft;
  }
  for (const row of store.email_templates ?? []) {
    const template = normalizeEmailTemplate(row);
    const audience = matchShareAudience({
      token: trimmed,
      staffToken: template.share_token,
      staffEnabled: template.share_enabled,
      clientToken: template.client_share_token,
      clientEnabled: template.client_share_enabled,
    });
    if (!audience) continue;
    const draft = toPublicEmailDraft(
      {
        share_enabled: true,
        share_token: trimmed,
        client_share_token: template.client_share_token,
        client_share_enabled: template.client_share_enabled,
        title: template.name,
        subject: template.subject_default,
        html_body: template.html_body,
        sent: false,
        id: template.id,
        kind: "template",
      },
      trimmed,
      audience
    );
    if (draft) return draft;
  }
  return null;
}

type EmailCampaignRpcError = { code?: string; message?: string };

function isMissingEmailCampaignRpc(error: EmailCampaignRpcError): boolean {
  const message = error.message ?? "";
  return (
    error.code === "PGRST202" ||
    /hub_email_campaign_get|hub_email_campaign_claim|hub_email_campaign_hold|hub_email_campaign_release|hub_email_campaign_bump_stat|schema cache/i.test(
      message
    )
  );
}

function campaignFromRpc(data: unknown): EmailCampaign | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const row = data as EmailCampaign;
  if (typeof row.id !== "string" || !row.id.trim()) return null;
  return normalizeEmailCampaign(row);
}

/**
 * Take ownership of a send. The check and the write run in one store
 * mutation, so two callers racing for the same campaign get one claim.
 * Returns the claim id, or null when the send is not claimable.
 */
export async function claimEmailCampaignSend(
  id: string,
  rule: ClaimRule & { clearSchedule?: boolean }
): Promise<string | null> {
  const next = uid("send");
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_email_campaign_claim", {
      p_campaign_id: id,
      p_claim: next,
      p_from: rule.from,
      p_due_only: rule.dueOnly === true,
      p_clear_schedule: rule.clearSchedule === true,
      p_lock_ms: SEND_LOCK_MS,
    });
    if (!error) {
      if (typeof data === "string" && data.trim()) {
        forgetRemoteStore();
        return data;
      }
      return null;
    }
    if (!isMissingEmailCampaignRpc(error)) throw new Error(error.message);
  }

  let claim: string | null = null;
  await updateStore((s) => {
    claim = null;
    const idx = (s.email_campaigns ?? []).findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns![idx]);
    if (!canClaimSend(prev, rule)) return;
    const now = nowIso();
    s.email_campaigns![idx] = {
      ...prev,
      status: "sending",
      scheduled_at: rule.clearSchedule ? null : prev.scheduled_at,
      last_error: "",
      send_claim: next,
      send_heartbeat_at: now,
      updated_at: now,
    };
    claim = next;
  });
  return claim;
}

/**
 * Confirm the runner still owns the send, refreshing the heartbeat when it
 * is getting old. False after a cancel or after another runner took over.
 */
export async function holdEmailCampaignSend(id: string, claim: string): Promise<boolean> {
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_email_campaign_hold", {
      p_campaign_id: id,
      p_claim: claim,
      p_heartbeat_ms: SEND_HEARTBEAT_MS,
    });
    if (!error) {
      // Hold may refresh the heartbeat; only invalidate when ownership is confirmed.
      if (data === true) forgetRemoteStore();
      return data === true;
    }
    if (!isMissingEmailCampaignRpc(error)) throw new Error(error.message);
  }

  const fresh = await readStoreFresh();
  const current = (fresh.email_campaigns ?? []).find((x) => x.id === id);
  if (!current || !holdsSend(normalizeEmailCampaign(current), claim)) return false;
  if (Date.now() - sendHeartbeatAt(normalizeEmailCampaign(current)) < SEND_HEARTBEAT_MS) {
    return true;
  }
  let held = false;
  await updateStore((s) => {
    held = false;
    const idx = (s.email_campaigns ?? []).findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns![idx]);
    if (!holdsSend(prev, claim)) return;
    s.email_campaigns![idx] = { ...prev, send_heartbeat_at: nowIso() };
    held = true;
  });
  return held;
}

/** Finish a send and give up the claim. Null when the runner no longer owns it. */
export async function releaseEmailCampaignSend(
  id: string,
  claim: string,
  patch: Partial<EmailCampaign>
): Promise<EmailCampaign | null> {
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_email_campaign_release", {
      p_campaign_id: id,
      p_claim: claim,
      p_patch: {
        ...patch,
        ...(patch.status !== undefined
          ? { status: normalizeEmailCampaignStatus(patch.status) }
          : {}),
        ...(patch.stats ? { stats: normalizeEmailStats(patch.stats) } : {}),
      },
    });
    if (!error) {
      const stored = campaignFromRpc(data);
      if (stored) forgetRemoteStore();
      return stored;
    }
    if (!isMissingEmailCampaignRpc(error)) throw new Error(error.message);
  }

  let updated: EmailCampaign | null = null;
  await updateStore((s) => {
    updated = null;
    const idx = (s.email_campaigns ?? []).findIndex((x) => x.id === id);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns![idx]);
    if (!holdsSend(prev, claim)) return;
    const next = normalizeEmailCampaign({
      ...prev,
      ...patch,
      id,
      status:
        patch.status !== undefined
          ? normalizeEmailCampaignStatus(patch.status)
          : prev.status,
      stats: patch.stats ? normalizeEmailStats(patch.stats) : prev.stats,
      send_claim: "",
      send_heartbeat_at: null,
      updated_at: nowIso(),
    });
    s.email_campaigns![idx] = next;
    updated = next;
  });
  return updated;
}

export async function deleteEmailCampaign(id: string) {
  await updateStore((s) => {
    s.email_campaigns = (s.email_campaigns ?? []).filter((x) => x.id !== id);
  });
}

export async function listEmailSuppressions() {
  const store = await readStore();
  return [...(store.email_suppressions ?? [])].sort((a, b) =>
    a.email.localeCompare(b.email)
  );
}

export async function findEmailSuppression(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const store = await readStore();
  return (
    (store.email_suppressions ?? []).find(
      (s) => s.email.trim().toLowerCase() === normalized
    ) ?? null
  );
}

export async function addEmailSuppression(input: {
  email: string;
  reason: EmailSuppressionReason;
  detail?: string | null;
  contact_id?: string | null;
  campaign_id?: string | null;
}) {
  const email = input.email.trim().toLowerCase();
  if (!email) return null;
  const detail =
    typeof input.detail === "string" ? input.detail.trim().slice(0, 320) : "";
  const existing = await findEmailSuppression(email);
  if (existing) {
    if (detail && existing.reason === "unsubscribe" && existing.detail !== detail) {
      await updateStore((s) => {
        const row = (s.email_suppressions ?? []).find((item) => item.id === existing.id);
        if (row) row.detail = detail;
      });
      return { ...existing, detail };
    }
    return existing;
  }
  const item: EmailSuppression = {
    id: uid("esup"),
    email,
    reason: input.reason,
    detail: detail || undefined,
    contact_id: input.contact_id ?? null,
    campaign_id: input.campaign_id ?? null,
    created_at: nowIso(),
  };
  await updateStore((s) => {
    if (!s.email_suppressions) s.email_suppressions = [];
    s.email_suppressions.push(item);
  });
  return item;
}

/** Lift a preference-page unsubscribe. Bounce and complaint rows stay. */
export async function removeUnsubscribeSuppression(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return;
  await updateStore((s) => {
    s.email_suppressions = (s.email_suppressions ?? []).filter(
      (row) =>
        !(
          row.email.trim().toLowerCase() === normalized &&
          row.reason === "unsubscribe"
        )
    );
  });
}

/** Bounce and delivery rows for one address, from the store and the event log. */
export async function listAddressDeliveryEvents(email: string): Promise<EmailEvent[]> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];
  const store = await readStore();
  const local = (store.email_events ?? []).filter((event) => {
    const address = event.email.trim().toLowerCase();
    return (
      address === normalized &&
      (event.kind === "bounced" || event.kind === "delivered")
    );
  });
  const { listAddressDeliveryRows } = await import("@/lib/email/event-log");
  const remote = await listAddressDeliveryRows(normalized);
  const seen = new Set<string>();
  const merged: EmailEvent[] = [];
  for (const event of [...remote, ...local]) {
    const key = event.resend_message_id
      ? `${event.kind}:${event.resend_message_id}`
      : event.id;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }
  return merged.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );
}

/** Campaign, address, and kind for every event. The email list counts these. */
export async function listEmailStatEvents(): Promise<
  Array<Pick<EmailEvent, "campaign_id" | "email" | "kind">>
> {
  const store = await readStore();
  const local = (store.email_events ?? []).map((event) => ({
    campaign_id: event.campaign_id,
    email: event.email,
    kind: event.kind,
  }));
  const remote = await listEmailStatKeyRows();
  return [...remote, ...local];
}

/** Whether this address already recorded this kind of event on the campaign. */
export async function hasEmailCampaignEvent(
  campaignId: string,
  email: string,
  kind: EmailEventKind
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!campaignId || !normalized) return false;
  const store = await readStore();
  if (
    (store.email_events ?? []).some(
      (event) =>
        event.campaign_id === campaignId &&
        event.kind === kind &&
        event.email.trim().toLowerCase() === normalized
    )
  ) {
    return true;
  }
  return hasEmailEventRow(campaignId, normalized, kind);
}

export async function listEmailEvents(
  campaignId?: string,
  options?: { kinds?: EmailEventKind[] }
) {
  const kinds = options?.kinds;
  const kindSet = kinds && kinds.length > 0 ? new Set(kinds) : null;
  const store = await readStore();
  let rows = [...(store.email_events ?? [])];
  if (campaignId) {
    rows = rows.filter((e) => e.campaign_id === campaignId);
  }
  if (kindSet) {
    rows = rows.filter((e) => kindSet.has(e.kind));
  }
  const { listEmailEventRows } = await import("@/lib/email/event-log");
  const extra = await listEmailEventRows(
    campaignId,
    kinds ? { kinds } : undefined
  );
  const seen = new Set<string>();
  const merged: EmailEvent[] = [];
  for (const event of [...extra, ...rows]) {
    const key = event.resend_message_id
      ? `${event.kind}:${event.resend_message_id}`
      : event.id;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }
  return merged.sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

/** Lower-case addresses already sent this campaign. Throws if the log can't be read in full. */
export async function listSentEmailAddresses(campaignId: string): Promise<Set<string>> {
  const store = await readStoreFresh();
  const sent = new Set<string>();
  for (const event of store.email_events ?? []) {
    if (event.campaign_id === campaignId && event.kind === "sent") {
      const email = event.email.trim().toLowerCase();
      if (email) sent.add(email);
    }
  }
  const { listSentEmailRows } = await import("@/lib/email/event-log");
  for (const email of await listSentEmailRows(campaignId)) sent.add(email);
  return sent;
}

export async function appendEmailEvent(input: {
  campaign_id: string;
  contact_id?: string | null;
  email: string;
  kind: EmailEventKind;
  resend_message_id?: string;
  meta?: string;
  link?: string;
  user_agent?: string;
  created_at?: string;
}) {
  const [item] = await appendEmailEvents([input]);
  return item;
}

/** Record a batch of send or tracking events. */
export async function appendEmailEvents(
  inputs: Array<{
    campaign_id: string;
    contact_id?: string | null;
    email: string;
    kind: EmailEventKind;
    resend_message_id?: string;
    meta?: string;
    link?: string;
    user_agent?: string;
    created_at?: string;
  }>
) {
  if (inputs.length === 0) return [];
  const items: EmailEvent[] = inputs.map((input) => {
    const stamped = input.created_at ? new Date(input.created_at) : null;
    return {
      id: uid("eevt"),
      campaign_id: input.campaign_id,
      contact_id: input.contact_id ?? null,
      email: input.email.trim().toLowerCase(),
      kind: input.kind,
      resend_message_id: input.resend_message_id ?? "",
      meta: input.meta ?? "",
      link: input.link?.trim() ?? "",
      user_agent: input.user_agent?.trim() ?? "",
      created_at:
        stamped && !Number.isNaN(stamped.getTime()) ? stamped.toISOString() : nowIso(),
    };
  });
  if (hasServiceRoleKey()) {
    const { insertEmailEventRows } = await import("@/lib/email/event-log");
    await insertEmailEventRows(items);
    return items;
  }
  await updateStore((s) => {
    if (!s.email_events) s.email_events = [];
    s.email_events.push(...items);
  });
  return items;
}

export async function bumpEmailCampaignStat(
  campaignId: string,
  field: keyof EmailCampaignStats,
  delta = 1,
  touchUpdated = true
) {
  if (hasServiceRoleKey()) {
    const supabase = createServiceClient();
    const { data, error } = await supabase.rpc("hub_email_campaign_bump_stat", {
      p_campaign_id: campaignId,
      p_field: field,
      p_delta: delta,
      p_touch_updated: touchUpdated,
    });
    if (!error) {
      const stored = campaignFromRpc(data);
      if (stored) forgetRemoteStore();
      return stored;
    }
    if (!isMissingEmailCampaignRpc(error)) throw new Error(error.message);
  }

  let updated: EmailCampaign | null = null;
  await updateStore((s) => {
    if (!s.email_campaigns) s.email_campaigns = [];
    const idx = s.email_campaigns.findIndex((x) => x.id === campaignId);
    if (idx === -1) return;
    const prev = normalizeEmailCampaign(s.email_campaigns[idx]);
    let next = (prev.stats[field] || 0) + delta;
    if (field === "opened" || field === "clicked") {
      const whole = prev.stats.delivered || prev.stats.recipients;
      if (whole > 0) next = Math.min(next, whole);
    }
    const stats = { ...prev.stats, [field]: next };
    s.email_campaigns[idx] = normalizeEmailCampaign({
      ...prev,
      stats,
      updated_at: touchUpdated ? nowIso() : prev.updated_at,
    });
    updated = s.email_campaigns[idx];
  });
  return updated;
}

/**
 * Resolve recipients for a campaign or audience.
 * Marketing sends require marketing_consent. Pitch sends use press and mixed lists
 * and still honour the suppression list.
 */
export async function resolveEmailRecipients(opts: {
  audienceId?: string | null;
  excludeAudienceId?: string | null;
  listIds?: string[];
  recipientIds?: string[];
  excludeUnsubscribed?: boolean;
  purpose?: "marketing" | "pitch";
}): Promise<Contact[]> {
  const store = await readStore();
  const contacts = await listContacts();
  const index = buildRecipientIndex({ ...store, contacts });
  return matchEmailRecipients(index, opts);
}

/** Recipient totals for every audience, from one contact index. */
export async function countAudienceRecipients(
  audienceIds: string[]
): Promise<Map<string, number>> {
  const store = await readStore();
  const contacts = await listContacts();
  const index = buildRecipientIndex({ ...store, contacts });
  const counts = new Map<string, number>();
  for (const id of audienceIds) {
    counts.set(id, countEmailRecipients(index, { audienceId: id }));
  }
  return counts;
}

export async function listAssistantReviews(): Promise<AssistantReview[]> {
  const store = await readStore();
  return capAssistantReviews(
    (store.assistant_reviews ?? []).map((row) => normalizeAssistantReview(row))
  ).sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
}

export async function getAssistantReview(
  id: string
): Promise<AssistantReview | null> {
  const store = await readStore();
  const row = (store.assistant_reviews ?? []).find((item) => item.id === id);
  return row ? normalizeAssistantReview(row) : null;
}

export async function createAssistantReview(input: {
  user_id: string;
  user_name: string;
  mode: AssistantMode | string;
  user_prompt?: string;
  assistant_reply?: string;
  command_text?: string;
  outcome?: AssistantReviewOutcome;
  error_message?: string;
  rating?: "up" | "down" | null;
  note?: string;
  message_id?: string;
}): Promise<AssistantReview> {
  const stamp = nowIso();
  const item = normalizeAssistantReview({
    id: uid("asr"),
    created_at: stamp,
    updated_at: stamp,
    user_id: input.user_id,
    user_name: input.user_name,
    mode: input.mode,
    user_prompt: input.user_prompt ?? "",
    assistant_reply: input.assistant_reply ?? "",
    command_text: input.command_text ?? "",
    outcome: input.outcome ?? "none",
    error_message: input.error_message ?? "",
    rating: input.rating ?? null,
    note: input.note ?? "",
    message_id: input.message_id ?? "",
  });
  await updateStore((s) => {
    if (!s.assistant_reviews) s.assistant_reviews = [];
    s.assistant_reviews = capAssistantReviews([item, ...s.assistant_reviews]);
  });
  return item;
}

export async function updateAssistantReview(
  id: string,
  patch: Partial<
    Pick<
      AssistantReview,
      | "outcome"
      | "command_text"
      | "assistant_reply"
      | "error_message"
      | "rating"
      | "note"
      | "message_id"
    >
  >
): Promise<AssistantReview | null> {
  let updated: AssistantReview | null = null;
  await updateStore((s) => {
    if (!s.assistant_reviews) s.assistant_reviews = [];
    const idx = s.assistant_reviews.findIndex((row) => row.id === id);
    if (idx === -1) return;
    const next = normalizeAssistantReview({
      ...s.assistant_reviews[idx],
      ...patch,
      id,
      updated_at: nowIso(),
    });
    s.assistant_reviews[idx] = next;
    s.assistant_reviews = capAssistantReviews(s.assistant_reviews);
    updated = next;
  });
  return updated;
}
