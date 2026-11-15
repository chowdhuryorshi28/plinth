export const ADMIN_EMAILS = [
  "2109026.doa.ruet@gmail.com",
  "screwedone7@gmail.com",
];

/**
 * Universal admin authorization check.
 * Checks email list, profile agent_code / display_name, and fallback RPC.
 */
export async function checkIsAdmin(supabase) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return false;

    // 1. Check verified admin emails (case-insensitive, trimmed)
    const email = (user.email || "").toLowerCase().trim();
    if (ADMIN_EMAILS.map(e => e.toLowerCase().trim()).includes(email)) {
      return true;
    }

    // 2. Check user_metadata for admin flag (set via Supabase dashboard)
    if (user.user_metadata?.is_admin === true || user.app_metadata?.role === "admin") {
      return true;
    }

    // 3. Check profile for admin flags
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("display_name, agent_code, role, is_admin, account_type")
        .eq("id", user.id)
        .maybeSingle();

      if (
        profile?.role === "admin" ||
        profile?.is_admin === true ||
        profile?.account_type === "admin" ||
        profile?.agent_code?.toUpperCase().startsWith("AG-ADMIN") ||
        profile?.display_name?.toLowerCase().includes("admin")
      ) {
        return true;
      }
    } catch (_) { /* RLS may block this — that's fine */ }

    // 4. Try Supabase RPC if configured
    try {
      const { data: ok } = await supabase.rpc("is_admin");
      if (ok === true) return true;
    } catch (_) { /* RPC may not exist — that's fine */ }

    return false;
  } catch (err) {
    console.warn("[AdminCheck] Fallback check error:", err);
    return false;
  }
}

