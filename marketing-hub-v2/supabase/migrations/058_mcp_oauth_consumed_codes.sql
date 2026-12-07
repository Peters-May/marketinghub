-- One-time MCP authorization codes. The token endpoint inserts the code id here.
create table if not exists public.mcp_oauth_consumed_codes (
  jti text primary key,
  expires_at timestamptz not null,
  consumed_at timestamptz not null default now()
);

alter table public.mcp_oauth_consumed_codes enable row level security;

revoke all on table public.mcp_oauth_consumed_codes from public, anon, authenticated;
grant all on table public.mcp_oauth_consumed_codes to service_role;
