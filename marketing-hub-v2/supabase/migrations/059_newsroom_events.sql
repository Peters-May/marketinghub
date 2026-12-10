-- Newsroom public page & press release analytics events
create table if not exists public.newsroom_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (
    event_type in (
      'page_view',
      'release_view',
      'topic_filter',
      'press_office_click',
      'asset_download'
    )
  ),
  path text not null,
  release_id text,
  release_title text,
  label text,
  target_url text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  visitor_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_newsroom_events_created_at
  on public.newsroom_events (created_at desc);

create index if not exists idx_newsroom_events_type_created
  on public.newsroom_events (event_type, created_at desc);

create index if not exists idx_newsroom_events_release_id
  on public.newsroom_events (release_id)
  where release_id is not null;

alter table public.newsroom_events enable row level security;

comment on table public.newsroom_events is
  'Privacy-friendly public newsroom analytics events (views, topic filters, press office clicks, asset downloads). Written and read via service role API routes.';
