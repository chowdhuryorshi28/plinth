"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import { money } from "../../../components/ui";

function Attention({ href, label, count }) {
  const hot = count > 0;
  return (
    <Link
      href={href}
      className={`card-lift border rounded-[6px] bg-surface p-5 block ${hot ? "border-[var(--amber)]" : "border-line"}`}
    >
      <div className="text-[10.5px] uppercase tracking-wide text-inksoft">{label}</div>
      <div className={`text-[28px] font-mono font-bold mt-1 ${hot ? "text-[var(--amber)]" : "text-ink"}`}>{count}</div>
      <div className="text-[12px] text-inksoft mt-1">{hot ? "Needs your attention" : "All clear"}</div>
    </Link>
  );
}

function Stat({ label, value }) {
  return (
    <div className="border border-line rounded-[6px] bg-surface p-4">
      <div className="text-[10.5px] uppercase tracking-wide text-inksoft">{label}</div>
      <div className="text-[22px] font-mono font-bold text-ink mt-1">{value}</div>
    </div>
  );
}

async function fetchDirectOverviewData(supabase) {
  try {
    const [
      { data: deals },
      { data: projects },
      { data: profiles },
      { data: disputes },
      { data: withdrawals },
      { data: payments },
    ] = await Promise.all([
      supabase.from("deals").select("id, status, amount, created_at, completed_at"),
      supabase.from("projects").select("id, status, created_at"),
      supabase.from("profiles").select("id, created_at"),
      supabase.from("disputes").select("id, status"),
      supabase.from("withdrawals").select("id, status, amount"),
      supabase.from("payments").select("id, status, amount"),
    ]);

    const allDeals = deals || [];
    const allProjects = projects || [];
    const allProfiles = profiles || [];
    const allDisputes = disputes || [];
    const allWithdrawals = withdrawals || [];
    const allPayments = payments || [];

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const users7d = allProfiles.filter((p) => p.created_at >= sevenDaysAgo).length;

    const completedDeals = allDeals.filter((d) => d.status === "completed");
    const inProgressDeals = allDeals.filter((d) => ["accepted", "in_progress"].includes(d.status));
    const awaitingPaymentDeals = allDeals.filter((d) => d.status === "awaiting_payment");
    const disputedDeals = allDeals.filter((d) => d.status === "disputed");
    const cancelledDeals = allDeals.filter((d) => d.status === "cancelled");

    const valueCompleted = completedDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const valueInProgress = inProgressDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const valueTotal = valueCompleted + valueInProgress;

    const feesEarned = Math.round(valueCompleted * 0.1);
    const feesPending = Math.round(valueInProgress * 0.1);
    const feesTotal = feesEarned + feesPending;

    const paidOut = allWithdrawals
      .filter((w) => w.status === "completed" || w.status === "paid")
      .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

    const pendingWithdrawalsList = allWithdrawals.filter((w) => w.status === "pending" || !w.status);
    const pendingWithdrawalsCount = pendingWithdrawalsList.length;
    const pendingWithdrawalsAmount = pendingWithdrawalsList.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

    const openDisputes = allDisputes.filter((d) => ["open", "pending"].includes(d.status)).length;
    const pendingPayments = allPayments.filter((p) => p.status === "pending").length + awaitingPaymentDeals.length;

    const openProjects = allProjects.filter((p) => ["open", "pending", "active"].includes(p.status)).length;

    const owedToUsers = Math.max(0, Math.round(valueCompleted * 0.9) - paidOut) + pendingWithdrawalsAmount;

    return {
      open_disputes: openDisputes,
      pending_payments: pendingPayments,
      pending_withdrawals: pendingWithdrawalsCount,
      value_total: valueTotal,
      value_completed: valueCompleted,
      value_in_progress: valueInProgress,
      fees_total: feesTotal,
      fees_earned: feesEarned,
      fees_pending: feesPending,
      paid_out: paidOut,
      owed_to_users: owedToUsers,
      users_total: allProfiles.length,
      users_7d: users7d,
      open_projects: openProjects,
      awaiting_payment: awaitingPaymentDeals.length,
      active_deals: inProgressDeals.length,
      disputed_deals: disputedDeals.length,
      completed_deals: completedDeals.length,
      cancelled_deals: cancelledDeals.length,
    };
  } catch (err) {
    console.error("fetchDirectOverviewData error:", err);
    return null;
  }
}

