export function isAuthBypass() {
  return process.env.AUTH_BYPASS === "true";
}

export function hasSupabaseConfig() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/** True on Vercel production deploys (not preview/local). */
export function isProductionRuntime() {
  return process.env.VERCEL_ENV === "production";
}

/** Production and preview are shared, reachable deployments. */
export function isSharedRuntime() {
  const env = process.env.VERCEL_ENV;
  return env === "production" || env === "preview";
}

export function missingDedicatedSecrets() {
  return (
    !process.env.AUTH_GATE_SECRET?.trim() ||
    !process.env.MEDIA_ACCESS_SECRET?.trim() ||
    !process.env.CREDENTIALS_ENCRYPTION_KEY?.trim()
  );
}

/**
 * Demo staff is only allowed on a private machine.
 * Production and preview never fail open, even when AUTH_BYPASS is set.
 */
export function allowDemoAuth() {
  if (isSharedRuntime()) return false;
  return isAuthBypass() || !hasSupabaseConfig();
}

export function productionAuthMisconfigured() {
  return (
    isProductionRuntime() &&
    (isAuthBypass() || !hasSupabaseConfig() || missingDedicatedSecrets())
  );
}

export const DEMO_STAFF: {
  id: string;
  email: string;
  full_name: string;
  role: "admin";
  websiteChat: boolean;
} = {
  id: "demo-staff",
  email: "marketing@petersandmay.com",
  full_name: "Marketing Team",
  role: "admin",
  websiteChat: true,
};
