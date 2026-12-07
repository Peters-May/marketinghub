import { createHash, timingSafeEqual } from "crypto";

/** Compare bearer tokens without leaking the secret through a short-circuit. */
export function bearerMatches(authorization: string | null, secret: string | null | undefined): boolean {
  const expected = secret?.trim() ?? "";
  const header = authorization?.trim() ?? "";
  if (!expected || !header.toLowerCase().startsWith("bearer ")) return false;
  const provided = header.slice(7).trim();
  if (!provided) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
