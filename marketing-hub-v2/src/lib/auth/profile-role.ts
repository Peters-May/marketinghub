import { createServiceClient, hasServiceRoleKey } from "@/lib/supabase/admin";

const PROFILE_ROLES = new Set(["admin", "member", "seo", "external"]);

/** Role from profiles. Never from user_metadata, which the user can edit. */
export async function profileRoleForUser(userId: string): Promise<string> {
  if (!hasServiceRoleKey()) return "external";
  try {
    const { data, error } = await createServiceClient()
      .from("profiles")
      .select("role")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || data?.role == null) return "external";
    const role = String(data.role).toLowerCase();
    return PROFILE_ROLES.has(role) ? role : "external";
  } catch {
    return "external";
  }
}
