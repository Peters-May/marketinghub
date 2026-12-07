/** Next.js 14 caches fetch, including Supabase POST RPCs, unless this is set. */
export function noStoreFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return fetch(input, { ...init, cache: "no-store" });
}
