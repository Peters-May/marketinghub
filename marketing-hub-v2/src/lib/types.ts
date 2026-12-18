import type { EmailDesign } from "@/lib/email/design/types";
import type { PlannerFields } from "@/lib/events/planner";

export type UserRole = "admin" | "staff" | "seo" | "media_guest";

export type Profile = {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  /** Enquiry-style office label, such as UK or Southampton. */
  office?: string;
};

/** Hub access directory roles (Admin → Users). */
export type HubAccessRole = "admin" | "member" | "seo" | "external";

export type HubUser = {
  id: string;
  email: string;
  full_name: string;
  role: HubAccessRole;
  notes: string;
  /** Member-only grant for Website chat. Admins do not need this; SEO never has it. */
  website_chat?: boolean;
  /** Present when loaded from Supabase Auth. */
  last_sign_in_at?: string | null;
  /** Null until the user accepts invite / confirms email (Supabase). */
  email_confirmed_at?: string | null;
  /** Set when an invite was sent (Supabase). */
  invited_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type EventItem = PlannerFields & {
  id: string;
  title: string;
  /** Null when the date still needs adding (not shown on calendar). */
  starts_at: string | null;
  ends_at: string | null;
  location: string;
  event_type: string;
  /** Business division (Racing, Commercial, Leisure, …) */
  division: string;
  notes: string;
  link_url: string;
  /** Company gate — Peters & May are attending (not individual RSVP). */
  pm_attending: boolean;
  /** Attendance checklist — hotel/rooms sorted. */
  accommodation_arranged: boolean;
  /** Attendance checklist — stand/travel/hotel costs gathered. */
  costs_collected: boolean;
  /** Attendance checklist — stand / visitor passes / exhibitor entry. */
  stand_or_passes_booked: boolean;
  /** Attendance checklist — PR assets / press kit for the show. */
  press_kit_ready: boolean;
  /** Admin checklist — company social post for this event is done. */
  social_media_post_completed: boolean;
  /** Admin checklist — personal/staff social graphics for this event are done. */
  personal_social_media_graphics_completed: boolean;
  /** Admin checklist — PR outreach to event organisers has been made. */
  reached_out_for_pr_to_organisers: boolean;
  /** Attendance checklist — hotel is booked. */
  hotel_booked: boolean;
  /**
   * Checklist keys set to true are not applicable and are left out of the count.
   */
  attendance_checklist_na: Partial<Record<string, boolean>>;
  /** Hotel booking — property name. */
  hotel_name: string;
  /** Hotel booking — confirmation / booking reference. */
  hotel_confirmation: string;
  /** Hotel booking — check-in date (yyyy-MM-dd or empty). */
  hotel_check_in: string;
  /** Hotel booking — check-out date (yyyy-MM-dd or empty). */
  hotel_check_out: string;
  /** Hotel booking — guests / room summary. */
  hotel_guests: string;
  /** Hotel booking — cost estimate as free text (e.g. £2,400). */
  hotel_cost_estimate: string;
  /** Hotel booking — confirmation or booking URL. */
  hotel_booking_url: string;
  /** Hotel booking — extras (second hotel, late checkout, etc.). */
  hotel_notes: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Per-user RSVP for an event (logged-in staff). */
export type EventAttendanceStatus =
  | "attending"
  | "maybe"
  | "not_attending"
  | "interested";

export type EventAttendance = {
  id: string;
  event_id: string;
  user_id: string;
  /** Display name captured at RSVP time. */
  user_name: string;
  attendance_status: EventAttendanceStatus;
  /** Office label for this person on this event. */
  office?: string;
  /** Role at the event, such as stand lead. */
  role?: string;
  arrival_on?: string | null;
  departure_on?: string | null;
  created_at: string;
  updated_at: string;
};

export type EventOffice = {
  id: string;
  event_id: string;
  office: string;
  notes: string;
  created_at: string;
};

export type EventBookingKind = "hotel" | "flight" | "other";

export type EventBooking = {
  id: string;
  event_id: string;
  kind: EventBookingKind;
  /** Empty when the booking is shared rather than one person's. */
  attendee_user_id: string | null;
  attendee_name: string;
  label: string;
  /** Confirmation or ticket reference. Hidden unless admin or the attendee. */
  reference: string;
  starts_on: string;
  ends_on: string;
  cost_estimate: string;
  url: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type EventCostCategory =
  | "travel"
  | "accommodation"
  | "marketing_materials"
  | "other";

export type EventCostCurrency = "GBP" | "EUR" | "USD" | "AUD";

/** One line on an event's working costs sheet. Not the annual budget. */
export type EventCostLine = {
  id: string;
  event_id: string;
  category: EventCostCategory;
  description: string;
  /** Null until the amount is known. */
  amount: number | null;
  currency: EventCostCurrency;
  staff_user_id: string | null;
  /** Name at the time the line was saved. */
  staff_name: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** A sent "please add your costs" request, kept on the sheet for the team. */
export type EventCostRequest = {
  id: string;
  event_id: string;
  staff_user_id: string;
  /** Name at the time the request was sent. */
  staff_name: string;
  requested_by_user_id: string;
  /** Name at the time the request was sent. */
  requested_by_name: string;
  created_at: string;
};

export type AttendanceRequestStatus = "draft" | "open" | "closed";
export type AttendanceRequestLineStatus = "requested" | "approved" | "declined";

export type EventAttendanceRequest = {
  id: string;
  year: number;
  title: string;
  office: string;
  status: AttendanceRequestStatus;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type EventAttendanceRequestLine = {
  id: string;
  request_id: string;
  event_id: string | null;
  event_title: string;
  user_id: string | null;
  person_name: string;
  office: string;
  role: string;
  status: AttendanceRequestLineStatus;
  notes: string;
  created_at: string;
};

export type ProfileOffice = {
  user_id: string;
  office: string;
};

export type HubNotification = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
};

export type NotificationRule = {
  id: string;
  key: "event_prep" | "task_due";
  enabled: boolean;
  days_before: number;
};

export type AutomationRun = {
  id: string;
  key: string;
  started_at: string;
  finished_at: string;
  status: "ok" | "error";
  summary: string;
};

export type ContentStatus =
  | "idea"
  | "draft"
  | "review"
  | "approved"
  | "scheduled"
  | "published"
  | "cancelled";

/** Audience for an unlisted share-for-approval link. */
export type ShareAudience = "staff" | "client";

/** Decision recorded on a public share-for-approval response. */
export type ShareReviewDecision = "approved" | "changes_requested";

export type ShareReviewTargetType =
  | "content"
  | "email_campaign"
  | "email_template";

export type ShareTaggedPerson = {
  name: string;
  email?: string;
};

/** One returned approval / amendment from a share link. */
export type ShareReviewResponse = {
  id: string;
  target_type: ShareReviewTargetType;
  target_id: string;
  audience: ShareAudience;
  decision: ShareReviewDecision;
  /** Caption/subject shown when the reviewer opened the form. */
  original_caption: string;
  original_subject: string;
  amended_caption: string;
  amended_subject: string;
  notes: string;
  tagged_people: ShareTaggedPerson[];
  added_image_urls: string[];
  approved_by_name: string;
  approved_by_email: string;
  approved_by_role: string;
  created_at: string;
};

/** Reply on a strategy-plan text annotation. */
export type PlanAnnotationReply = {
  id: string;
  body: string;
  author_name: string;
  author_user_id: string;
  created_at: string;
};

/**
 * Adobe-style text-selection comment on a marketing plan draft.
 * Anchored with quote + prefix/suffix (Hypothesis-style).
 */
export type PlanAnnotation = {
  id: string;
  plan_id: string;
  quote: string;
  prefix: string;
  suffix: string;
  section_id: string;
  body: string;
  author_name: string;
  author_user_id: string;
  created_at: string;
  resolved_at: string | null;
  replies: PlanAnnotationReply[];
};

export type ReleasePerson = {
  name: string;
  role: string;
  organisation: string;
  email: string;
  phone: string;
};

export type ReleaseBlock =
  | { id: string; type: "text"; html: string }
  | { id: string; type: "header"; text: string }
  | { id: string; type: "subheader"; text: string }
  | { id: string; type: "lead"; html: string }
  | { id: string; type: "ul"; items: string[] }
  | { id: string; type: "ol"; items: string[] }
  | { id: string; type: "quote"; text: string; attribution: string }
  | { id: string; type: "annotation"; html: string }
  | { id: string; type: "table"; rows: string[][] }
  | { id: string; type: "divider" }
  | { id: string; type: "image"; src: string; alt: string; caption: string }
  | { id: string; type: "gallery"; images: { src: string; alt: string }[] }
  | { id: string; type: "full_image"; src: string; alt: string; caption: string }
  | { id: string; type: "full_video"; src: string; poster: string }
  | { id: string; type: "button"; label: string; href: string }
  | { id: string; type: "authors"; people: ReleasePerson[] }
  | { id: string; type: "spokespeople"; people: ReleasePerson[] };

export type ReleaseBlockType = ReleaseBlock["type"];

export type ReleaseAttachment = {
  name: string;
  url: string;
};

export type ReleaseSeo = {
  canonical: string;
  keywords: string;
  noindex: boolean;
  nofollow: boolean;
  noarchive: boolean;
  nosnippet: boolean;
  notranslate: boolean;
  noimageindex: boolean;
  redirect_url: string;
  redirect_enabled: boolean;
};

/** Block body and publishing options for a press release. */
export type PressReleaseDocument = {
  blocks: ReleaseBlock[];
  show_date: boolean;
  tags: string[];
  show_tags: boolean;
  journalist_toolbox: boolean;
  attachments: ReleaseAttachment[];
  share_title: string;
  share_description: string;
  seo: ReleaseSeo;
};

export type ContentItem = {
  id: string;
  title: string;
  /** Platforms / outlets (LinkedIn, Instagram, …) — one or more */
  channel: string[];
  /** Kind of piece from source post_type (Social, Editorial, Newsletter, …) */
  content_type: string;
  owner: string;
  /** Set only when the owner text matches one hub user name exactly. */
  owner_user_id?: string | null;
  /** Publish / go-live date (calendar) */
  due_date: string | null;
  /** Optional internal deadline (Content table date_due) */
  deadline_date: string | null;
  status: ContentStatus;
  category: string;
  priority: string;
  website: string;
  /** Social caption / post copy (Content table content_post_text) */
  caption: string;
  /** Linked quarterly theme (content lives here; Themes page may still use mains for tree). */
  theme_id: string | null;
  planable_url: string;
  /** Planable post id (primary page when multi-page group). */
  planable_post_id: string;
  /** Planable groupId — one Hub card for multi-channel posts. */
  planable_group_id: string;
  /** Planable page ids linked to this piece. */
  planable_page_ids: string[];
  /** Last successful Planable sync timestamp (ISO). */
  last_synced_at: string | null;
  /** Who last wrote syncable fields — loop prevention. */
  sync_source: "hub" | "planable" | "";
  /** Asset / Canva URLs (newline-separated when multiple) */
  asset_url: string;
  notes: string;
  /**
   * Unlisted staff approval token. Anyone with the link can review the social
   * mock; the Hub login is not required. Empty when a link has never been created.
   */
  share_token?: string;
  /** When false, an existing staff token does not open the public review. */
  share_enabled?: boolean;
  /** Unlisted client approval token. Empty until a client link is created. */
  client_share_token?: string;
  /** When false, an existing client token does not open the public review. */
  client_share_enabled?: boolean;
  /** Latest share-review decision for list/drawer reference. */
  share_latest_decision?: ShareReviewDecision | "";
  /** Latest Approved by / Reviewed by name. */
  share_latest_approved_by?: string;
  /** ISO timestamp of the latest share-review response. */
  share_latest_responded_at?: string | null;
  /** Homepage hero on the public newsroom. */
  pin_homepage?: boolean;
  /** Included in the public newsroom slider. */
  in_slider?: boolean;
  /**
   * Newsroom this story is filed under.
   * Undefined uses the default newsroom. Empty string means not assigned.
   */
  newsroom_name?: string;
  /** Dateline city on a press release, e.g. London. */
  pr_location?: string;
  /** About-the-company block under a press release. */
  pr_boilerplate?: string;
  /** Media contact block under a press release. */
  pr_contact?: string;
  /** Block body, tags, sharing, and SEO for a press release. */
  pr_document?: PressReleaseDocument;
  created_at: string;
  updated_at: string;
};

export type SponsorshipStatus =
  | "prospect"
  | "negotiating"
  | "confirmed"
  | "active"
  | "complete"
  | "declined";

/** Sponsorship packages or industry memberships — both live under Partners. */
export type PartnerKind = "sponsorship" | "membership";
/** A membership can be an association membership or a directory/profile listing. */
export type MembershipType = "membership" | "directory_listing";

export type Sponsorship = {
  id: string;
  kind: PartnerKind;
  /** Only applies when kind is membership. */
  membership_type: MembershipType;
  partner: string;
  package_name: string;
  starts_at: string | null;
  ends_at: string | null;
  value: string;
  status: SponsorshipStatus;
  deliverables: string;
  owner: string;
  onedrive_url: string;
  notes: string;
  /** Display name of who added the record. */
  created_by: string;
  /** Auth user id of who added — members edit only their own memberships. */
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ContactKind = "person" | "company";

export type Contact = {
  id: string;
  /** People vs supplier / vendor companies. */
  kind: ContactKind;
  name: string;
  organisation: string;
  role: string;
  email: string;
  phone: string;
  /** Company website (mainly for kind=company). */
  website: string;
  /** What the company does — e.g. clothing, print (mainly for kind=company). */
  services: string;
  tags: string[];
  notes: string;
  /** Hub user (auth) linked to this contact — members edit only their linked record. */
  user_id: string | null;
  /** Journalist / media contact (shown in PR module). */
  is_press: boolean;
  /** Peters & May spokesperson shown on the public newsroom. */
  is_spokesperson?: boolean;
  /** Optional headshot URL for the public newsroom press contacts. */
  photo_url?: string;
  /** Coverage beat — e.g. yachting, freight, logistics. */
  beat: string;
  /** Publication / outlet name when distinct from organisation. */
  outlet: string;
  /** Country or market focus. */
  country: string;
  /** Topics they prefer to cover. */
  preferred_topics: string;
  /** Last outreach / contact date (ISO date or datetime). */
  last_contacted_at: string | null;
  /**
   * Marketing email opt-in. null = unknown; false = suppressed;
   * true = may include on marketing lists / email export.
   */
  marketing_consent: boolean | null;
  /** Preference-page lists this person has asked to leave. */
  email_topic_opt_outs?: string[];
  /** Portal CRM contact id when this person was synced from the customer list. */
  portal_contact_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailListKind = "press" | "marketing" | "mixed";

/** Saved list for PR or marketing email targeting (store key: media_lists). */
export type MediaList = {
  id: string;
  name: string;
  description: string;
  /** Contact ids on this list. */
  contact_ids: string[];
  /** Audience kind — press journalists vs marketing subscribers. */
  list_kind: EmailListKind;
  /** How the list was populated. */
  source: string;
  /** Portal contact_lists id when this list is synced from the Portal. */
  portal_list_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailChannel = "pr" | "marketing";

export type PrPitchStatus =
  | "draft"
  | "exported"
  | "sent_external"
  | "archived";

/** Email draft — PR or marketing outreach (Outlook export). Store: pr_pitches. */
export type PrPitch = {
  id: string;
  title: string;
  subject: string;
  /** Plain or HTML body; merge fields {{name}}, {{outlet}}, {{organisation}}, … */
  body: string;
  status: PrPitchStatus;
  /** Audience channel — both export via Outlook by default. */
  channel: EmailChannel;
  preview_text: string;
  from_name: string;
  from_email: string;
  campaign_tag: string;
  theme_id: string | null;
  /** Optional legacy single list; prefer list_ids. */
  media_list_id: string | null;
  /** One or more media/email lists. */
  list_ids: string[];
  /** Explicit recipient contact ids (overrides / supplements lists). */
  recipient_ids: string[];
  /** Linked press release or newsletter (content id). */
  content_id: string | null;
  /** Linked event id. */
  event_id: string | null;
  /** When staff downloaded / opened for Outlook. */
  exported_at: string | null;
  /** Optional external tool deep link (legacy / unused in primary flow). */
  hubspot_url: string;
  /** Parent draft id when this is a follow-up. */
  parent_draft_id: string | null;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type PrCoverageSentiment = "positive" | "neutral" | "negative" | "";

/** Channel used to group clips in coverage books. */
export type PrCoverageChannel =
  | "online"
  | "social"
  | "linkedin"
  | "offline"
  | "";

/** Manual or promoted media coverage / clipping. */
export type PrCoverage = {
  id: string;
  title: string;
  url: string;
  outlet: string;
  published_at: string | null;
  sentiment: PrCoverageSentiment;
  notes: string;
  /** Online / social / LinkedIn / offline. Empty = infer from URL when needed. */
  channel: PrCoverageChannel;
  /** Public screenshot or article preview image URL. */
  screenshot_url: string;
  /** Publication-wide audience / reach figure (manual). */
  audience: number | null;
  /** Estimated lifetime views (manual). */
  estimated_views: number | null;
  /** Moz-style domain authority 0–100 (manual). */
  domain_authority: number | null;
  pitch_id: string | null;
  content_id: string | null;
  event_id: string | null;
  /** Set when promoted from a monitor mention. */
  monitor_mention_id: string | null;
  created_at: string;
  updated_at: string;
};

/** Snapshot of a coverage clip inside a shareable coverage book. */
export type PrCoverageReportItem = {
  coverage_id: string;
  title: string;
  url: string;
  outlet: string;
  published_at: string | null;
  channel: PrCoverageChannel;
  screenshot_url: string;
  audience: number | null;
  estimated_views: number | null;
  domain_authority: number | null;
  notes: string;
  sort_order: number;
  featured?: boolean;
};

export type PrCoverageReportStatus = "draft" | "published";

/** Curated CoverageBook-style report over promoted/logged clips. */
export type PrCoverageReport = {
  id: string;
  title: string;
  summary: string;
  status: PrCoverageReportStatus;
  items: PrCoverageReportItem[];
  share_token: string;
  share_enabled: boolean;
  created_at: string;
  updated_at: string;
};

/** Brand / keyword query for media monitoring. */
export type PrMonitorQuery = {
  id: string;
  name: string;
  keywords: string;
  /** Comma-separated terms to exclude. */
  exclusions: string;
  /**
   * Comma-separated NewsAPI language codes (e.g. en,nl,de).
   * Empty = all languages (no language filter).
   */
  languages: string;
  active: boolean;
  last_run_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Ingested mention awaiting promote-to-coverage or dismiss. */
export type PrMonitorMentionStatus = "new" | "promoted" | "dismissed";

export type PrMonitorMentionSource =
  | "newsapi"
  | "gdelt"
  | "reddit"
  | "bluesky"
  | "linkedin"
  | "instagram"
  | "facebook"
  | "x"
  | "youtube"
  | "forum"
  | "import"
  | "manual";

export type PrMonitorMention = {
  id: string;
  query_id: string;
  title: string;
  url: string;
  outlet: string;
  published_at: string | null;
  snippet: string;
  status: PrMonitorMentionStatus;
  sentiment: PrCoverageSentiment;
  language: string;
  country: string;
  favorite: boolean;
  source: PrMonitorMentionSource;
  external_id: string;
  created_at: string;
  updated_at: string;
};

/** Monitoring digest / cutover settings. */
export type PrMonitorSettings = {
  /** Comma-separated recipient emails for the daily new-mention digest. */
  digest_emails: string;
  updated_at: string;
};

export type ResourceLink = {
  id: string;
  title: string;
  description: string;
  url: string;
  category: string;
  created_at: string;
  updated_at: string;
};

/** External reporting dashboards (GA, Ads, SE Ranking, Looker Studio, etc.) */
export type ReportLink = {
  id: string;
  title: string;
  description: string;
  url: string;
  category: string;
  tool: string;
  created_at: string;
  updated_at: string;
};

export type PaidCampaignStatus = "draft" | "active" | "paused" | "complete";

/** Paid media snapshot — LinkedIn, Google Ads, etc. (manual entry v1). */
export type PaidCampaign = {
  id: string;
  name: string;
  platform: string;
  status: PaidCampaignStatus;
  external_id: string;
  external_url: string;
  starts_at: string | null;
  ends_at: string | null;
  /** Total spend in GBP. */
  spent: number | null;
  goal: string;
  key_results: string;
  cost_per_result: number | null;
  impressions: number | null;
  clicks: number | null;
  /** e.g. "0.5%" */
  ctr: string;
  landing_clicks: number | null;
  /** e.g. "1.12%" — social platforms */
  engagement_rate: string;
  notes: string;
  theme_id: string | null;
  content_id: string | null;
  event_id: string | null;
  created_at: string;
  updated_at: string;
};

export type AdvertisementStatus =
  | "planned"
  | "active"
  | "complete"
  | "cancelled";

/** Print / placement ads (artwork, agreement, run dates) — not digital paid metrics. */
export type Advertisement = {
  id: string;
  title: string;
  publication: string;
  status: AdvertisementStatus;
  starts_at: string | null;
  ends_at: string | null;
  artwork_url: string;
  agreement_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Shared marketing-platform logins — admin-only vault. */
export type PlatformCredential = {
  id: string;
  platform: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Quarterly planning spine: Theme → main content → offshoot content */
export type ThemeStatus = "previous" | "active" | "upcoming";

export type QuarterlyTheme = {
  id: string;
  title: string;
  quarter: "Q1" | "Q2" | "Q3" | "Q4";
  year: number;
  status: ThemeStatus;
  summary: string;
  created_at: string;
  updated_at: string;
};

export type ThemeMainContent = {
  id: string;
  theme_id: string;
  /** Linked row in the Content table (attachments, due date, Planable, etc.) */
  content_id: string | null;
  title: string;
  channel: string;
  owner: string;
  status: ContentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type ThemeOffshoot = {
  id: string;
  main_content_id: string;
  title: string;
  channel: string;
  owner: string;
  status: ContentStatus;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Internal branded clothing / merchandise requests */
export type MerchStatus =
  | "requested"
  | "approved"
  | "ordered"
  | "delivered"
  | "cancelled";

export type MerchOrderLineItem = {
  id: string;
  item: string;
  fit: "male" | "female" | "";
  size: string;
  quantity: number;
  colour: string;
  logo: string;
  /** Manual / non-catalogue line (e.g. jumper ordered elsewhere). */
  is_other?: boolean;
  other_description?: string;
};

export type MerchOrder = {
  id: string;
  /** Primary line summary — kept for search/filter; see items for full order. */
  item: string;
  /** Male or female cut */
  fit: "male" | "female" | "";
  size: string;
  quantity: number;
  colour: string;
  /** Embroidered / printed logo variant */
  logo: string;
  /** All clothing lines in this order (one order per person). */
  items?: MerchOrderLineItem[];
  requested_for: string;
  /** Contact this order is for (from Contacts). When that contact has user_id, ownership is allocated to them. */
  requested_for_contact_id: string | null;
  office: string;
  needed_by: string | null;
  status: MerchStatus;
  notes: string;
  created_by: string;
  /** Auth user id of the requester — members only see their own. */
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

/** One clothing line on an issued-kit / previous-orders person record. */
export type MerchIssuedLine = {
  id: string;
  item: string;
  size: string;
  quantity: number;
  colour: string;
  note: string;
};

/** Person kit history row for Previous orders (year tables). */
export type MerchIssuedPerson = {
  id: string;
  name: string;
  year: number;
  lines: MerchIssuedLine[];
  source: "original" | "delivered" | "manual";
  merch_order_id: string | null;
  created_at: string;
  updated_at: string;
};

/** On-hand corporate clothing / kit stock */
export type MerchInventoryItem = {
  id: string;
  item: string;
  brand: string;
  /** Male or female cut; empty for unisex / accessories */
  fit: "male" | "female" | "";
  size: string;
  colour: string;
  quantity: number;
  /** Optional photo of the stock item */
  image_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Colour option for shop swatches (name + hex). */
export type MerchCatalogueColour = {
  name: string;
  hex: string;
};

/** Gallery image; optional colour ties the photo to a swatch. */
export type MerchCatalogueImageAsset = {
  url: string;
  colour?: string;
  sort?: number;
};

/**
 * Catalogue product row (admin-owned).
 * Built-in North Sails products may exist as overrides; custom products have
 * `custom: true` (or a product_id not in the built-in list).
 */
export type MerchCatalogueImage = {
  product_id: string;
  /** Primary / legacy single image. Prefer `images` when present. */
  image_url: string;
  images?: MerchCatalogueImageAsset[];
  /** Display name (required for custom products). */
  label?: string;
  brand?: string;
  material?: string;
  description?: string;
  /** Legacy colour name list. Prefer `colour_swatches` when present. */
  colours?: string[];
  colour_swatches?: MerchCatalogueColour[];
  default_colour?: string;
  sizes?: string[];
  supplier_url?: string;
  /** Unit cost in GBP for Marketing cost tracking (admin-only). */
  unit_cost?: number | null;
  /** When true, the item is removed from the live order catalogue. Admins can restore it. */
  hidden?: boolean;
  /** Admin-created product (not only an override of a built-in). */
  custom?: boolean;
  updated_at: string;
};

/** Internal staff requests (assets, social forms, etc.) */
export type StaffRequestKind = "asset" | "social_form" | "other";
export type StaffRequestStatus = "open" | "in_progress" | "done";

export type StaffRequest = {
  id: string;
  kind: StaffRequestKind;
  /** Asset type for kind=asset (Presentation, Brochure, Image, …) */
  category: string;
  title: string;
  details: string;
  requested_by: string;
  needed_by: string | null;
  /** Uploaded reference file / draft asset URL */
  attachment_url: string;
  status: StaffRequestStatus;
  created_at: string;
  updated_at: string;
};

/** Industry awards — entries, shortlists, wins */
export type AwardStatus =
  | "watching"
  | "entering"
  | "submitted"
  | "shortlisted"
  | "won"
  | "not_won";

export type AwardEntry = {
  id: string;
  title: string;
  organisation: string;
  category: string;
  year: number;
  status: AwardStatus;
  /** When the entry must be submitted. */
  submission_deadline: string | null;
  ceremony_at: string | null;
  owner: string;
  event_id: string | null;
  /** False or missing means the deadline has not been checked. Do not fill a date in. */
  deadline_verified?: boolean;
  /** Set when this row is an extra submission of another award. */
  parent_id?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
};

/** Marketing to-dos — status values come from Field Manager options. */
export type TaskStatus = string;

/** Optional link from a task to another hub record. */
export type TaskRelatedType =
  | "content"
  | "theme"
  | "sponsorship"
  | "award"
  | "event"
  | "asset";

export type HubTask = {
  id: string;
  title: string;
  details: string;
  /** When work starts (optional). */
  start_date: string | null;
  /** Deadline / due date (optional). */
  due_date: string | null;
  category: string;
  status: TaskStatus;
  owner: string;
  /** Set only when the owner text matches one hub user name exactly. */
  owner_user_id?: string | null;
  /** Linked record kind — empty/null when unlinked. */
  related_type: TaskRelatedType | "";
  related_id: string | null;
  /** Set by a reminder job so the same task is not created again. */
  automation_key?: string | null;
  created_at: string;
  updated_at: string;
};

/** Public access requests (login → Request access). Managed under Admin → Users. */
export type AccessRequestStatus = "pending" | "approved" | "denied" | "failed";

export type AccessRequest = {
  id: string;
  full_name: string;
  email: string;
  /** member only on auto P&M path; public form otherwise always external */
  requested_role: "member" | "external";
  organisation: string;
  reason: string;
  status: AccessRequestStatus;
  decided_role?: "member" | "external" | null;
  decided_at?: string | null;
  decided_by?: string | null;
  error_message?: string;
  created_at: string;
  updated_at: string;
};

/** WordPress Quote Builder → hub webhook enquiries. */
export type WebEnquiryStatus = "new" | "in_progress" | "done";

export type EnquiryIntake =
  | "web"
  | "whatsapp"
  | "website_chat"
  | "part_filled";

export type WebEnquiry = {
  id: string;
  submission_id: string;
  created_at: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_country: string;
  final_service_category: string;
  user_selected_service: string;
  collection_location: string;
  delivery_location: string;
  selected_office: string;
  office_email: string;
  needs_manual_review: boolean;
  marketing_emails_consent: boolean;
  routing_reason: string;
  is_test: boolean;
  status: WebEnquiryStatus;
  make_fields: Record<string, unknown>;
  raw_payload: Record<string, unknown>;
  received_at: string;
  updated_at: string;
};

/** Website chatbot (WordPress plugin → Hub). */
export type ChatSessionStatus = "ai" | "waiting" | "human" | "closed";
export type ChatMessageRole = "visitor" | "assistant" | "staff" | "system";

export type ChatSettings = {
  id: string;
  deployed: boolean;
  greeting: string;
  guidance: string;
  office_hours_note: string;
  notify_email: string;
  updated_at: string;
};

export type ChatKbDocument = {
  id: string;
  title: string;
  source_url: string;
  body: string;
  active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type ChatSession = {
  id: string;
  status: ChatSessionStatus;
  page_url: string;
  page_title: string;
  referrer: string;
  utm: Record<string, unknown>;
  visitor_name: string;
  visitor_email: string;
  visitor_company: string;
  /** Country or city where the visitor is based (operator routing hint). */
  visitor_location: string;
  /**
   * Per-session secret for public widget calls. Never expose to Hub staff UI
   * or logs; only returned once at create as `visitor_token`.
   */
  visitor_secret?: string | null;
  enquiry_id: string | null;
  assignee_email: string;
  is_test: boolean;
  last_message_at: string;
  created_at: string;
  updated_at: string;
};

export type ChatAttachment = {
  url: string;
  name: string;
  content_type: string;
  size: number;
};

export type ChatMessage = {
  id: string;
  session_id: string;
  role: ChatMessageRole;
  body: string;
  /** Staff first name for visitor widget; empty for bot/system. */
  author_name: string;
  sources: Array<{ title: string; source_url?: string }>;
  attachments: ChatAttachment[];
  created_at: string;
};

/** WhatsApp → Hub MCP enquiries (own table; shown with web in one tab). */
export type WhatsAppEnquiry = {
  id: string;
  external_id: string;
  created_at: string | null;
  /** Spreadsheet: Date Sent to Office */
  sent_to_office_at: string | null;
  /** Spreadsheet: Follow-up / Chase Date */
  follow_up_at: string | null;
  customer_name: string;
  company: string;
  customer_email: string;
  customer_phone: string;
  customer_country: string;
  category: string;
  /** Spreadsheet: Enquiry Type */
  service: string;
  vessel_cargo: string;
  collection_location: string;
  delivery_location: string;
  dimensions: string;
  declared_value: string;
  preferred_timeframe: string;
  /** Spreadsheet: Team / Office Sent To */
  selected_office: string;
  office_email: string;
  /** Spreadsheet free-text Status (Sent to office, Quoted, …) */
  tracker_status: string;
  email_subject: string;
  source: string;
  message: string;
  notes: string;
  needs_manual_review: boolean;
  is_test: boolean;
  /** Hub workflow bucket derived from tracker_status */
  status: WebEnquiryStatus;
  raw_payload: Record<string, unknown>;
  received_at: string;
  updated_at: string;
};

/** Unified list row for the Enquiries tab (web + WhatsApp). */
export type HubEnquiry = WebEnquiry & {
  channel: EnquiryIntake;
  company?: string;
  category?: string;
  vessel_cargo?: string;
  dimensions?: string;
  declared_value?: string;
  preferred_timeframe?: string;
  tracker_status?: string;
  follow_up_at?: string | null;
  sent_to_office_at?: string | null;
  email_subject?: string;
  tracker_source?: string;
};

/** Singleton page reference notes (HTML), keyed by page id. */
export type HubPageNotes = {
  social_monthly_plan?: string;
  social_monthly_tasks?: string;
};

export type BudgetGroup = "committed" | "uncommitted";

export type BudgetLineChild = {
  name: string;
  amount: number | null;
  note?: string;
};

export type BudgetLine = {
  id: string;
  name: string;
  code: string;
  group: BudgetGroup;
  planned: number;
  marketing: number | null;
  sponsorship: number | null;
  travel: number | null;
  prior_year: number | null;
  notes: string;
  sort_order: number;
  children: BudgetLineChild[];
  created_at: string;
  updated_at: string;
};

export type BudgetPaymentStatus = "paid" | "pending" | "committed";

export type BudgetPayment = {
  id: string;
  budget_line_id: string;
  paid_at: string | null;
  supplier: string;
  description: string;
  amount: number;
  status: BudgetPaymentStatus;
  invoice_url: string;
  /** Optional show this spend belongs to. */
  event_id?: string | null;
  /** Optional theme (campaign) this spend belongs to. */
  theme_id?: string | null;
  created_by: string;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type BudgetNote = {
  title: string;
  body: string;
};

export type BudgetExtraEvent = {
  name: string;
  when: string;
  detail: string;
  people: string;
  cap: string;
};

export type BudgetQuarterLine = {
  name: string;
  code: string;
  section?: boolean;
  marketing?: number | null;
  total?: number | null;
};

export type BudgetQuarter = {
  id: "Q1" | "Q2" | "Q3" | "Q4";
  title: string;
  lines: BudgetQuarterLine[];
};

export type BudgetMeta = {
  year: number;
  title: string;
  source: string;
  currency: "GBP";
  notes: BudgetNote[];
  extra_events: BudgetExtraEvent[];
  quarters: BudgetQuarter[];
};

/** Field Manager overrides (labels, types, select/tags option order). */
export type HubStoredFieldDef = {
  key: string;
  label: string;
  type: string;
  options?: { value: string; label: string }[];
  custom?: boolean;
};

export type HubFieldExtras = Partial<Record<string, HubStoredFieldDef[]>>;

/** Marketing send, or a press pitch edited in the same designer. */
export type EmailCampaignCategory = "marketing" | "pitch";

/** Email marketing campaign lifecycle (Resend send). */
export type EmailCampaignStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "sent"
  | "failed"
  | "cancelled";

export type EmailCampaignStats = {
  recipients: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
};

export type EmailTemplate = {
  id: string;
  name: string;
  subject_default: string;
  preview_text_default: string;
  html_body: string;
  /** Visual builder document. Null for hand-written HTML. */
  design: EmailDesign | null;
  /** Unlisted staff approval token for a draft outside the Hub. */
  share_token?: string;
  /** When true, anyone with the staff share link can review the saved draft. */
  share_enabled?: boolean;
  client_share_token?: string;
  client_share_enabled?: boolean;
  share_latest_decision?: ShareReviewDecision | "";
  share_latest_approved_by?: string;
  share_latest_responded_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailAudienceFilter = {
  tags: string[];
  country: string;
};

export type EmailAudience = {
  id: string;
  name: string;
  description: string;
  /** Media list ids (`list_kind` marketing preferred). */
  list_ids: string[];
  /** Extra contact ids beyond lists. */
  contact_ids: string[];
  filter: EmailAudienceFilter;
  exclude_unsubscribed: boolean;
  /** Portal contact_lists id when this audience is synced from the Portal. */
  portal_list_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type EmailCampaign = {
  id: string;
  title: string;
  status: EmailCampaignStatus;
  subject: string;
  preview_text: string;
  from_name: string;
  from_email: string;
  html_body: string;
  /** Visual builder document. Null for hand-written HTML. */
  design: EmailDesign | null;
  template_id: string | null;
  audience_id: string | null;
  /** Audience whose recipients are removed from the send list. */
  exclude_audience_id: string | null;
  list_ids: string[];
  recipient_ids: string[];
  /** Planning notes / brief. */
  brief: string;
  /** Optional HubSpot CRM deep link. */
  hubspot_url: string;
  theme_id: string | null;
  /** Linked newsletter / content item. */
  content_id: string | null;
  /** Linked event, when the send is for a show. */
  event_id?: string | null;
  /** Folder such as Commercial or Forwarding. */
  folder: string;
  /** Marketing emails stay in Email. Pitches are listed under PR. */
  category: EmailCampaignCategory;
  /** Parent campaign when this draft is a follow-up. */
  follow_up_of: string | null;
  /**
   * Adjusted open rate 0–100 from an imported send.
   * Null means derive a rate from delivery stats.
   */
  adj_open_rate: number | null;
  /** Adjusted click rate 0–100. Null derives from delivery stats. */
  adj_click_rate: number | null;
  scheduled_at: string | null;
  sent_at: string | null;
  /** Id of the runner that owns an in-progress send. */
  send_claim?: string;
  /** Refreshed by the runner while it sends. Drives the stale-send lock. */
  send_heartbeat_at?: string | null;
  /** Unlisted staff approval token for a draft outside the Hub. */
  share_token?: string;
  /** When true, anyone with the staff share link can review the saved draft. */
  share_enabled?: boolean;
  client_share_token?: string;
  client_share_enabled?: boolean;
  share_latest_decision?: ShareReviewDecision | "";
  share_latest_approved_by?: string;
  share_latest_responded_at?: string | null;
  stats: EmailCampaignStats;
  last_error: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export type EmailSuppressionReason =
  | "unsubscribe"
  | "bounce"
  | "complaint";

export type EmailSuppression = {
  id: string;
  email: string;
  reason: EmailSuppressionReason;
  /** Why the recipient left, or whether a bounce was permanent. Empty when unknown. */
  detail?: string;
  contact_id: string | null;
  campaign_id: string | null;
  created_at: string;
};

export type EmailEventKind =
  | "sent"
  | "delivered"
  | "opened"
  | "clicked"
  | "bounced"
  | "complained"
  | "unsubscribed";

export type EmailEvent = {
  id: string;
  campaign_id: string;
  contact_id: string | null;
  email: string;
  kind: EmailEventKind;
  resend_message_id: string;
  meta: string;
  /** Clicked URL. Empty for opens and for events stored before link tracking. */
  link?: string;
  /** Mail-client user agent. Empty when Resend did not send one. */
  user_agent?: string;
  created_at: string;
};

/** Image uploaded for marketing emails. Reused from the email gallery. */
export type EmailGalleryImage = {
  id: string;
  name: string;
  url: string;
  created_at: string;
};

/** OpenAI project key stored for the hub assistant. The secret is encrypted. */
export type AiKeyNotice = "14" | "7" | "1" | "0";

export type AiKeySettings = {
  /** Encrypted API key. Empty when the key has not been saved in Admin. */
  api_key: string;
  /** Last four characters, safe to show in Admin. */
  key_hint: string;
  /** Calendar date (YYYY-MM-DD) the key expires. Empty when unknown. */
  expires_on: string;
  /** Reminder thresholds already emailed. */
  notices_sent: AiKeyNotice[];
  updated_at: string;
  updated_by: string;
};

/** Outcome of a hub-command proposal from the assistant. */
export type AssistantReviewOutcome =
  | "none"
  | "previewed"
  | "confirmed"
  | "failed"
  | "dismissed";

/** Logged assistant ask for admin review / prompt improvement. */
export type AssistantReview = {
  id: string;
  created_at: string;
  updated_at: string;
  user_id: string;
  user_name: string;
  mode: string;
  user_prompt: string;
  assistant_reply: string;
  command_text: string;
  outcome: AssistantReviewOutcome;
  error_message: string;
  rating: "up" | "down" | null;
  note: string;
  /** Client message id so thumbs can update the matching log row. */
  message_id: string;
};

/** Global email marketing defaults (footer links, preference centre). */
export type EmailSettings = {
  show_unsubscribe_link: boolean;
  show_preferences_link: boolean;
  unsubscribe_label: string;
  preferences_label: string;
  updated_at: string;
};

/** Public newsroom content / SEO / branding settings (admin-managed). */
export type NewsroomSettings = {
  /** Display title — e.g. "Peters & May News" (max 150). */
  title: string;
  /** Interface language for the newsroom. */
  language: "en" | "pl";
  /** Homepage welcome / greetings blurb. */
  homepage_greetings: string;
  /** Longer about / description (optional). */
  description: string;
  /** SEO title for search engines. */
  seo_title: string;
  /** Comma-separated SEO keywords. */
  seo_keywords: string;
  /** Meta description (aim ≤150 chars). */
  seo_description: string;
  /** Theme accent hex (defaults to brand P&M Blue). */
  theme_color: string;
  /** Logo URL for public newsroom header. */
  logo_url: string;
  /** Browser icon for the public newsroom. */
  favicon_url: string;
  /** Hero / background image URL. */
  background_url: string;
  /**
   * Imported Mailchimp / newsroom release library.
   * Once set, deleted library rows stay deleted.
   */
  release_library_version: number;
  updated_at: string;
};

/** Content pieces linked to an event. Tasks keep using related_type/related_id. */
export type EventContentLink = {
  id: string;
  event_id: string;
  content_id: string;
  created_at: string;
};

export type HubStore = {
  events: EventItem[];
  /** Per-user RSVP rows for Events. */
  event_attendance: EventAttendance[];
  /** Event ↔ content joins. Not a second content table. */
  event_content: EventContentLink[];
  event_offices: EventOffice[];
  event_bookings: EventBooking[];
  event_cost_lines: EventCostLine[];
  event_cost_requests: EventCostRequest[];
  event_attendance_requests: EventAttendanceRequest[];
  event_attendance_request_lines: EventAttendanceRequestLine[];
  profile_offices: ProfileOffice[];
  notifications: HubNotification[];
  notification_rules: NotificationRule[];
  automation_runs: AutomationRun[];
  content: ContentItem[];
  sponsorships: Sponsorship[];
  contacts: Contact[];
  resources: ResourceLink[];
  reports: ReportLink[];
  paid_campaigns: PaidCampaign[];
  advertisements: Advertisement[];
  platform_credentials: PlatformCredential[];
  themes: QuarterlyTheme[];
  theme_mains: ThemeMainContent[];
  theme_offshoots: ThemeOffshoot[];
  merch_orders: MerchOrder[];
  merch_inventory: MerchInventoryItem[];
  /** Issued kit archive for Previous orders (by year). */
  merch_issued_kit: MerchIssuedPerson[];
  /** Preview images for fixed clothing catalogue products. */
  merch_catalogue: MerchCatalogueImage[];
  staff_requests: StaffRequest[];
  awards: AwardEntry[];
  tasks: HubTask[];
  /** Access directory — managed under Admin → Users, not data tables. */
  hub_users: HubUser[];
  /** Login access requests — managed under Admin → Users. */
  access_requests: AccessRequest[];
  /** Shared page reference notes (not a spreadsheet collection). */
  page_notes: HubPageNotes;
  /**
   * Field Manager schema extras — durable with the rest of hub_store so
   * option order / custom fields reach page views across deploys.
   */
  field_extras: HubFieldExtras;
  /** Restricted 2026 marketing budget lines. */
  budget_lines: BudgetLine[];
  /** Spend records against budget lines. */
  budget_payments: BudgetPayment[];
  /** Notes, quarters, and source metadata for the budget page. */
  budget_meta: BudgetMeta;
  /** PR media lists (journalist targeting). */
  media_lists: MediaList[];
  /** PR pitch drafts (Outlook export). */
  pr_pitches: PrPitch[];
  /** Coverage / clippings. */
  pr_coverage: PrCoverage[];
  /** Shareable coverage books built from clips. */
  pr_coverage_reports: PrCoverageReport[];
  /** Media monitoring queries. */
  pr_monitor_queries: PrMonitorQuery[];
  /** Monitoring inbox mentions. */
  pr_monitor_mentions: PrMonitorMention[];
  /** Monitoring digest recipients and related settings. */
  pr_monitor_settings: PrMonitorSettings;
  /** Email marketing templates. */
  email_templates: EmailTemplate[];
  /** Email marketing audiences. */
  email_audiences: EmailAudience[];
  /** Email marketing campaigns (Hub-native send). */
  email_campaigns: EmailCampaign[];
  /** Marketing email suppressions (unsub / bounce / complaint). */
  email_suppressions: EmailSuppression[];
  /** Delivery / engagement events from Resend webhooks. */
  email_events: EmailEvent[];
  /** Images uploaded for marketing emails. */
  email_gallery: EmailGalleryImage[];
  /** Global email marketing settings (unsubscribe / preferences). */
  email_settings: EmailSettings;
  /** OpenAI key and expiry, managed under Admin → AI key. */
  ai_settings: AiKeySettings;
  /** Logged assistant asks for admin review (capped). */
  assistant_reviews: AssistantReview[];
  /** Public share-for-approval responses (content + email). */
  share_reviews: ShareReviewResponse[];
  /** Text-selection comments on strategy plan drafts (e.g. 2027). */
  plan_annotations: PlanAnnotation[];
  /** Public newsroom configuration. */
  newsroom_settings: NewsroomSettings;
};
