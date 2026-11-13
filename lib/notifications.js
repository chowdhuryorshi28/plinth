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
    const adminEmails = ["2109026.doa.ruet@gmail.com", "screwedone7@gmail.com"];
    const targetAdminIds = new Set();

    // 1. Check known admin profiles
    const { data: adminProfiles } = await supabase
      .from("profiles")
      .select("id, display_name, agent_code, role, is_admin, account_type")
      .or("role.eq.admin,is_admin.eq.true,account_type.eq.admin,display_name.ilike.%admin%,agent_code.ilike.AG-ADMIN%");

    (adminProfiles || []).forEach((p) => targetAdminIds.add(p.id));

    // 2. Query profile_verifications to map admin emails to user_ids
    const { data: verifs } = await supabase
      .from("profile_verifications")
      .select("user_id, user_email")
      .in("user_email", adminEmails);

    (verifs || []).forEach((v) => {
      if (v.user_id) targetAdminIds.add(v.user_id);
    });

    // 3. Check current logged in user if they are an admin
    const { data: authData } = await supabase.auth.getUser();
    const currentUser = authData?.user;
    if (currentUser?.email && adminEmails.includes(currentUser.email.toLowerCase())) {
      targetAdminIds.add(currentUser.id);
    }

    // 4. If still no admin IDs found, notify any user with admin or asif or don in their display name
    if (targetAdminIds.size === 0) {
      const { data: fallbackUsers } = await supabase
        .from("profiles")
        .select("id, display_name")
        .limit(10);
      (fallbackUsers || []).forEach((u) => {
        const name = (u.display_name || "").toLowerCase();
        if (name.includes("admin") || name.includes("asif") || name.includes("don")) {
          targetAdminIds.add(u.id);
        }
      });
    }

    if (targetAdminIds.size === 0) {
      console.warn("[notifyAdmins] No admin users found to receive notification.");
      return;
    }

    const notifRows = Array.from(targetAdminIds).map((adminId) => ({
      user_id: adminId,
      message,
      link: link || "/admin/overview",
      created_at: new Date().toISOString(),
    }));

    await supabase.from("notifications").insert(notifRows);
  } catch (err) {
    console.warn("[notifyAdmins] exception:", err);
  }
}
