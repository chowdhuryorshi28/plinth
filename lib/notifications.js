/**
 * Notification helper for creating user notifications in Supabase.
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
