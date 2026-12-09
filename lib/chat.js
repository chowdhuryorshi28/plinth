// Shared logic for starting or reopening a conversation between two people.
// Used everywhere a "Chat" / "Offer to Help" / "Message" button exists,
// so there's only ever ONE thread per pair of people — never duplicates.
import { trackLead } from "./analytics";

export async function startOrOpenThread(supabase, { currentUserId, otherUserId, project }) {
  // 1. Look for ANY existing thread between these two people, regardless of
  //    which one is stored as owner_id vs helper_id.
  const { data: existing } = await supabase
    .from("threads")
    .select("id")
    .or(
      `and(owner_id.eq.${currentUserId},helper_id.eq.${otherUserId}),and(owner_id.eq.${otherUserId},helper_id.eq.${currentUserId})`
    )
    .maybeSingle();

  let threadId = existing?.id;

  // 2. No existing conversation at all — create one.
  if (!threadId) {
    const { data: created, error } = await supabase
      .from("threads")
      .insert({
        owner_id: currentUserId,
        helper_id: otherUserId,
        project_id: project ? project.id : null,
      })
      .select("id")
      .single();
    if (error) throw error;
    threadId = created.id;
    trackLead("architect_inquiry", {
      thread_id: threadId,
      ...(project?.id ? { project_id: project.id } : {}),
    });
  }

  // 3. If this message is about a specific project, drop a project-card
  //    message into the conversation (but only once per project, even if
  //    the person clicks the button again later).
  if (project) {
    const { data: existingCard } = await supabase
      .from("messages")
      .select("id")
      .eq("thread_id", threadId)
      .eq("project_id", project.id)
      .maybeSingle();

    if (!existingCard) {
      await supabase.from("messages").insert({
        thread_id: threadId,
        sender_id: currentUserId,
        project_id: project.id,
        content: null,
      });
    }

    // keep a "most recently discussed project" pointer on the thread,
    // used for the chat page's project-info sidebar
    await supabase.from("threads").update({ project_id: project.id }).eq("id", threadId);
  }

  return threadId;
}

/**
 * Create a direct in-chat project card from a Gig and open the thread in inbox.
 */
export async function startGigProjectChat(supabase, { currentUserId, gig }) {
  const threadId = await startOrOpenThread(supabase, {
    currentUserId,
    otherUserId: gig.owner_id,
    project: null,
  });

  if (!threadId) return null;

  // If an active deal is already running in this conversation, open the thread directly
  const { data: activeDeal } = await supabase
    .from("deals")
    .select("id, status")
    .eq("thread_id", threadId)
    .not("status", "in", "(completed,cancelled)")
    .limit(1)
    .maybeSingle();

  if (activeDeal) {
    return threadId;
  }

  const days = Number(gig.delivery_days) || 7;
  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + days);
  const dd = String(targetDate.getDate()).padStart(2, "0");
  const mm = String(targetDate.getMonth() + 1).padStart(2, "0");
  const yyyy = targetDate.getFullYear();
  const deadlineStr = `${dd}/${mm}/${yyyy}`;
  const price = Number(gig.starting_price) || 0;

  const { data: newProj, error: projErr } = await supabase
    .from("projects")
    .insert({
      owner_id: currentUserId,
      title: gig.title,
      category: gig.category || "3D Rendering",
      description: gig.description || `Project inquiry from gig: "${gig.title}".`,
      deadline: deadlineStr,
      budget: price,
      budget_min: price,
      budget_max: price,
      budget_negotiable: true,
      status: "direct",
      is_direct: true,
    })
    .select()
    .single();

  if (projErr || !newProj) {
    // Fallback: open thread if project creation fails
    return threadId;
  }

  // Create initial pending offer for the gig owner so Accept/Modify works in chat
  await supabase.from("offers").insert({
    project_id: newProj.id,
    agent_id: gig.owner_id,
    amount: price,
    delivery_days: days,
    message: `Gig starting package (${price ? `৳${price}` : "custom"})`,
    status: "pending",
  });

  // Drop the pinned project card into the chat thread
  await startOrOpenThread(supabase, {
    currentUserId,
    otherUserId: gig.owner_id,
    project: newProj,
  });

  return threadId;
}