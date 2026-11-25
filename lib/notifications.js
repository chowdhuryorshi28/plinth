/**
 * Notification helper for creating user and admin notifications in Supabase.
 */

export async function createNotification(supabase, { userId, message, link }) {
  if (!supabase || !userId || !message) return null;
  try {
    const { data, error } = await supabase.from("notifications").insert({
      user_id: userId,
      message,
      link: link || "/",
      created_at: new Date().toISOString(),
    }).select().single();

    if (error) {
      console.warn("[createNotification] error:", error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.warn("[createNotification] exception:", err);
    return null;
  }
}

/**
 * Send an in-app notification to all platform administrators.
 */
export async function notifyAdmins(supabase, { message, link }) {
  if (!supabase || !message) return;
  try {
    const adminLink = link || "/admin/overview";

    // 1. Try PostgreSQL SECURITY DEFINER RPC first (guaranteed admin lookup via auth.users)
    try {
      const { error: rpcError } = await supabase.rpc("notify_platform_admins", {
        p_message: message,
        p_link: adminLink,
      });
      if (!rpcError) {
        return;
      }
      console.warn("[notifyAdmins] RPC notify_platform_admins returned error, attempting fallback:", rpcError.message);
    } catch (rpcErr) {
      console.warn("[notifyAdmins] RPC exception:", rpcErr);
    }

    // 2. Safe client-side fallback (queries only standard columns to avoid schema mismatch)
    const adminEmails = ["2109026.doa.ruet@gmail.com", "screwedone7@gmail.com"];
    const targetAdminIds = new Set();

    // Check profiles with admin agent_code or display_name
    try {
      const { data: adminProfiles } = await supabase
        .from("profiles")
        .select("id, display_name, agent_code")
        .or("agent_code.ilike.AG-ADMIN%,display_name.ilike.%admin%");

      (adminProfiles || []).forEach((p) => targetAdminIds.add(p.id));
    } catch (pErr) {
      console.warn("[notifyAdmins] profile lookup error:", pErr);
    }

    // Check current logged in user if they are an admin
    try {
      const { data: authData } = await supabase.auth.getUser();
      const currentUser = authData?.user;
      if (currentUser?.email && adminEmails.includes(currentUser.email.toLowerCase())) {
        targetAdminIds.add(currentUser.id);
      }
    } catch (_) {}

    // Fallback: search initial profiles for matches
    if (targetAdminIds.size === 0) {
      try {
        const { data: fallbackUsers } = await supabase
          .from("profiles")
          .select("id, display_name")
          .limit(20);
        (fallbackUsers || []).forEach((u) => {
          const name = (u.display_name || "").toLowerCase();
          if (name.includes("admin") || name.includes("asif") || name.includes("plinth")) {
            targetAdminIds.add(u.id);
          }
        });
      } catch (_) {}
    }

    if (targetAdminIds.size === 0) {
      console.warn("[notifyAdmins] No admin users found to receive notification.");
      return;
    }

    const notifRows = Array.from(targetAdminIds).map((adminId) => ({
      user_id: adminId,
      message,
      link: adminLink,
      created_at: new Date().toISOString(),
    }));

    await supabase.from("notifications").insert(notifRows);
  } catch (err) {
    console.warn("[notifyAdmins] exception:", err);
  }
}
