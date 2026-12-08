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
      dealsRes,
      projectsRes,
      profilesRes,
      disputesTableRes,
      disputesRpcRes,
      withdrawalsTableRes,
      withdrawalsRpcRes,
      paymentsTableRes,
      paymentsRpcRes,
      verifsRpcRes,
      verifsTableRes,
    ] = await Promise.all([
      supabase.from("deals").select("id, status, amount, created_at, completed_at"),
      supabase.from("projects").select("id, status, created_at"),
      supabase.from("profiles").select("id, created_at"),
      supabase.from("disputes").select("id, status"),
      supabase.rpc("admin_list_disputes").then(r => r).catch(() => ({ data: null })),
      supabase.from("withdrawals").select("id, status, amount"),
      supabase.rpc("admin_list_withdrawals").then(r => r).catch(() => ({ data: null })),
      supabase.from("payments").select("id, status, amount"),
      supabase.rpc("admin_list_payments").then(r => r).catch(() => ({ data: null })),
      supabase.rpc("admin_list_verifications").then(r => r).catch(() => ({ data: null })),
      supabase.from("profile_verifications").select("id, status"),
    ]);

    const allDeals = dealsRes.data || [];
    const allProjects = projectsRes.data || [];
    const allProfiles = profilesRes.data || [];
    const allDisputes = disputesRpcRes?.data || disputesTableRes.data || [];
    const allWithdrawals = withdrawalsRpcRes?.data || withdrawalsTableRes.data || [];
    const allPayments = paymentsRpcRes?.data || paymentsTableRes.data || [];
    const allVerifs = verifsRpcRes?.data || verifsTableRes.data || [];

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const users7d = allProfiles.filter((p) => p.created_at && p.created_at >= sevenDaysAgo).length;

    const completedDeals = allDeals.filter((d) => d.status === "completed");
    const inProgressDeals = allDeals.filter((d) => ["accepted", "in_progress"].includes(d.status));
    const awaitingPaymentDeals = allDeals.filter((d) => d.status === "awaiting_payment");
    const disputedDeals = allDeals.filter((d) => d.status === "disputed");
    const cancelledDeals = allDeals.filter((d) => d.status === "cancelled");

    const valueCompleted = completedDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const valueInProgress = inProgressDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
    const valueTotal = valueCompleted + valueInProgress;

    const feesEarned = completedDeals.reduce((sum, d) => sum + (d.fee != null ? Number(d.fee) : Math.round((Number(d.amount) || 0) * 0.07)), 0);
    const feesPending = inProgressDeals.reduce((sum, d) => sum + (d.fee != null ? Number(d.fee) : Math.round((Number(d.amount) || 0) * 0.07)), 0);
    const feesTotal = feesEarned + feesPending;

    const paidOut = allWithdrawals
      .filter((w) => w.status === "completed" || w.status === "paid")
      .reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

    const pendingWithdrawalsList = allWithdrawals.filter((w) => ["pending", "requested"].includes(w.status) || !w.status);
    const pendingWithdrawalsCount = pendingWithdrawalsList.length;
    const pendingWithdrawalsAmount = pendingWithdrawalsList.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);

    const openDisputes = allDisputes.filter((d) => ["open", "pending"].includes(d.status)).length;
    // Count only actual payment submissions that need review (status === "pending" or payment_status === "pending")
    // Do NOT add awaitingPaymentDeals, as awaiting_payment deals haven't had money sent/submitted for review yet
    const pendingPayments = allPayments.filter((p) => (p.status === "pending" || p.payment_status === "pending")).length;

    const openProjects = allProjects.filter((p) => ["open", "pending", "active"].includes(p.status)).length;
    const pendingVerifs = allVerifs.filter((v) => v.status === "pending").length;

    const totalPayoutEarned = completedDeals.reduce((sum, d) => sum + (d.payout != null ? Number(d.payout) : ((Number(d.amount) || 0) - Math.round((Number(d.amount) || 0) * 0.07))), 0);
    const owedToUsers = Math.max(0, totalPayoutEarned - paidOut) + pendingWithdrawalsAmount;

    return {
      open_disputes: openDisputes,
      pending_payments: pendingPayments,
      pending_withdrawals: pendingWithdrawalsCount,
      pending_verifications: pendingVerifs,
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
  const [currentEmail, setCurrentEmail] = useState("");
  const [d, setD] = useState(null);
  const [pendingVerifications, setPendingVerifications] = useState(0);
  const [pendingFeedback, setPendingFeedback] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    let overviewData = null;

    // 1. Try RPC first (security definer — bypasses RLS, returns real live data)
    try {
      const { data, error: rpcError } = await supabase.rpc("admin_overview");
      // Accept RPC result if it has the right shape (even if users_total is 0 on a new platform)
      if (!rpcError && data && typeof data === "object" && "open_disputes" in data && "pending_verifications" in data) {
        overviewData = data;
      }
    } catch (e) {
      console.warn("admin_overview RPC exception:", e);
    }

    // 2. Direct database query fallback if RPC failed or returned old stub shape
    if (!overviewData) {
      const directData = await fetchDirectOverviewData(supabase);
      overviewData = directData;
    }

    // Fetch pending payments strictly the same way AdminPaymentsPage does
    let pendingPaymentsCount = 0;
    try {
      const { data: paymentsRpcList, error: pRpcErr } = await supabase.rpc("admin_list_payments");
      if (!pRpcErr && Array.isArray(paymentsRpcList)) {
        pendingPaymentsCount = paymentsRpcList.filter((r) => r.payment_status === "pending").length;
      } else {
        const { data: paymentsTableList } = await supabase.from("payments").select("id, status, payment_status");
        pendingPaymentsCount = (paymentsTableList || []).filter((r) => r.payment_status === "pending" || r.status === "pending").length;
      }
    } catch (e) {
      console.warn("fetch pending payments count error:", e);
    }

    if (overviewData) {
      overviewData = { ...overviewData, pending_payments: pendingPaymentsCount };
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

    // Set pending verifications count from the best source
    const pvCount = overviewData?.pending_verifications ?? directData?.pending_verifications ?? 0;
    setPendingVerifications(pvCount);

    // Fetch pending helpline & feedback count
    try {
      const { data: fbData } = await supabase
        .from("helpline_feedback")
        .select("id, status")
        .neq("status", "resolved");
      setPendingFeedback((fbData || []).length);
    } catch (_) {
      setPendingFeedback(0);
    }

    setLoading(false);
  }

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      setCurrentEmail(data.user.email || "");
      const ok = await checkIsAdmin(supabase);
      setAllowed(ok);
      if (ok) load();
    });
  }, []);

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-16">
        <h1 className="font-display font-bold text-[20px] text-ink mb-3">Admin Access Denied</h1>
        <p className="text-[14px] text-inksoft mb-4">
          You are logged in as <span className="font-mono text-ink bg-surface border border-line px-2 py-0.5 rounded">{currentEmail || "unknown"}</span>.
        </p>
        <p className="text-[13.5px] text-inksoft mb-6">
          Admin access is only granted to authorised email addresses. Please log out and sign in with an admin account.
        </p>
        <div className="bg-surface border border-line rounded-[6px] p-4 text-[13px] text-inksoft space-y-1">
          <div className="font-semibold text-ink mb-2">Admin accounts:</div>
          <div className="font-mono">2109026.doa.ruet@gmail.com</div>
          <div className="font-mono">screwedone7@gmail.com</div>
          <div className="text-[12px] mt-2 text-inksoft">Password: <span className="font-mono text-ink">plinth@xyz</span></div>
        </div>
        <button
          onClick={() => supabase.auth.signOut().then(() => router.push("/login"))}
          className="mt-6 border border-line text-ink text-[13px] px-4 py-2 rounded-[4px] hover:bg-surface"
        >
          Log out &amp; switch account
        </button>
      </div>
    );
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <Attention href="/admin/verifications" label="NID verifications" count={pendingVerifications} />
              <Attention href="/admin/feedback" label="Helpline & Feedback" count={pendingFeedback} />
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
                <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Platform fees (7%)</div>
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