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

    // 1. Check verified admin emails
    const email = user.email ? user.email.toLowerCase() : "";
    if (ADMIN_EMAILS.includes(email)) {
      return true;
    }

    // 2. Check profile agent_code, display_name, role, or account_type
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

    // 3. Try Supabase RPC if configured
    const { data: ok } = await supabase.rpc("is_admin");
    if (ok === true) return true;

    return false;
  } catch (err) {
    console.warn("[AdminCheck] Fallback check error:", err);
    return false;
  }
}