export default function AdminOverviewPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [d, setD] = useState(null);
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    let overviewData = null;
    try {
      const { data, error: rpcError } = await supabase.rpc("admin_overview");
      if (!rpcError && data && typeof data === "object" && Object.keys(data).length > 0) {
        overviewData = data;
      }
    } catch (e) {
      console.warn("admin_overview RPC exception:", e);
    }

    if (!overviewData) {
      overviewData = await fetchDirectOverviewData(supabase);
    }

    setError("");
    setD(overviewData || {
      open_disputes: 0,
      pending_payments: 0,
      pending_withdrawals: 0,
      value_total: 0,
      value_completed: 0,
      value_in_progress: 0,
      fees_total: 0,
      fees_earned: 0,
      fees_pending: 0,
      paid_out: 0,
      owed_to_users: 0,
      users_total: 0,
      users_7d: 0,
      open_projects: 0,
      awaiting_payment: 0,
      active_deals: 0,
      disputed_deals: 0,
      completed_deals: 0,
      cancelled_deals: 0,
    });

    // Load pending verifications
    const { count } = await supabase
      .from("profile_verifications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    setPendingVerifications(count || 0);

    setLoading(false);
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      const ok = await checkIsAdmin(supabase);
      setAllowed(ok);
      if (ok) load();
    });
  }, []);

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  const n = (key) => Number(d?.[key] || 0);

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8 space-y-10">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Overview</h1>
          <p className="text-[13.5px] text-inksoft">A quick read of how Plinth is doing.</p>
        </div>
        <button type="button" onClick={load} disabled={loading}
          className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px] disabled:opacity-50">
          {loading ? "Refreshing\u2026" : "Refresh"}
        </button>
      </div>

      {error && <p className="text-[13px] text-red-500">{error}</p>}

      {!d ? (
        !error && <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : (
        <>
          <section>
            <h2 className="font-display font-bold text-[16px] text-ink mb-3">Needs attention</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Attention href="/admin/verifications" label="NID verifications" count={pendingVerifications} />
              <Attention href="/admin/disputes" label="Open disputes" count={n("open_disputes")} />
              <Attention href="/admin/payments" label="Payments to review" count={n("pending_payments")} />
              <Attention href="/admin/withdrawals" label="Withdrawals to pay" count={n("pending_withdrawals")} />
            </div>
          </section>

          <section>
            <h2 className="font-display font-bold text-[16px] text-ink mb-3">Platform value</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-line rounded-[6px] bg-surface p-6">
                <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Total deal value</div>
                <div className="text-[34px] font-mono font-bold text-ink mt-1">{money(n("value_total"))}</div>
                <div className="text-[12.5px] text-inksoft mt-2">
                  Completed {money(n("value_completed"))} &middot; In progress {money(n("value_in_progress"))}
                </div>
              </div>
              <div className="border border-accent rounded-[6px] bg-surface p-6">
                <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Platform fees (10%)</div>
                <div className="text-[34px] font-mono font-bold text-accent mt-1">{money(n("fees_total"))}</div>
                <div className="text-[12.5px] text-inksoft mt-2">
                  Earned {money(n("fees_earned"))} &middot; Pending {money(n("fees_pending"))}
                </div>
              </div>
            </div>
            <p className="text-[12px] text-inksoft mt-3">
              This is the value of paid deals. Cancelled and refunded deals are not counted, and a fee becomes &ldquo;earned&rdquo; when its deal is completed.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div className="border border-line rounded-[6px] bg-surface p-5">
                <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Paid out to users</div>
                <div className="text-[24px] font-mono font-bold text-ink mt-1">{money(n("paid_out"))}</div>
              </div>
              <Link href="/admin/balances" className="card-lift border border-line rounded-[6px] bg-surface p-5 block">
                <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Still owed to users</div>
                <div className="text-[24px] font-mono font-bold text-ink mt-1">{money(n("owed_to_users"))}</div>
                <div className="text-[12px] text-inksoft mt-1">Held balances plus withdrawals waiting to be paid</div>
              </Link>
            </div>
          </section>

          <section>
            <h2 className="font-display font-bold text-[16px] text-ink mb-3">Activity</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Stat label="Users" value={n("users_total")} />
              <Stat label="New this week" value={n("users_7d")} />
              <Stat label="Open projects" value={n("open_projects")} />
              <Stat label="Awaiting payment" value={n("awaiting_payment")} />
              <Stat label="Deals in progress" value={n("active_deals")} />
              <Stat label="Under review" value={n("disputed_deals")} />
              <Stat label="Completed deals" value={n("completed_deals")} />
              <Stat label="Cancelled deals" value={n("cancelled_deals")} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}