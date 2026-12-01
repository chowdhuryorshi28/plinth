"use client";
import { useEffect, useState } from "react";
import { money } from "./ui";
import { notifyAdmins } from "../lib/notifications";

const digits = (v, max) => v.replace(/\D/g, "").slice(0, max);
const cleanTrx = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

export default function DealPayment({ deal, user, supabase, otherName, onDealChange }) {
  // deal.owner_id = the project poster (CLIENT who pays via bKash)
  // deal.helper_id = the architect/agent (HELPER who waits and receives payment)
  const isOwner = user.id === deal.owner_id; // true = I am the client who must pay
  const [bkashNumber, setBkashNumber] = useState("");
  const [lastPayment, setLastPayment] = useState(null);
  const [trx, setTrx] = useState("");
  const [sender, setSender] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [requests, setRequests] = useState([]);
  const [showReturnModal, setShowReturnModal] = useState(false);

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

    // Resilient fallback: If deal_requests table is blocked by RLS permissions,
    // detect cancellation status from thread messages belonging to THIS deal only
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
            // Check if there is any subsequent accept or decline message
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
                reason: "Cancellation requested during payment awaiting period",
                created_at: cancelMsg.created_at,
              }];
            }
          }
        }
      } catch (_) {}
    }

    setRequests(list);

    if (isCancelled && deal.status !== "cancelled") {
      onDealChange({ ...deal, status: "cancelled", payment_status: "cancelled" });
    }
  }

  useEffect(() => {
    let stale = false;
    supabase.from("platform_settings").select("value").eq("key", "bkash_number").maybeSingle()
      .then(({ data }) => { if (!stale) setBkashNumber(data?.value || ""); });
    supabase.from("payments").select("*").eq("deal_id", deal.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => {
        if (stale) return;
        if (isOwner) setLastPayment(data || null);
        if (data && (data.status === "approved" || data.status === "verified")) {
          onDealChange({ ...deal, status: "accepted", payment_status: "paid" });
        }
      });

    loadRequests();

    // Real-time listener for deals, payments, cancellation requests, and messages
    const channel = supabase
      .channel(`deal-payment-${deal.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deals", filter: `id=eq.${deal.id}` },
        (payload) => {
          if (payload.new) {
            onDealChange(payload.new);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payments", filter: `deal_id=eq.${deal.id}` },
        (payload) => {
          if (payload.new && !stale) {
            if (isOwner) setLastPayment(payload.new);
            if (payload.new.status === "approved" || payload.new.status === "verified") {
              onDealChange({ ...deal, status: "accepted", payment_status: "paid" });
            }
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deal_requests", filter: `deal_id=eq.${deal.id}` },
        () => {
          loadRequests();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "deals", filter: `id=eq.${deal.id}` },
        (payload) => {
          if (payload.new && !stale) {
            onDealChange(payload.new);
          }
        }
      );

    if (deal.thread_id) {
      channel.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `thread_id=eq.${deal.thread_id}` },
        (payload) => {
          const content = payload.new?.content || "";
          if (content.includes("Payment confirmed by platform")) {
            onDealChange({ ...deal, status: "accepted", payment_status: "paid" });
          } else if (content.includes("[CANCEL_ACCEPTED]")) {
            onDealChange({ ...deal, status: "cancelled", payment_status: "cancelled" });
            loadRequests();
          } else if (content.includes("[CANCEL_")) {
            loadRequests();
          }
        }
      );
    }

    channel.subscribe();

    return () => {
      stale = true;
      supabase.removeChannel(channel);
    };
  }, [deal.id, deal.payment_status, isOwner]);

  async function refreshDeal() {
    const { data } = await supabase.from("deals").select("*").eq("id", deal.id).single();
    if (data) onDealChange(data);
  }

  async function submitBkash() {
    if (busy) return;
    if (pendingCancel) {
      setError("A cancellation request is pending. Withdraw or resolve it before paying.");
      return;
    }
    setBusy(true);
    setError("");

    // Guard against race conditions: verify deal is still awaiting_payment and unpaid/rejected
    try {
      const { data: freshDeal } = await supabase
        .from("deals")
        .select("status, payment_status")
        .eq("id", deal.id)
        .maybeSingle();
      if (freshDeal) {
        if (freshDeal.status === "cancelled" || freshDeal.payment_status === "cancelled") {
          setError("This deal has been cancelled.");
          setBusy(false);
          await refreshDeal();
          return;
        }
        if (["pending", "paid"].includes(freshDeal.payment_status) || freshDeal.status === "accepted") {
          setError("A payment has already been submitted for this deal.");
          setBusy(false);
          await refreshDeal();
          return;
        }
      }
    } catch (_) {}

    const cleanTrxId = trx.trim();
    const cleanSender = sender.trim();

    const isDupTrxError = (err) => {
      const msg = (err?.message || "").toLowerCase();
      return err?.code === "23505" || msg.includes("payments_trx_unique") || msg.includes("duplicate key");
    };

    const handleDupTrxRecovery = async () => {
      // Check if this TrxID is already pending for THIS deal (e.g. double-submit / partial retry)
      const { data: existing } = await supabase
        .from("payments")
        .select("id, deal_id, status")
        .eq("trx_id", cleanTrxId)
        .maybeSingle();

      if (existing && existing.deal_id === deal.id && existing.status === "pending") {
        await supabase
          .from("deals")
          .update({ payment_status: "pending", status: "awaiting_payment" })
          .eq("id", deal.id);
        return true;
      }
      setError("This bKash TrxID has already been used. Please check your TrxID or enter a new one.");
      setBusy(false);
      return false;
    };

    // 1. Try RPC first
    let rpcSuccess = false;
    try {
      const { error: rpcError } = await supabase.rpc("submit_deal_payment", {
        p_deal_id: deal.id,
        p_trx_id: cleanTrxId,
        p_sender: cleanSender,
      });
      if (!rpcError) {
        rpcSuccess = true;
      } else if (isDupTrxError(rpcError)) {
        const recovered = await handleDupTrxRecovery();
        if (!recovered) return;
        rpcSuccess = true;
      } else {
        console.warn("submit_deal_payment RPC failed, trying fallback:", rpcError.message);
      }
    } catch (rpcEx) {
      console.warn("submit_deal_payment RPC exception:", rpcEx);
    }

    // 2. Direct database insert fallback (explicitly setting user_id to satisfy NOT NULL constraint)
    if (!rpcSuccess) {
      try {
        const { error: insErr } = await supabase.from("payments").insert({
          deal_id: deal.id,
          user_id: user.id,
          purpose: "deal",
          payer_id: deal.owner_id || user.id,
          payee_id: deal.helper_id,
          amount: deal.amount,
          trx_id: cleanTrxId,
          sender_number: cleanSender,
          status: "pending",
        });

        if (insErr) {
          if (isDupTrxError(insErr)) {
            const recovered = await handleDupTrxRecovery();
            if (!recovered) return;
          } else {
            const { error: retryErr } = await supabase.from("payments").insert({
              deal_id: deal.id,
              user_id: user.id,
              purpose: "deal",
              amount: deal.amount,
              trx_id: cleanTrxId,
              sender_number: cleanSender,
              status: "pending",
            });
            if (retryErr) {
              if (isDupTrxError(retryErr)) {
                const recovered = await handleDupTrxRecovery();
                if (!recovered) return;
              } else {
                setError(retryErr.message);
                setBusy(false);
                return;
              }
            }
          }
        }

        const { error: dealUpdErr } = await supabase.from("deals").update({
          payment_status: "pending",
          status: "awaiting_payment",
        }).eq("id", deal.id);
        if (dealUpdErr) {
          setError(dealUpdErr.message || "Failed to update deal payment status");
          setBusy(false);
          return;
        }
      } catch (err) {
        setError(err.message || "Failed to submit payment");
        setBusy(false);
        return;
      }
    }

    // 3. Update project status to in_progress now that payment is in review/held
    let projectTitle = "project";
    if (deal.project_id) {
      try {
        const { data: proj } = await supabase
          .from("projects")
          .select("title")
          .eq("id", deal.project_id)
          .maybeSingle();
        if (proj?.title) projectTitle = proj.title;

        await supabase.from("projects").update({ status: "in_progress" }).eq("id", deal.project_id);
      } catch (_) {}

      // 4. Formally notify other agents (e.g. "C") that the project was awarded to another architect
      try {
        const { data: otherOffers } = await supabase
          .from("offers")
          .select("id, agent_id")
          .eq("project_id", deal.project_id)
          .neq("agent_id", deal.helper_id);

        if (otherOffers && otherOffers.length > 0) {
          const formalMessage = `The project "${projectTitle}" has been awarded to another architect. Thank you for submitting your proposal.`;
          for (const off of otherOffers) {
            await supabase.from("offers").update({ status: "declined" }).eq("id", off.id);
            await supabase.from("notifications").insert({
              user_id: off.agent_id,
              message: formalMessage,
              link: `/projects/${deal.project_id}`,
            });
          }
        }
      } catch (notifErr) {
        console.warn("Failed to notify other offerers:", notifErr);
      }
    }

    // 5. Notify Admins about the new payment
    try {
      await notifyAdmins(supabase, {
        message: `💳 bKash payment submitted for "${projectTitle}" (TrxID: ${cleanTrxId}, ${money(deal.amount)}). Please review in admin panel.`,
        link: "/admin/payments",
      });
    } catch (_) {}

    // 6. Post payment notification in chat thread
    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `💳 bKash payment submitted (TrxID: ${cleanTrxId}). Waiting for platform confirmation.`,
        });
      } catch (_) {}
    }

    setBusy(false);
    setTrx("");
    setSender("");
    await refreshDeal();
  }

  // Initiate mutual cancellation request
  async function initiateCancelRequest() {
    if (busy) return;
    if (!window.confirm(`Request to cancel this deal? ${otherName || "The other person"} will receive an offer to accept the cancellation, and the payment period will close as soon as they accept.`)) {
      return;
    }
    setBusy(true);
    setError("");

    const otherUserId = user.id === deal.owner_id ? deal.helper_id : deal.owner_id;

    // 1. Try RPC request_deal_cancel
    let rpcDone = false;
    try {
      const { error: rpcErr } = await supabase.rpc("request_deal_cancel", {
        p_deal_id: deal.id,
        p_reason: "Cancellation requested during payment awaiting period",
      });
      if (!rpcErr) rpcDone = true;
    } catch (_) {}

    // 2. Direct insert into deal_requests (ignore permission error if RLS blocks it)
    if (!rpcDone) {
      try {
        const { error: insErr } = await supabase.from("deal_requests").insert({
          deal_id: deal.id,
          requested_by: user.id,
          kind: "cancel",
          reason: "Cancellation requested during payment awaiting period",
          status: "pending",
        });
        if (!insErr) rpcDone = true;
      } catch (_) {}
    }

    // 3. Post cancellation request message to thread (guaranteed to work across all setups)
    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `⚠️ [CANCEL_REQUEST] ${user.display_name || "Partner"} has requested to cancel this deal.`,
        });
      } catch (_) {}
    }

    // 4. Notify the other end
    if (otherUserId) {
      try {
        const { data: proj } = await supabase.from("projects").select("title").eq("id", deal.project_id).maybeSingle();
        const pTitle = proj?.title || "project";
        await supabase.from("notifications").insert({
          user_id: otherUserId,
          message: `⚠️ ${user.display_name || "Partner"} has requested to cancel the deal for "${pTitle}". Please respond to accept or decline.`,
          link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
        });
      } catch (_) {}
    }

    await loadRequests();
    setBusy(false);
  }

  // Accept mutual cancellation offer: closes the awaiting payment period instantly!
  async function acceptCancelRequest(requestId) {
    if (busy || !requestId) return;
    setBusy(true);
    setError("");

    // INSTANT CLOSE: Immediately update deal state so the payment awaiting box closes right away!
    onDealChange({ ...deal, status: "cancelled", payment_status: "cancelled" });

    // 1. Try RPC respond_deal_cancel
    let rpcDone = false;
    try {
      const { error: rpcErr } = await supabase.rpc("respond_deal_cancel", {
        p_request_id: requestId,
        p_accept: true,
      });
      if (!rpcErr) rpcDone = true;
    } catch (_) {}

    // 2. Direct fallback on deal_requests
    if (!rpcDone) {
      try {
        await supabase.from("deal_requests").update({
          status: "accepted",
          resolved_at: new Date().toISOString(),
        }).eq("id", requestId);
      } catch (_) {}
    }

    // 3. Update deal in DB (try SECURITY DEFINER RPC first, then direct update)
    let dealUpdated = false;
    try {
      const { error: cancelRpcErr } = await supabase.rpc("cancel_unpaid_deal", {
        p_deal_id: deal.id,
      });
      if (!cancelRpcErr) dealUpdated = true;
    } catch (_) {}

    if (!dealUpdated) {
      try {
        await supabase.from("deals").update({
          status: "cancelled",
          payment_status: "cancelled",
        }).eq("id", deal.id);
      } catch (_) {}
    }

    // 4. Reactivate project to 'open', mark helper offer declined, reset other offers to pending and notify other offerers (like C)
    if (deal.project_id) {
      try {
        const { data: proj } = await supabase.from("projects").select("title").eq("id", deal.project_id).maybeSingle();
        const projectTitle = proj?.title || "project";

        // Reopen project in feed & detail
        const { data: projRow } = await supabase.from("projects").select("is_direct").eq("id", deal.project_id).maybeSingle();
        await supabase.from("projects").update({ status: projRow?.is_direct ? "direct" : "open" }).eq("id", deal.project_id);

        // Cancelled helper's offer becomes declined
        if (deal.helper_id) {
          await supabase.from("offers").update({ status: "declined" })
            .eq("project_id", deal.project_id)
            .eq("agent_id", deal.helper_id);
        }

        // Other offers become pending + notify them project is available again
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

        // Notify the requester that cancellation was accepted
        const requesterId = pendingCancel?.requested_by || (user.id === deal.owner_id ? deal.helper_id : deal.owner_id);
        if (requesterId) {
          await supabase.from("notifications").insert({
            user_id: requesterId,
            message: `🚫 Deal cancellation was accepted for "${projectTitle}". The project has been reopened.`,
            link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
          });
        }
      } catch (err) {
        console.warn("Failed to reset project upon cancel:", err);
      }
    }

    // 5. Post resolution message into thread
    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `🚫 [CANCEL_ACCEPTED] Deal cancellation accepted. Payment period closed and project has been reopened for proposals.`,
        });
      } catch (_) {}
    }

    setBusy(false);
  }

  // Decline cancellation request
  async function declineCancelRequest(requestId) {
    if (busy || !requestId) return;
    setBusy(true);
    setError("");

    try {
      await supabase.from("deal_requests").update({
        status: "declined",
        resolved_at: new Date().toISOString(),
      }).eq("id", requestId);
    } catch (_) {}

    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `🚫 [CANCEL_DECLINED] ${user.display_name || "Partner"} declined the cancellation request.`,
        });
      } catch (_) {}
    }

    const requesterId = pendingCancel?.requested_by;
    if (requesterId) {
      try {
        await supabase.from("notifications").insert({
          user_id: requesterId,
          message: `${user.display_name || "Partner"} declined the cancellation request. The deal remains active.`,
          link: deal.thread_id ? `/messages/${deal.thread_id}` : "/messages",
        });
      } catch (_) {}
    }

    await loadRequests();
    setBusy(false);
  }

  // Withdraw cancellation request
  async function withdrawCancelRequest(requestId) {
    if (busy || !requestId) return;
    setBusy(true);
    try {
      await supabase.from("deal_requests").update({
        status: "withdrawn",
        resolved_at: new Date().toISOString(),
      }).eq("id", requestId);
    } catch (_) {}

    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `↩️ [CANCEL_DECLINED] Cancellation request was withdrawn.`,
        });
      } catch (_) {}
    }

    await loadRequests();
    setBusy(false);
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(bkashNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {}
  }

  const waitingReview = deal.payment_status === "pending";
  const canSubmit = trx.length >= 8 && sender.length >= 11 && !busy;
  const pendingCancel = requests.find((r) => r.kind === "cancel" && r.status === "pending");

  // If deal is already cancelled (optimistic or DB), render nothing
  if (deal.status === "cancelled" || deal.payment_status === "cancelled") return null;

  return (
    <div className="mt-4 border border-[var(--amber)] rounded-[4px] px-3 py-3 bg-surface space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-[13px] text-ink font-medium">
          {pendingCancel
            ? pendingCancel.requested_by === user.id
              ? "Cancellation requested"
              : "Cancellation offer received"
            : isOwner
            ? waitingReview ? "Payment under review" : "Send payment to start the project"
            : waitingReview ? "Payment received — under review" : "Waiting for client payment"}
        </div>
        {/* Return option — only when no pending cancel and not waiting review */}
        {!pendingCancel && !waitingReview && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowReturnModal(true)}
            className="text-[11.5px] text-inksoft hover:text-red-500 underline disabled:opacity-50 shrink-0"
          >
            ← Return
          </button>
        )}
      </div>

      {/* Return / Cancel confirmation modal */}
      {showReturnModal && (
        <div className="border border-red-500/40 bg-red-500/8 rounded-[4px] p-3 space-y-2.5">
          <div className="text-[13px] font-semibold text-ink">Return this deal?</div>
          <p className="text-[12px] text-inksoft leading-relaxed">
            Returning will send a cancellation request to {otherName || "the other person"}.
            The payment period will close immediately once they accept, and the project will be reopened for new proposals.
            {isOwner ? " No payment has been charged." : ""}
          </p>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setShowReturnModal(false);
                await initiateCancelRequest();
              }}
              className="btn-press bg-red-600 text-white hover:bg-red-700 text-[12px] font-medium px-3.5 py-1.5 rounded-[4px] disabled:opacity-50"
            >
              {busy ? "Sending request…" : "Yes, return this deal"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setShowReturnModal(false)}
              className="btn-press border border-line text-ink text-[12px] px-3 py-1.5 rounded-[4px] disabled:opacity-50 hover:bg-paperdim"
            >
              Keep deal
            </button>
          </div>
        </div>
      )}

      {!pendingCancel && !isOwner && (
        <p className="text-[12.5px] text-inksoft">
          {waitingReview
            ? `${otherName || "The client"} has submitted a bKash payment and it is being confirmed by the platform. You'll be notified as soon as you can start working.`
            : `${otherName || "The client"} needs to send ${money(deal.amount)} via bKash before work begins. Please do not start until payment is confirmed.`}
        </p>
      )}

      {!pendingCancel && isOwner && waitingReview && (
        <p className="text-[12.5px] text-inksoft">
          We're checking your bKash payment{lastPayment?.trx_id ? ` (TrxID ${lastPayment.trx_id})` : ""}. You'll be notified as soon as it's confirmed.
        </p>
      )}

      {/* Cancellation Offer Received: other end can accept or decline */}
      {pendingCancel && pendingCancel.requested_by !== user.id && (
        <div className="border border-red-500/40 bg-red-500/10 rounded-[4px] p-3 space-y-2">
          <div className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
            <span>⚠️</span>
            <span>{otherName || "The other person"} requested to cancel this deal</span>
          </div>
          <p className="text-[12px] text-inksoft">
            {otherName || "The other person"} has sent a cancellation offer. Accepting it will close the payment awaiting period immediately and reopen the project for proposals.
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => acceptCancelRequest(pendingCancel.id)}
              className="btn-press bg-red-600 text-white hover:bg-red-700 text-[12.5px] font-medium px-3.5 py-1.5 rounded-[4px] disabled:opacity-50"
            >
              {busy ? "Closing deal\u2026" : "Accept Cancellation"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => declineCancelRequest(pendingCancel.id)}
              className="btn-press border border-line text-ink text-[12.5px] px-3 py-1.5 rounded-[4px] disabled:opacity-50 hover:bg-paperdim"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Cancellation Awaiting Response: requester sees waiting banner */}
      {pendingCancel && pendingCancel.requested_by === user.id && (
        <div className="border border-line rounded-[4px] p-3 bg-paperdim/70 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12.5px] font-medium text-ink flex items-center gap-1.5">
              <span>⏳</span>
              <span>You requested to cancel this deal</span>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => withdrawCancelRequest(pendingCancel.id)}
              className="text-[11.5px] text-inksoft hover:text-ink underline"
            >
              Withdraw
            </button>
          </div>
          <p className="text-[12px] text-inksoft">
            Waiting for {otherName || "the other person"} to accept the cancellation. Once accepted, this payment period will close immediately.
          </p>
        </div>
      )}

      {!pendingCancel && isOwner && !waitingReview && (
        <>
          {lastPayment?.status === "rejected" && (
            <p className="text-[12.5px] text-red-500 break-words">
              Your last payment (TrxID {lastPayment.trx_id}) could not be confirmed
              {lastPayment.admin_note ? `: ${lastPayment.admin_note}` : "."} You can try again.
            </p>
          )}

          <div className="border border-line rounded-[4px] p-3 space-y-3 bg-paperdim/50">
            <ol className="text-[12.5px] text-ink space-y-1 list-decimal pl-4">
              <li>Open the bKash app and choose <strong>Send Money</strong>.</li>
              <li>
                Send exactly <strong className="font-mono">{money(deal.amount)}</strong> to{" "}
                <strong className="font-mono">{bkashNumber || "(number not set)"}</strong>
                {bkashNumber && (
                  <button type="button" onClick={copyNumber} className="ml-2 text-accent text-[11.5px] underline">
                    {copied ? "Copied" : "Copy"}
                  </button>
                )}
                .
              </li>
              <li>Copy the TrxID from your bKash confirmation and enter it below.</li>
            </ol>
            <p className="text-[11.5px] text-inksoft">A different amount or a TrxID that doesn&apos;t match will be rejected.</p>

            <div>
              <label htmlFor="dealTrx" className="text-[12px] text-inksoft block mb-1">bKash TrxID</label>
              <input
                id="dealTrx"
                name="dealTrx"
                autoComplete="off"
                value={trx}
                onChange={(e) => setTrx(cleanTrx(e.target.value))}
                placeholder="e.g. 9C4Q7XX2AB"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink font-mono bg-paper"
              />
            </div>
            <div>
              <label htmlFor="dealSender" className="text-[12px] text-inksoft block mb-1">The bKash number you sent from</label>
              <input
                id="dealSender"
                name="dealSender"
                inputMode="numeric"
                autoComplete="off"
                value={sender}
                onChange={(e) => setSender(digits(e.target.value, 13))}
                placeholder="01XXXXXXXXX"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink font-mono bg-paper"
              />
            </div>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={submitBkash}
              className="btn-press bg-ink text-paper hover:bg-accent text-[12.5px] font-medium px-3 py-2 rounded-[4px] disabled:opacity-40"
            >
              {busy ? "Sending\u2026" : "I've paid, submit TrxID"}
            </button>
          </div>
        </>
      )}

      {error && <p className="text-[12.5px] text-red-500">{error}</p>}
    </div>
  );
}