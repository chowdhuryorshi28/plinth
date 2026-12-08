"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { money } from "./ui";
import DealPayment from "./DealPayment";
import { notifyAdmins } from "../lib/notifications";

const TICK = "\u2713";

const STATUS_CHIP = {
  accepted: { label: "In progress", cls: "border-accent text-accent" },
  completed: { label: "Completed", cls: "border-accent text-accent" },
  cancelled: { label: "Cancelled", cls: "border-red-500 text-red-500" },
  disputed: { label: "Under review", cls: "border-[var(--amber)] text-[var(--amber)]" },
  awaiting_payment: { label: "Awaiting payment", cls: "border-[var(--amber)] text-[var(--amber)]" },

};

function fmtDate(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
}

// Deadline is DD/MM/YYYY and counts until the end of that day in Bangladesh time (UTC+6).
function deadlineEnd(text) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text || "");
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Date.UTC(year, month - 1, day + 1) - 6 * 60 * 60 * 1000;
}

function fmtDateTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function StepDot({ state }) {
  if (state === "done") return <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0"></span>;
  if (state === "current") return <span className="w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-accent/40 shrink-0"></span>;
  if (state === "cancelled") return <span className="w-2.5 h-2.5 rounded-full bg-red-500 shrink-0"></span>;
  return <span className="w-2.5 h-2.5 rounded-full border border-line shrink-0"></span>;
}

