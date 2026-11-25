"use client";
import { useEffect, useState } from "react";
import { money } from "./ui";
import { notifyAdmins } from "../lib/notifications";

const digits = (v, max) => v.replace(/\D/g, "").slice(0, max);
const cleanTrx = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

export default function DealPayment({ deal, user, supabase, otherName, onDealChange }) {
  const isOwner = user.id === deal.owner_id;
  const [bkashNumber, setBkashNumber] = useState("");
  const [lastPayment, setLastPayment] = useState(null);
  const [trx, setTrx] = useState("");
  const [sender, setSender] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let stale = false;
    supabase.from("platform_settings").select("value").eq("key", "bkash_number").maybeSingle()
      .then(({ data }) => { if (!stale) setBkashNumber(data?.value || ""); });
    if (isOwner) {
      supabase.from("payments").select("*").eq("deal_id", deal.id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle()
        .then(({ data }) => { if (!stale) setLastPayment(data || null); });
    }

    // Real-time listener for deals and payments on this deal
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
          if (payload.new && isOwner) {
            setLastPayment(payload.new);
          }
        }
      )
      .subscribe();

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
    setBusy(true);
    setError("");

    const cleanTrxId = trx.trim();
    const cleanSender = sender.trim();

    // 1. Try RPC first
    let rpcSuccess = false;
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc("submit_deal_payment", {
        p_deal_id: deal.id,
        p_trx_id: cleanTrxId,
        p_sender: cleanSender,
      });
      if (!rpcError) {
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
          user_id: user.id, // Fixes: null value in column "user_id" of relation "payments" violates not-null constraint
          payer_id: deal.owner_id || user.id,
          payee_id: deal.helper_id,
          amount: deal.amount,
          trx_id: cleanTrxId,
          sender_number: cleanSender,
          status: "pending",
        });

        if (insErr) {
          // If payer_id/payee_id columns don't exist, try minimal insert with user_id
          const { error: retryErr } = await supabase.from("payments").insert({
            deal_id: deal.id,
            user_id: user.id,
            amount: deal.amount,
            trx_id: cleanTrxId,
            sender_number: cleanSender,
            status: "pending",
          });
          if (retryErr) {
            setError(retryErr.message);
            setBusy(false);
            return;
          }
        }

        await supabase.from("deals").update({
          payment_status: "pending",
          status: "awaiting_payment",
        }).eq("id", deal.id);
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
            // Keep offer recorded, update status to declined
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
      notifyAdmins(supabase, {
        message: `💳 bKash payment submitted for "${projectTitle}" (TrxID: ${cleanTrxId}, ${money(deal.amount)}). Please review in admin panel.`,
        link: "/admin/payments",
      }).then(() => {});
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

  async function cancelBeforePayment() {
    if (busy) return;
    if (!window.confirm("Cancel this deal? Nothing has been paid yet.")) return;
    setBusy(true);
    setError("");

    // 1. Try RPC first
    try {
      await supabase.rpc("cancel_unpaid_deal", { p_deal_id: deal.id });
    } catch (_) {}

    // 2. Direct fallback to ensure deal is cancelled
    try {
      await supabase.from("deals").update({
        status: "cancelled",
        payment_status: "cancelled",
      }).eq("id", deal.id);
    } catch (err) {
      console.warn("Direct deal cancel error:", err);
    }

    // 3. Reactivate project to 'open' and notify other offerers (like C)
    if (deal.project_id) {
      try {
        const { data: proj } = await supabase
          .from("projects")
          .select("title")
          .eq("id", deal.project_id)
          .maybeSingle();
        const projectTitle = proj?.title || "project";

        // Reopen project
        await supabase.from("projects").update({ status: "open" }).eq("id", deal.project_id);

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

            // Find thread between owner and this agent so notif goes to chat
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

        // Notify the helper that the deal was cancelled
        if (deal.helper_id) {
          await supabase.from("notifications").insert({
            user_id: deal.helper_id,
            message: `The client cancelled the pending deal for "${projectTitle}".`,
            link: deal.thread_id ? `/messages/${deal.thread_id}` : `/projects/${deal.project_id}`,
          });
        }
      } catch (cancelErr) {
        console.warn("Failed to reset project and notify offerers:", cancelErr);
      }
    }

    // 4. Post message into thread
    if (deal.thread_id) {
      try {
        await supabase.from("messages").insert({
          thread_id: deal.thread_id,
          sender_id: user.id,
          project_id: deal.project_id,
          content: `🚫 Deal was cancelled before payment. Project has been reopened for proposals.`,
        });
      } catch (_) {}
    }

    setBusy(false);
    await refreshDeal();
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(bkashNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      // clipboard may be blocked; the number is still shown on screen
    }
  }

  const waitingReview = deal.payment_status === "pending";
  const canSubmit = trx.length >= 8 && sender.length >= 11 && !busy;

  return (
    <div className="mt-4 border border-[var(--amber)] rounded-[4px] px-3 py-3 bg-surface space-y-3">
      <div className="text-[13px] text-ink font-medium">
        {waitingReview ? "Payment under review" : "Payment needed before work starts"}
      </div>

      {!isOwner && (
        <p className="text-[12.5px] text-inksoft">
          {waitingReview
            ? `${otherName || "The client"} has sent a payment and it is being confirmed. You'll be notified when you can start.`
            : `Waiting for ${otherName || "the client"} to pay ${money(deal.amount)}. Please don't start the work until the payment is confirmed.`}
        </p>
      )}

      {isOwner && waitingReview && (
        <p className="text-[12.5px] text-inksoft">
          We're checking your bKash payment{lastPayment?.trx_id ? ` (TrxID ${lastPayment.trx_id})` : ""}. You'll be notified as soon as it's confirmed.
        </p>
      )}

      {isOwner && !waitingReview && (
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

      {deal.payment_status === "unpaid" && (
        <button type="button" onClick={cancelBeforePayment} className="text-[12px] text-inksoft hover:text-red-500 underline">
          Cancel this deal (nothing has been paid)
        </button>
      )}

      {error && <p className="text-[12.5px] text-red-500">{error}</p>}
    </div>
  );
}