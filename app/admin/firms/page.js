"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import { Avatar, initials } from "../../../components/ui";

const QUICK_REJECTION_REASONS = [
  "Company details or registration could not be confirmed",
  "Invalid or unreachable company website URL provided",
  "Contact person information is incomplete",
  "Firm does not operate within the architecture or design sector",
  "Duplicate company account already exists",
  "Provided business information appears invalid or fraudulent",
];

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");

export default function AdminFirmsPage() {
  const supabase = createClient();
  const router = useRouter();

  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("pending"); // "pending" | "verified" | "rejected" | "all"
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [actionModal, setActionModal] = useState(null); // { item, type: "approve" | "reject" }
  const [rejectReason, setRejectReason] = useState("");

  async function loadData() {
    setLoading(true);
    setError("");

    // Try RPC first
    const { data: rpcData, error: rpcErr } = await supabase.rpc("admin_list_firms");

    if (!rpcErr && rpcData) {
      setRows(rpcData || []);
      setLoading(false);
      return;
    }

    // Fallback: direct table query
    const { data: tableData, error: tblErr } = await supabase
      .from("firms")
      .select("*, profiles:profile_id(display_name, avatar_url)")
      .order("created_at", { ascending: false });

    if (tblErr) {
      setError(tblErr.message || rpcErr?.message || "Could not load firms list.");
      setRows([]);
    } else {
      const formatted = (tableData || []).map((r) => ({
        id: r.id,
        profile_id: r.profile_id,
        company_name: r.company_name,
        company_type: r.company_type,
        district: r.district,
        website: r.website,
        company_email: r.company_email,
        contact_person_name: r.contact_person_name,
        contact_person_role: r.contact_person_role,
        year_founded: r.year_founded,
        description: r.description,
        verification_status: r.verification_status,
        verified_at: r.verified_at,
        rejection_reason: r.rejection_reason,
        created_at: r.created_at,
        display_name: r.profiles?.display_name || r.company_name,
        avatar_url: r.profiles?.avatar_url || null,
      }));
      setRows(formatted);
    }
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
      if (ok) {
        loadData();
      }
    });
  }, []);

  async function handleConfirmAction() {
    if (!actionModal || busy) return;
    const { item, type } = actionModal;
    const isApprove = type === "approve";

    if (!isApprove && !rejectReason.trim()) {
      setError("Please provide a reason for rejecting the firm verification.");
      return;
    }

    setBusy(true);
    setError("");

    // Try RPC first
    const { error: rpcErr } = await supabase.rpc("admin_review_firm", {
      p_firm_id: item.id,
      p_approve: isApprove,
      p_reason: isApprove ? null : rejectReason.trim(),
    });

    if (rpcErr) {
      console.warn("RPC admin_review_firm fallback:", rpcErr);
      const newStatus = isApprove ? "verified" : "rejected";
      const now = new Date().toISOString();

      await supabase
        .from("firms")
        .update({
          verification_status: newStatus,
          rejection_reason: isApprove ? null : rejectReason.trim(),
          verified_at: now,
        })
        .eq("id", item.id);

      await supabase
        .from("profiles")
        .update({
          verification_status: newStatus,
          verification_rejection_reason: isApprove ? null : rejectReason.trim(),
          verified_at: isApprove ? now : null,
        })
        .eq("id", item.profile_id);

      // Also mirror to any submitted profile_verifications document
      await supabase
        .from("profile_verifications")
        .update({
          status: newStatus,
          rejection_reason: isApprove ? null : rejectReason.trim(),
          reviewed_at: now,
        })
        .eq("user_id", item.profile_id);

      // Add notification
      await supabase.from("notifications").insert({
        user_id: item.profile_id,
        message: isApprove
          ? `Your firm account (${item.company_name}) has been verified! You now have full access.`
          : `Your firm verification was not approved: ${rejectReason.trim()}. Please review your company profile.`,
        link: "/firm",
      });

      // Add audit log
      try {
        const { data: { user } } = await supabase.auth.getUser();
        await supabase.from("audit_logs").insert({
          admin_id: user?.id,
          admin_name: "Admin",
          action: isApprove ? "firm_verified" : "firm_rejected",
          target_id: item.id,
          details: `${isApprove ? "Verified" : "Rejected"} firm: ${item.company_name}${!isApprove ? " (" + rejectReason.trim() + ")" : ""}`,
        });
      } catch (e) {
        console.warn("Audit log insert warning:", e);
      }
    }

    setBusy(false);
    setActionModal(null);
    setRejectReason("");
    await loadData();
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access…</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  const pendingCount = rows.filter((r) => r.verification_status === "pending").length;
  const verifiedCount = rows.filter((r) => r.verification_status === "verified").length;
  const rejectedCount = rows.filter((r) => r.verification_status === "rejected").length;

  const filtered = rows.filter((r) => {
    const matchesTab = tab === "all" || r.verification_status === tab;
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      (r.company_name && r.company_name.toLowerCase().includes(q)) ||
      (r.company_email && r.company_email.toLowerCase().includes(q)) ||
      (r.contact_person_name && r.contact_person_name.toLowerCase().includes(q)) ||
      (r.district && r.district.toLowerCase().includes(q));
    return matchesTab && matchesQ;
  });

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display font-extrabold text-[24px] text-ink">Firm Verifications</h1>
          <p className="text-[13.5px] text-inksoft mt-1">
            Review registered architecture firms and studios. Verified firms can post projects and contact talent.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px] disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-[8px] bg-red-500/10 border border-red-500/25 text-red-500 text-[13px]">
          {error}
        </div>
      )}

      {/* Tabs & Search */}
      <div className="flex items-center justify-between gap-4 flex-wrap border-b border-line pb-4">
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setTab("pending")}
            className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border transition-colors ${
              tab === "pending"
                ? "bg-ink text-paper border-ink"
                : "border-line text-inksoft hover:text-ink hover:border-ink"
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setTab("verified")}
            className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border transition-colors ${
              tab === "verified"
                ? "bg-ink text-paper border-ink"
                : "border-line text-inksoft hover:text-ink hover:border-ink"
            }`}
          >
            Verified ({verifiedCount})
          </button>
          <button
            type="button"
            onClick={() => setTab("rejected")}
            className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border transition-colors ${
              tab === "rejected"
                ? "bg-ink text-paper border-ink"
                : "border-line text-inksoft hover:text-ink hover:border-ink"
            }`}
          >
            Rejected ({rejectedCount})
          </button>
          <button
            type="button"
            onClick={() => setTab("all")}
            className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border transition-colors ${
              tab === "all"
                ? "bg-ink text-paper border-ink"
                : "border-line text-inksoft hover:text-ink hover:border-ink"
            }`}
          >
            All ({rows.length})
          </button>
        </div>

        <input
          type="search"
          placeholder="Search company, contact, or district…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full sm:w-64 h-9 px-3 text-[13px] border border-line rounded-[4px] bg-paper text-ink"
        />
      </div>

      {/* Firms List */}
      {loading ? (
        <p className="text-[14px] text-inksoft">Loading firms…</p>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-16 text-center text-[14px] text-inksoft">
          No firm accounts found in this view.
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const isPending = item.verification_status === "pending";
            const isVerified = item.verification_status === "verified";
            const isRejected = item.verification_status === "rejected";

            return (
              <div
                key={item.id}
                className={`border rounded-[6px] bg-surface p-5 space-y-4 ${
                  isPending
                    ? "border-amber-500/50"
                    : isVerified
                    ? "border-emerald-500/40"
                    : "border-red-500/40"
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Avatar
                      tag={initials(item.company_name)}
                      size={44}
                      src={item.avatar_url}
                    />
                    <div>
                      <div className="font-display font-bold text-[18px] text-ink flex items-center gap-2">
                        <span>{item.company_name}</span>
                        <span className="text-[11px] font-mono font-normal px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-accent">
                          {item.company_type}
                        </span>
                      </div>
                      <div className="text-[12.5px] text-inksoft mt-0.5">
                        District: <strong className="text-ink font-medium">{item.district}</strong>
                        {item.year_founded && <span> • Founded {item.year_founded}</span>}
                      </div>
                      <div className="text-[11.5px] text-inksoft mt-0.5">
                        Registered: {fmt(item.created_at)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isPending && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-amber-500 text-amber-500 bg-amber-500/10">
                        Pending Verification
                      </span>
                    )}
                    {isVerified && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-emerald-500 text-emerald-500 bg-emerald-500/10">
                        Verified Firm
                      </span>
                    )}
                    {isRejected && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-red-500 text-red-500 bg-red-500/10">
                        Rejected
                      </span>
                    )}
                  </div>
                </div>

                {/* Details Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-paperdim/50 rounded-[6px] p-3.5 border border-line text-[13px]">
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Company Email</span>
                    <a href={`mailto:${item.company_email}`} className="text-accent hover:underline font-mono font-medium">
                      {item.company_email}
                    </a>
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Website</span>
                    {item.website ? (
                      <a href={item.website} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline font-mono break-all">
                        {item.website}
                      </a>
                    ) : (
                      <span className="text-inksoft italic">None provided</span>
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wide text-inksoft block">Contact Person</span>
                    <span className="text-ink font-medium">
                      {item.contact_person_name} <span className="text-inksoft text-[12px]">({item.contact_person_role})</span>
                    </span>
                  </div>
                </div>

                {/* Description */}
                {item.description && (
                  <div className="text-[13px] text-inksoft leading-relaxed border-t border-line/60 pt-3">
                    <strong className="text-ink font-medium text-[12px] uppercase tracking-wide block mb-1">About Company</strong>
                    <p className="whitespace-pre-wrap">{item.description}</p>
                  </div>
                )}

                {/* Rejection notice if present */}
                {isRejected && item.rejection_reason && (
                  <div className="text-[12.5px] text-red-500 bg-red-500/10 border border-red-500/20 p-2.5 rounded-[4px]">
                    <strong>Rejection reason:</strong> {item.rejection_reason}
                  </div>
                )}

                {/* Action buttons */}
                <div className="pt-3 border-t border-line flex items-center justify-end gap-3">
                  {item.verification_status !== "verified" && (
                    <button
                      type="button"
                      onClick={() => setActionModal({ item, type: "approve" })}
                      className="btn-press bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[13px] px-4 py-2 rounded-[4px]"
                    >
                      Verify Firm
                    </button>
                  )}
                  {item.verification_status !== "rejected" && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionModal({ item, type: "reject" });
                        setRejectReason("");
                      }}
                      className="btn-press bg-red-600 hover:bg-red-700 text-white font-medium text-[13px] px-4 py-2 rounded-[4px]"
                    >
                      Reject Firm
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation & Rejection Modal */}
      {actionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-[8px] max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-display font-bold text-[18px] text-ink">
              {actionModal.type === "approve" ? "Verify Firm Account?" : "Reject Firm Verification"}
            </h3>

            {actionModal.type === "approve" ? (
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Are you sure you want to verify <strong className="text-ink">{actionModal.item.company_name}</strong>?
                They will receive verified status, letting them post projects and interact with talent.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-[13px] text-inksoft">
                  Select or write a reason why this firm registration is rejected. The firm will be notified so they can correct their information.
                </p>

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REJECTION_REASONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRejectReason(r)}
                      className={`text-[11.5px] text-left px-2.5 py-1 rounded-[3px] border transition-colors ${
                        rejectReason === r
                          ? "bg-ink text-paper border-ink"
                          : "border-line text-inksoft hover:border-ink hover:text-ink bg-paper"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="text-[12px] font-medium text-ink block mb-1">Reason for Rejection *</label>
                  <textarea
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Provide a clear explanation for the company…"
                    className="w-full px-3 py-2 text-[13px] rounded-[4px] border border-line bg-paper text-ink resize-none"
                  />
                </div>
              </div>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setActionModal(null)}
                className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || (actionModal.type === "reject" && !rejectReason.trim())}
                onClick={handleConfirmAction}
                className={`btn-press text-[13px] font-medium px-4 py-2 rounded-[4px] text-white disabled:opacity-40 ${
                  actionModal.type === "approve" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {busy ? "Saving…" : actionModal.type === "approve" ? "Confirm & Verify" : "Confirm Rejection"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
