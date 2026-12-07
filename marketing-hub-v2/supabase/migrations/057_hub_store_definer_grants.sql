-- Live check on 2026-12-04: anon and authenticated could still execute
-- hub_store_read and hub_store_cas_update. REVOKE FROM public does not
-- remove those grants. These helpers read or replace the whole hub document,
-- or one shared content record, and must be service_role only.
-- is_hub_staff() stays executable by authenticated because row level security calls it.

revoke all on function public.hub_store_read(text) from public, anon, authenticated;
grant execute on function public.hub_store_read(text) to service_role;

revoke all on function public.hub_store_cas_update(text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.hub_store_cas_update(text, jsonb, timestamptz) to service_role;

revoke all on function public.hub_store_read_core(text) from public, anon, authenticated;
grant execute on function public.hub_store_read_core(text) to service_role;

revoke all on function public.hub_content_by_share_token(text) from public, anon, authenticated;
grant execute on function public.hub_content_by_share_token(text) to service_role;

revoke all on function public.hub_set_content_share(text, boolean, text) from public, anon, authenticated;
grant execute on function public.hub_set_content_share(text, boolean, text) to service_role;

revoke all on function public.hub_set_content_share(text, boolean, text, text) from public, anon, authenticated;
grant execute on function public.hub_set_content_share(text, boolean, text, text) to service_role;

-- Staff policies call this as the signed-in user. The public anon key does not need it.
revoke all on function public.is_hub_staff() from anon;
grant execute on function public.is_hub_staff() to authenticated;