export default function DealPanel({ deal, user, supabase, otherName, onMarkComplete, onDealChange }) {
  const [project, setProject] = useState(null);
  const [offer, setOffer] = useState(null);
  const [requests, setRequests] = useState([]);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [mode, setMode] = useState(null); // null | "cancel" | "dispute"
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [ratingStars, setRatingStars] = useState(0);
  const [hoverStars, setHoverStars] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratingChecked, setRatingChecked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [dealSkills, setDealSkills] = useState([]); // Pre-listed skills tied to project & expert
  const [ratedSkills, setRatedSkills] = useState({}); // { [skill]: score }
  const [selectedAddSkill, setSelectedAddSkill] = useState("");
  const [catalogOptions, setCatalogOptions] = useState([]);

  async function loadRequests() {
    let list = [];
    let isCancelled = false;
    try {
      const { data, error: reqErr } = await supabase
        .from("deal_requests")
        .select("*")
        .eq("deal_id", deal.id)
        .order("created_at", { ascending: false });
      if (!reqErr && data) {
        list = data;
        if (data.some((r) => r.kind === "cancel" && r.status === "accepted")) {
          isCancelled = true;
        }
      }
    } catch (_) {}

    if (deal.thread_id && (!list.length || !list.some((r) => r.status === "pending"))) {
      try {
        const dealCreatedMs = deal.created_at ? new Date(deal.created_at).getTime() : 0;
        let query = supabase
          .from("messages")
          .select("id, sender_id, project_id, content, created_at")
          .eq("thread_id", deal.thread_id)
          .order("created_at", { ascending: false })
          .limit(25);
        if (deal.created_at) {
          query = query.gte("created_at", deal.created_at);
        }
        const { data: msgs } = await query;

        const scopedMsgs = (msgs || []).filter((m) => {
          const msgMs = new Date(m.created_at).getTime();
          if (dealCreatedMs && msgMs < dealCreatedMs) return false;
          if (deal.project_id && m.project_id && m.project_id !== deal.project_id) return false;
          return true;
        });

        if (scopedMsgs.length > 0) {
          const cancelMsg = scopedMsgs.find((m) => m.content?.includes("[CANCEL_REQUEST]"));
          if (cancelMsg) {
            const cancelDate = new Date(cancelMsg.created_at).getTime();
            const acceptedAfter = scopedMsgs.some((m) => {
              const msgDate = new Date(m.created_at).getTime();
              return msgDate >= cancelDate && m.content?.includes("[CANCEL_ACCEPTED]");
            });
            const declinedAfter = scopedMsgs.some((m) => {
              const msgDate = new Date(m.created_at).getTime();
              return msgDate >= cancelDate && m.content?.includes("[CANCEL_DECLINED]");
            });

            if (acceptedAfter) {
              isCancelled = true;
            } else if (!declinedAfter) {
              list = [{
                id: cancelMsg.id,
                deal_id: deal.id,
                requested_by: cancelMsg.sender_id,
                kind: "cancel",
                status: "pending",
                reason: "Cancellation requested",
                created_at: cancelMsg.created_at,
              }];
            }
          }
        }
      } catch (_) {}
    }

    setRequests(list);
    if (isCancelled && deal.status !== "cancelled") {
      onDealChange({
        ...deal,
        status: "cancelled",
        payment_status: deal.payment_status === "paid" ? "refunded" : "cancelled",
      });
    }
  }

  async function refreshDeal() {
    const { data } = await supabase.from("deals").select("*").eq("id", deal.id).single();
    if (data) onDealChange(data);
  }

  useEffect(() => {
    let stale = false;
    supabase.from("projects").select("title, deadline").eq("id", deal.project_id).single()
      .then(({ data }) => { if (!stale) setProject(data || null); });
    supabase.from("offers").select("created_at, shortlisted_at, status")
      .eq("project_id", deal.project_id).eq("agent_id", deal.helper_id).maybeSingle()
      .then(({ data }) => { if (!stale) setOffer(data || null); });
    supabase.from("ratings").select("id").eq("deal_id", deal.id).maybeSingle()
        .then(({ data }) => { if (!stale) { setRatingSubmitted(!!data); setRatingChecked(true); } });

    // Load project category, required software, and expert's listed skills to seed rating skills
    Promise.all([
      supabase.from("projects").select("category, software").eq("id", deal.project_id).maybeSingle(),
      supabase.from("profiles").select("skills").eq("id", deal.helper_id).maybeSingle(),
      supabase.from("skill_catalog").select("name, kind"),
    ]).then(([projRes, profileRes, catRes]) => {
      if (stale) return;
      const validCatalog = (catRes?.data || []).map((c) => c.name);
      setCatalogOptions(validCatalog);

      const candidates = new Set();
      const proj = projRes?.data;
      if (proj?.category && (validCatalog.length === 0 || validCatalog.includes(proj.category))) {
        candidates.add(proj.category);
      }
      (proj?.software || []).forEach((s) => {
        if (validCatalog.length === 0 || validCatalog.includes(s)) candidates.add(s);
      });
      const expertSkills = profileRes?.data?.skills || [];
      expertSkills.forEach((s) => {
        if (validCatalog.length === 0 || validCatalog.includes(s)) candidates.add(s);
      });

      setDealSkills(Array.from(candidates).slice(0, 5));
    });
    return () => { stale = true; };
  }, [deal.id]);

  useEffect(() => {
    loadRequests();
    const t = setInterval(loadRequests, 6000);
    const channel = supabase
      .channel(`deal-panel-${deal.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deal_requests", filter: `deal_id=eq.${deal.id}` },
        () => {
          loadRequests();
          refreshDeal();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deals", filter: `id=eq.${deal.id}` },
        (payload) => {
          if (payload.new) onDealChange(payload.new);
        }
      );

    if (deal.thread_id) {
      channel.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `thread_id=eq.${deal.thread_id}` },
        (payload) => {
          const content = payload.new?.content || "";
          if (content.includes("[CANCEL_ACCEPTED]")) {
            onDealChange({
              ...deal,
              status: "cancelled",
              payment_status: deal.payment_status === "paid" ? "refunded" : "cancelled",
            });
            loadRequests();
          } else if (content.includes("[CANCEL_")) {
            loadRequests();
          }
        }
      );
    }

    channel.subscribe();

    return () => {
      clearInterval(t);
      supabase.removeChannel(channel);
    };
  }, [deal.id, deal.status]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const status = deal.status;
  const isOwner = user.id === deal.owner_id;
  const chip = STATUS_CHIP[status] || STATUS_CHIP.accepted;
  const end = deadlineEnd(project?.deadline);
  const overdue = status === "accepted" && end !== null && now >= end;
  const pendingCancel = requests.find((r) => r.kind === "cancel" && r.status === "pending");
 const dispute = requests.find((r) => r.kind === "dispute");
    const myDispute = requests.find((r) => r.kind === "dispute" && r.requested_by === user.id);
  const canDispute = isOwner || !!deal.delivered_at || (end !== null && now >= end);
  const finished = status === "completed";
  const cancelled = status === "cancelled";

  const paidFlow = deal.payment_status !== "legacy";
  const waitingPay = status === "awaiting_payment";
  const paymentDone = !paidFlow || ["paid", "refunded"].includes(deal.payment_status);
  const steps = [
    { key: "offer", label: "Offer sent", date: offer?.created_at, state: "done" },
    { key: "shortlisted", label: "Shortlisted", date: offer?.shortlisted_at, state: "done" },
    { key: "accepted", label: "Accepted", date: deal.created_at, state: "done" },
    ...(paidFlow
      ? [{ key: "payment", label: "Payment confirmed", date: deal.paid_at, state: paymentDone ? "done" : waitingPay ? "current" : "todo" }]
      : []),
    { key: "progress", label: "In progress", date: null, state: waitingPay ? "todo" : finished || cancelled ? (paymentDone ? "done" : "todo") : deal.delivered_at ? "done" : "current" },
    ...(deal.delivered_at || status === "accepted" || status === "disputed"
      ? [{ key: "delivered", label: "Delivered", date: deal.delivered_at, state: deal.delivered_at ? (finished || cancelled ? "done" : "current") : "todo" }]
      : []),
    finished
      ? { key: "completed", label: "Completed", date: deal.completed_at, state: "done" }
      : cancelled
        ? { key: "cancelled", label: "Cancelled", date: deal.cancelled_at, state: "cancelled" }
        : { key: "completed", label: "Completed", date: null, state: "todo" },
  ];

  async function markDelivered() {
    if (busy) return;
    if (!window.confirm("Mark this work as delivered? The client will be asked to review it.")) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("mark_deal_delivered", { p_deal_id: deal.id });
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    await refreshDeal();
  }

  async function submitRequest() {
    if (busy) return;
    if (mode === "dispute" ? reason.trim().length < 20 : !reason.trim()) return;
    setBusy(true);
    setError("");
    const cleanReason = reason.trim();
    const fn = mode === "dispute" ? "raise_deal_dispute" : "request_deal_cancel";
    
    // 1. Try RPC
    let success = false;
    try {
      const { error: rpcError } = await supabase.rpc(fn, { p_deal_id: deal.id, p_reason: cleanReason });
      if (!rpcError) success = true;
    } catch (_) {}

    // 2. Direct fallback insert into deal_requests if RPC not available
    if (!success) {
      try {
        const { error: insErr } = await supabase.from("deal_requests").insert({
          deal_id: deal.id,
          requested_by: user.id,
          kind: mode,
          reason: cleanReason,
          status: "pending",
        });
        if (insErr) {
          console.warn("Direct deal_requests insert error:", insErr.message);
        } else {
          success = true;
        }
      } catch (err) {
        console.warn("Direct deal_requests insert exception:", err);
      }
    }

    // 3. Post message signal for cancel requests as guaranteed fallback
    if (mode === "cancel" && deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `⚠️ [CANCEL_REQUEST] Requested to cancel this deal: "${cleanReason}"`,
        });
      } catch (_) {}
    }

    // 4. Notify the other party in chat
    const otherUserId = user.id === deal.owner_id ? deal.helper_id : deal.owner_id;
    if (otherUserId) {
      try {
        await supabase.from("notifications").insert({
          user_id: otherUserId,
          message: mode === "dispute"
            ? `🚨 Dispute raised on deal for "${project?.title || "project"}": "${cleanReason.slice(0, 60)}"`
            : `⚠️ Cancellation requested on deal for "${project?.title || "project"}": "${cleanReason.slice(0, 60)}"`,
          link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
        });
      } catch (_) {}
    }

    // 4. Notify admins of dispute or cancellation request
    notifyAdmins(supabase, {
      message: mode === "dispute"
        ? `🚨 Dispute raised on deal for "${project?.title || "project"}": "${cleanReason.slice(0, 60)}"`
        : `⚠️ Cancellation requested on deal for "${project?.title || "project"}": "${cleanReason.slice(0, 60)}"`,
      link: "/admin/disputes",
    }).then(() => {});

    setBusy(false);
    setMode(null);
    setReason("");
    await loadRequests();
    await refreshDeal();
  }

  async function respond(requestId, accept) {
    if (busy) return;
    setBusy(true);
    setError("");

    // 1. Try RPC
    let rpcDone = false;
    try {
      const { error: rpcError } = await supabase.rpc("respond_deal_cancel", { p_request_id: requestId, p_accept: accept });
      if (!rpcError) rpcDone = true;
    } catch (_) {}

    // 2. Direct fallback if RPC fails or is missing
    if (!rpcDone) {
      try {
        await supabase.from("deal_requests").update({
          status: accept ? "accepted" : "declined",
        }).eq("id", requestId);
      } catch (e) {
        console.warn("Direct request update error:", e);
      }
    }

    if (accept) {
      const wasPaid = deal.payment_status === "paid";
      // INSTANT CLOSE: optimistically update deal state so the deal/payment box closes immediately
      onDealChange({ ...deal, status: "cancelled", payment_status: wasPaid ? "refunded" : "cancelled" });

      // 3. Cancel the deal (use SECURITY DEFINER RPC for unpaid deals so projects/offers update cleanly)
      let dealUpdated = rpcDone;
      if (!dealUpdated && !wasPaid) {
        try {
          const { error: cancelRpcErr } = await supabase.rpc("cancel_unpaid_deal", {
            p_deal_id: deal.id,
          });
          if (!cancelRpcErr) dealUpdated = true;
        } catch (_) {}
      }

      if (!dealUpdated) {
        try {
          await supabase.from("deals").update({
            status: "cancelled",
            payment_status: wasPaid ? "refunded" : "cancelled",
          }).eq("id", deal.id);
        } catch (_) {}

        // If paid deal was cancelled without RPC, create refund wallet entry for client
        if (wasPaid && deal.owner_id && deal.amount) {
          try {
            const { data: existingRefund } = await supabase
              .from("wallet_entries")
              .select("id")
              .eq("deal_id", deal.id)
              .eq("kind", "refund")
              .limit(1);
            if (!existingRefund || existingRefund.length === 0) {
              await supabase.from("wallet_entries").insert({
                user_id: deal.owner_id,
                deal_id: deal.id,
                kind: "refund",
                amount: deal.amount,
                note: `Refund for cancelled deal (${project?.title || "project"})`,
                available_at: new Date().toISOString(),
              });
            }
          } catch (_) {}
        }
      }

      // 4. Reactivate project to 'open' and notify other offerers (like C)
      if (deal.project_id) {
        try {
          const projectTitle = project?.title || "project";

          // Reopen project in feed & detail
          const { data: projRow } = await supabase.from("projects").select("is_direct").eq("id", deal.project_id).maybeSingle();
          await supabase.from("projects").update({ status: projRow?.is_direct ? "direct" : "open" }).eq("id", deal.project_id);

          // Mark cancelled helper's offer as declined
          if (deal.helper_id) {
            await supabase.from("offers").update({ status: "declined" })
              .eq("project_id", deal.project_id)
              .eq("agent_id", deal.helper_id);
          }

          // Reset other offers to pending and notify other agents (e.g. "C")
          const { data: otherOffers } = await supabase
            .from("offers")
            .select("id, agent_id")
            .eq("project_id", deal.project_id)
            .neq("agent_id", deal.helper_id || "");

          if (otherOffers && otherOffers.length > 0) {
            for (const off of otherOffers) {
              await supabase.from("offers").update({ status: "pending" }).eq("id", off.id);

              const { data: th } = await supabase
                .from("threads")
                .select("id")
                .or(`and(owner_id.eq.${deal.owner_id},helper_id.eq.${off.agent_id}),and(owner_id.eq.${off.agent_id},helper_id.eq.${deal.owner_id})`)
                .maybeSingle();

              const notifLink = th?.id ? `/messages/${th.id}` : `/projects/${deal.project_id}`;

              await supabase.from("notifications").insert({
                user_id: off.agent_id,
                message: `📢 The project "${projectTitle}" is available again for proposals. You can review your offer or continue the conversation.`,
                link: notifLink,
              });
            }
          }
        } catch (reactivateErr) {
          console.warn("Failed to reactivate project upon cancel:", reactivateErr);
        }
      }

      // 5. Notify the other party
      const otherUserId = user.id === deal.owner_id ? deal.helper_id : deal.owner_id;
      if (otherUserId) {
        try {
          await supabase.from("notifications").insert({
            user_id: otherUserId,
            message: `🚫 Deal cancellation was accepted for "${project?.title || "project"}". The project has been reopened.`,
            link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
          });
        } catch (_) {}
      }

      // 6. Insert message into thread
      if (deal.thread_id) {
        try {
          await supabase.from("messages").insert({
            thread_id: deal.thread_id,
            sender_id: user.id,
            project_id: deal.project_id,
            content: `🚫 [CANCEL_ACCEPTED] Deal cancellation accepted. Project has been reopened for proposals.`,
          });
        } catch (_) {}
      }

      // 7. Notify admins
      notifyAdmins(supabase, {
        message: `🚫 Deal cancellation accepted for "${project?.title || "project"}".`,
        link: "/admin/disputes",
      }).then(() => {});
    } else {
      if (deal.thread_id) {
        try {
          await supabase.from("messages").insert({
            thread_id: deal.thread_id,
            sender_id: user.id,
            project_id: deal.project_id,
            content: `🚫 [CANCEL_DECLINED] Declined the cancellation request.`,
          });
        } catch (_) {}
      }
      // Cancellation was declined
      const otherUserId = user.id === deal.owner_id ? deal.helper_id : deal.owner_id;
      if (otherUserId) {
        try {
          await supabase.from("notifications").insert({
            user_id: otherUserId,
            message: `Cancellation request was declined for "${project?.title || "project"}". The deal remains active.`,
            link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
          });
        } catch (_) {}
      }
    }

    setBusy(false);
    await loadRequests();
    await refreshDeal();
  }

  async function submitRating() {
    if (!ratingStars) return;
    setSubmittingRating(true);
    setError("");

    // Prepare rated skills payload (at most 5 skills, score between 1 and 5)
    const skillsPayload = Object.entries(ratedSkills)
      .filter(([_, score]) => score >= 1 && score <= 5)
      .slice(0, 5)
      .map(([skill, score]) => ({ skill, score }));

    // Try RPC first for security definer single-transaction rating + skill ratings
    const { error: rpcError } = await supabase.rpc("submit_deal_rating", {
      p_deal_id: deal.id,
      p_stars: ratingStars,
      p_comment: ratingComment.trim(),
      p_skills: skillsPayload,
    });

    if (rpcError) {
      console.warn("submit_deal_rating RPC fallback:", rpcError);
      // Fallback: direct table insert
      const { data: insertedRating, error: ratingError } = await supabase.from("ratings").insert({
        deal_id: deal.id,
        rater_id: user.id,
        ratee_id: deal.helper_id,
        stars: ratingStars,
        comment: ratingComment.trim(),
      }).select().single();

      if (ratingError) {
        setError(ratingError.message);
        setSubmittingRating(false);
        return;
      }

      // Update aggregate on profile
      const { data: agentProfile } = await supabase.from("profiles").select("rating_sum, rating_count").eq("id", deal.helper_id).single();
      await supabase.from("profiles").update({
        rating_sum: (agentProfile?.rating_sum || 0) + ratingStars,
        rating_count: (agentProfile?.rating_count || 0) + 1,
      }).eq("id", deal.helper_id);

      // Insert rating_skills rows if any
      if (insertedRating && skillsPayload.length > 0) {
        const rows = skillsPayload.map((s) => ({
          rating_id: insertedRating.id,
          skill: s.skill,
          score: s.score,
        }));
        await supabase.from("rating_skills").insert(rows);
      }
    }

    setRatingSubmitted(true);
    setSubmittingRating(false);
  }

    const compact = cancelled || (finished && (!isOwner || ratingSubmitted));

  if (finished && isOwner && !ratingChecked) return null;

  if (compact && !expanded) {
    return (
      <div className="border-t border-line px-5 py-2.5 bg-paperdim/60 shrink-0 flex items-center justify-between gap-3 text-[12.5px]">
        <span className="text-ink truncate">
          {cancelled ? "Deal cancelled" : "Deal completed"} &middot; {money(deal.amount)}
          {finished && isOwner && ratingSubmitted ? " \u00B7 " + TICK + " Rated" : ""}
        </span>
        <button type="button" onClick={() => setExpanded(true)} className="shrink-0 text-accent hover:underline">
          Show details
        </button>
      </div>
    );
  }

  const whoAsked = (r) => (r.requested_by === user.id ? "You" : otherName || "The other person");

  return (
   <div className="border-t border-line px-5 py-4 bg-paperdim/60 shrink-0 max-h-[40vh] overflow-y-auto">
      {compact && (
        <div className="flex justify-end -mt-1 mb-2">
          <button type="button" onClick={() => setExpanded(false)} className="text-[12px] text-inksoft hover:text-ink underline">
            Hide details
          </button>
        </div>
      )}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-6 flex-wrap">
          <div>
            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Agreed</div>
            <div className="text-[18px] font-mono font-bold text-ink">{money(deal.amount)}</div>
          </div>
          <div>
            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">
              Platform fee{" "}
              {Number(deal.fee || 0) === 0 ? (
                <>
                  (<span className="line-through opacity-60">7%</span>{" "}
                  <span className="text-emerald-500 font-semibold">0% · 1st deal</span>)
                </>
              ) : (
                "(7%)"
              )}
            </div>
            <div className="text-[14px] font-mono text-ink">
              {Number(deal.fee || 0) === 0 ? (
                <span className="text-emerald-500 font-semibold">৳0 (Free)</span>
              ) : (
                money(deal.fee)
              )}
            </div>
          </div>
          <div>
            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Helper receives</div>
            <div className="text-[14px] font-mono text-accent font-semibold">{money(deal.payout)}</div>
          </div>
        </div>
        {isOwner && status === "accepted" && (
          <button onClick={onMarkComplete} className="btn-press bg-ink text-paper hover:bg-accent font-medium text-[13.5px] px-4 py-2.5 rounded-[4px]">
            Mark Complete
          </button>
        )}
      </div>

      <div className="flex items-center flex-wrap gap-2 mt-3">
        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${chip.cls}`}>{chip.label}</span>
        {overdue && (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-red-500 text-red-500">Overdue</span>
        )}
        {project?.deadline && (
          <span className="text-[11.5px] text-inksoft font-mono">Due {project.deadline}</span>
        )}
      </div>

      <button
        type="button"
        onClick={() => setTimelineOpen((o) => !o)}
        aria-expanded={timelineOpen}
        className="mt-3 text-[12.5px] text-inksoft hover:text-ink"
      >
        Deal timeline {timelineOpen ? "\u25B4" : "\u25BE"}
      </button>

      {timelineOpen && (
        <ol className="mt-2 space-y-2" aria-label="Deal timeline">
          {steps.map((s) => (
            <li key={s.key} className="flex items-center gap-2.5">
              <StepDot state={s.state} />
              <span className={`text-[12.5px] ${s.state === "todo" ? "text-inksoft/60" : s.state === "cancelled" ? "text-red-500 font-medium" : "text-ink"} ${s.state === "current" ? "font-medium" : ""}`}>
                {s.label}
              </span>
              {s.date && <span className="text-[11px] text-inksoft font-mono">{fmtDate(s.date)}</span>}
              {s.state === "current" && <span className="text-[10.5px] text-accent">Now</span>}
            </li>
          ))}
        </ol>
      )}

   {status === "accepted" && deal.delivered_at && (
        <div className="mt-4 border border-accent rounded-[4px] px-3 py-2.5 text-[12.5px] text-ink">
          {isOwner ? (
            <>
              <div className="font-medium">{otherName || "The agent"} marked the work as delivered.</div>
              <div className="text-inksoft mt-0.5">
                Check it, then press Mark Complete or raise a dispute. If you do nothing, the deal completes automatically on {fmtDateTime(deal.review_ends_at)}.
              </div>
            </>
          ) : (
            <>
              <div className="font-medium">You marked the work as delivered.</div>
              <div className="text-inksoft mt-0.5">
                The client can accept it or raise a dispute. If they do nothing, the deal completes automatically on {fmtDateTime(deal.review_ends_at)}.
              </div>
            </>
          )}
        </div>
      )}

      {!isOwner && status === "accepted" && !deal.delivered_at && (
        <div className="mt-4">
          <button
            type="button"
            disabled={busy}
            onClick={markDelivered}
            className="btn-press bg-ink text-paper hover:bg-accent text-[12.5px] font-medium px-3 py-2 rounded-[4px] disabled:opacity-50"
          >
            Mark as delivered
          </button>
          <p className="text-[11.5px] text-inksoft mt-1.5">
            Press this when the finished work has been sent. The client then has a few days to accept it or raise a dispute. If they don&apos;t respond, the deal completes automatically.
          </p>
        </div>
      )}

      {status === "awaiting_payment" && !cancelled && (
        <DealPayment deal={deal} user={user} supabase={supabase} otherName={otherName} onDealChange={onDealChange} />
      )}

      {status === "disputed" && (
        <div className="mt-4 border border-[var(--amber)] rounded-[4px] px-3 py-2.5 text-[12.5px] text-ink">
          <div className="font-medium">This deal is under review.</div>
          <div className="text-inksoft mt-0.5">Mark Complete and cancellation are locked until the review is finished.</div>
          {dispute && (
            <div className="text-inksoft mt-1.5 break-words">
              {whoAsked(dispute)} raised it: &ldquo;{dispute.reason}&rdquo;
            </div>
          )}
        </div>
      )}

      {status === "accepted" && pendingCancel && (
        <div className="mt-4 border border-line rounded-[4px] px-3 py-2.5 bg-surface">
          {pendingCancel.requested_by === user.id ? (
            <div className="text-[12.5px] text-ink">
              You asked to cancel this deal. Waiting for {otherName || "the other person"} to respond.
              <div className="text-inksoft mt-1 break-words">Your reason: &ldquo;{pendingCancel.reason}&rdquo;</div>
            </div>
          ) : (
            <div className="text-[12.5px] text-ink">
              {otherName || "The other person"} asked to cancel this deal.
              <div className="text-inksoft mt-1 break-words">&ldquo;{pendingCancel.reason}&rdquo;</div>
              <div className="flex gap-2 mt-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => respond(pendingCancel.id, true)}
                  className="btn-press bg-ink text-paper hover:bg-accent text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] disabled:opacity-50"
                >
                  Accept cancellation
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => respond(pendingCancel.id, false)}
                  className="btn-press border border-line text-ink text-[12.5px] px-3 py-1.5 rounded-[4px] disabled:opacity-50"
                >
                  Decline
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {status === "accepted" && !pendingCancel && !mode && (
        <div className="flex items-center gap-4 mt-4 flex-wrap">
          <button type="button" onClick={() => { setMode("cancel"); setError(""); }} className="text-[12.5px] text-inksoft hover:text-ink underline">
            Request cancellation
          </button>
          {myDispute ? (
<span className="text-[12px] text-inksoft">You have already raised a dispute on this deal.</span>
          ) : !canDispute ? (
            <span className="text-[12px] text-inksoft">You can raise a dispute once you mark the work as delivered, or once the deadline has passed.</span>
          ) : (
            <button type="button" onClick={() => { setMode("dispute"); setError(""); }} className="text-[12.5px] text-inksoft hover:text-red-500 underline">
              Raise a dispute
            </button>
          )}
        </div>
      )}

      {status === "accepted" && mode && (
        <div className="mt-4 border border-line rounded-[4px] p-3 bg-surface space-y-2">
          <label htmlFor="dealReason" className="text-[12.5px] text-ink font-medium block">
            {mode === "dispute" ? "Describe the problem" : "Why do you want to cancel?"}
          </label>
          <textarea
            id="dealReason"
            name="dealReason"
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 500))}
            rows={3}
            className="w-full px-3 py-2 rounded-[4px] border border-line text-[13px] text-ink resize-none bg-paper"
          />
          <p className="text-[11.5px] text-inksoft">
            {mode === "dispute"
           ? `Raising a dispute freezes the deal until it has been reviewed. Write at least 20 characters (${reason.trim().length}/20).`
              : `${otherName || "The other person"} must accept before the deal is cancelled.`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
       disabled={busy || (mode === "dispute" ? reason.trim().length < 20 : !reason.trim())}
              onClick={submitRequest}
              className="btn-press bg-ink text-paper hover:bg-accent text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] disabled:opacity-40"
            >
              {busy ? "Sending\u2026" : mode === "dispute" ? "Raise dispute" : "Send request"}
            </button>
            <button
              type="button"
              onClick={() => { setMode(null); setReason(""); setError(""); }}
              className="btn-press border border-line text-ink text-[12.5px] px-3 py-1.5 rounded-[4px]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="text-[12.5px] text-red-500 mt-3">{error}</p>}

      {!isOwner && status === "completed" && (
        <div className="mt-4 border border-[var(--amber)] bg-[var(--amber)]/10 rounded-[6px] px-3.5 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-ink">Withdrawal required</div>
            <p className="text-[12px] text-inksoft mt-0.5">
              Your earnings ({money(deal.payout)}) will be available to withdraw 2 days after completion. Withdrawing after every project is compulsory before accepting new deals.
            </p>
          </div>
          <Link
            href="/earnings"
            className="btn-press bg-ink text-paper hover:bg-accent text-[12px] font-medium px-3.5 py-2 rounded-[4px] shrink-0"
          >
            Go to Earnings &rarr;
          </Link>
        </div>
      )}

      {isOwner && finished && !ratingSubmitted && (
        <div className="mt-4 pt-4 border-t border-line space-y-4">
          <div>
            <p className="text-[13px] text-ink font-medium mb-2">Rate this expert</p>
            <div className="flex items-center gap-1 mb-2" onMouseLeave={() => setHoverStars(0)}>
              {[1, 2, 3, 4, 5].map((n) => {
                const active = n <= (hoverStars || ratingStars);
                return (
                  <button
                    type="button"
                    key={n}
                    onClick={() => setRatingStars(n)}
                    onMouseEnter={() => setHoverStars(n)}
                    aria-label={n + " star" + (n > 1 ? "s" : "")}
                    className={`min-h-[44px] min-w-[44px] flex items-center justify-center transition-all p-1 rounded-[6px] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active
                        ? "text-[var(--amber,#F5A623)] scale-105"
                        : "text-neutral-400 dark:text-neutral-500 hover:text-[var(--amber,#F5A623)] hover:scale-110"
                    }`}
                  >
                    <svg
                      width="28"
                      height="28"
                      viewBox="0 0 24 24"
                      fill={active ? "currentColor" : "currentColor"}
                      fillOpacity={active ? "1" : "0.08"}
                      stroke="currentColor"
                      strokeWidth={active ? "1" : "1.75"}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="drop-shadow-sm transition-transform"
                    >
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                  </button>
                );
              })}
            </div>
            <input
              id="ratingComment"
              name="ratingComment"
              aria-label="Optional comment"
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder={"Optional comment\u2026"}
              className="w-full h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink bg-paper"
            />
          </div>

          {/* Rate their skills (optional) */}
          <div className="border border-line/70 rounded-[8px] p-3.5 bg-paperdim/30 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-ink">
                Rate their skills <span className="text-inksoft font-normal">(optional)</span>
              </span>
              <span className="text-[11px] font-mono text-inksoft">
                {Object.keys(ratedSkills).length}/5 rated
              </span>
            </div>

            {/* List of skills available to rate */}
            <div className="space-y-2.5">
              {dealSkills.map((sk) => {
                const currentScore = ratedSkills[sk];
                const isRated = currentScore !== undefined;

                return (
                  <div key={sk} className="space-y-1 bg-surface p-2.5 rounded-[6px] border border-line">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-ink truncate max-w-[160px]">{sk}</span>
                      <div className="flex items-center gap-2">
                        {isRated ? (
                          <>
                            <span className="font-mono font-bold text-accent">{currentScore} / 5</span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...ratedSkills };
                                delete next[sk];
                                setRatedSkills(next);
                              }}
                              className="text-[11px] text-inksoft hover:text-red-500 underline min-h-[36px] flex items-center px-1"
                            >
                              Skip
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Object.keys(ratedSkills).length >= 5}
                            onClick={() => {
                              if (Object.keys(ratedSkills).length < 5) {
                                setRatedSkills((prev) => ({ ...prev, [sk]: 5 }));
                              }
                            }}
                            className="text-[11px] font-medium text-accent hover:underline min-h-[36px] flex items-center px-1 disabled:opacity-40"
                          >
                            + Rate this skill
                          </button>
                        )}
                      </div>
                    </div>

                    {isRated && (
                      <div className="pt-1 flex items-center gap-3">
                        <label htmlFor={`skill-slider-${sk}`} className="sr-only">Score for {sk}</label>
                        <input
                          id={`skill-slider-${sk}`}
                          type="range"
                          min="1"
                          max="5"
                          step="1"
                          value={currentScore}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setRatedSkills((prev) => ({ ...prev, [sk]: val }));
                          }}
                          className="w-full h-8 accent-accent cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add a skill picker */}
            {dealSkills.length < 5 && catalogOptions.length > 0 && (
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <select
                  value={selectedAddSkill}
                  onChange={(e) => setSelectedAddSkill(e.target.value)}
                  className="h-9 px-2.5 rounded-[4px] border border-line text-[12.5px] text-ink bg-paper flex-1 min-w-[140px]"
                >
                  <option value="">Add a skill from catalog…</option>
                  {catalogOptions
                    .filter((opt) => !dealSkills.includes(opt))
                    .map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedAddSkill || dealSkills.includes(selectedAddSkill)}
                  onClick={() => {
                    if (selectedAddSkill && !dealSkills.includes(selectedAddSkill)) {
                      setDealSkills((prev) => [...prev, selectedAddSkill]);
                      setSelectedAddSkill("");
                    }
                  }}
                  className="btn-press text-[12px] font-medium px-3 h-9 rounded-[4px] border border-line text-ink hover:border-accent disabled:opacity-40"
                >
                  + Add
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={submitRating}
            disabled={!ratingStars || submittingRating}
            className="btn-press bg-ink text-paper hover:bg-accent font-medium text-[13px] px-5 py-2.5 rounded-[6px] disabled:opacity-40 min-h-[44px]"
          >
            {submittingRating ? "Submitting\u2026" : "Submit rating"}
          </button>
        </div>
      )}

      {isOwner && finished && ratingSubmitted && (
        <p className="text-[12.5px] text-accent mt-4 pt-4 border-t border-line">{TICK} You rated this agent</p>
      )}
    </div>
  );
}