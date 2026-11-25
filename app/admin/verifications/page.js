"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import { Avatar, initials } from "../../../components/ui";

const BUCKET = "project-files";
const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");

const QUICK_REJECTION_REASONS = [
  "NID photo is blurry or unreadable",
  "NID card number does not match document photo",
  "Back side photo is missing or barcode illegible",
  "Edges or corners of the NID are cropped out",
  "Document appears altered or invalid",
  "Name on NID does not correspond to account",
];

export default function AdminVerificationsPage() {
  const supabase = createClient();
  const router = useRouter();

  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("pending"); // "all" | "pending" | "verified" | "rejected"
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Modals & Action state
  const [actionModal, setActionModal] = useState(null); // { item, type: "approve" | "reject" }
  const [rejectReason, setRejectReason] = useState("");
  const [lightboxImg, setLightboxImg] = useState(null); // { url, title }
  const [copiedNid, setCopiedNid] = useState("");

  function getImageUrl(path) {
    if (!path) return "";
    if (path.startsWith("http")) return path;
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return data?.publicUrl || "";
  }

  async function loadData() {
    setLoading(true);
    setError("");

    // Try RPC first
    const { data: rpcData, error: rpcErr } = await supabase.rpc("admin_list_verifications");

    if (!rpcErr && rpcData) {
      // RPC returns 'email' from auth.users — normalise to user_email
      setRows((rpcData || []).map((r) => ({ ...r, user_email: r.user_email || r.email || "" })));
      setLoading(false);
      return;
    }

    // Fallback: direct table query
    const { data: tableData, error: tblErr } = await supabase
      .from("profile_verifications")
      .select("*, profiles:user_id(display_name, agent_code, avatar_url)")
      .order("submitted_at", { ascending: false });

    if (tblErr) {
      setError(tblErr.message || rpcErr?.message || "Could not load verifications.");
      setRows([]);
    } else {
      const formatted = (tableData || []).map((r) => ({
        id: r.id,
        user_id: r.user_id,
        nid_number: r.nid_number,
        nid_front_path: r.nid_front_path,
        nid_back_path: r.nid_back_path,
        status: r.status,
        rejection_reason: r.rejection_reason,
        submitted_at: r.submitted_at,
        reviewed_at: r.reviewed_at,
        display_name: r.profiles?.display_name || "User",
        user_email: r.user_email || "",
        agent_code: r.profiles?.agent_code || "",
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

    const ch = supabase
      .channel("admin-verifications-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profile_verifications" },
        () => {
          loadData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  async function handleConfirmAction() {
    if (!actionModal || busy) return;
    const { item, type } = actionModal;
    const isApprove = type === "approve";

    if (!isApprove && !rejectReason.trim()) {
      setError("Please provide a reason for rejecting the verification.");
      return;
    }

    setBusy(true);
    setError("");

    // Try RPC first
    const { error: rpcErr } = await supabase.rpc("admin_review_verification", {
      p_verification_id: item.id,
      p_approve: isApprove,
      p_reason: isApprove ? null : rejectReason.trim(),
    });

    if (rpcErr) {
      console.warn("RPC admin_review_verification failed, attempting direct table update:", rpcErr);
      // Fallback: direct updates
      const newStatus = isApprove ? "verified" : "rejected";
      const now = new Date().toISOString();

      await supabase
        .from("profile_verifications")
        .update({
          status: newStatus,
          rejection_reason: isApprove ? null : rejectReason.trim(),
          reviewed_at: now,
        })
        .eq("id", item.id);

      await supabase
        .from("profiles")
        .update({
          verification_status: newStatus,
          verification_rejection_reason: isApprove ? null : rejectReason.trim(),
          verified_at: isApprove ? now : null,
        })
        .eq("id", item.user_id);

      // If user has a firm account, also update the firm record
      await supabase
        .from("firms")
        .update({
          verification_status: newStatus,
          rejection_reason: isApprove ? null : rejectReason.trim(),
          verified_at: isApprove ? now : null,
        })
        .eq("profile_id", item.user_id);

      // Send notification
      const notifMsg = isApprove
        ? "Your identity verification has been approved! Your account is now verified to post projects and accept work."
        : `Your NID verification was not approved: ${rejectReason.trim()}. Please re-submit your documents.`;

      await supabase.from("notifications").insert({
        user_id: item.user_id,
        message: notifMsg,
        link: isApprove ? "/profile" : "/verify",
      });
    }

    // Send NID decision email to the user (works for both RPC and fallback paths)
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "nid_decision",
          payload: {
            to: item.user_email || item.email || "",
            userName: item.display_name || "Agent",
            approved: isApprove,
            reason: isApprove ? null : rejectReason.trim(),
          },
        }),
      });
    } catch (emailErr) {
      console.warn("NID decision email failed:", emailErr);
    }

    setBusy(false);
    setActionModal(null);
    setRejectReason("");
    await loadData();
  }

  async function copyNid(nid) {
    try {
      await navigator.clipboard.writeText(nid);
      setCopiedNid(nid);
      setTimeout(() => setCopiedNid(""), 2000);
    } catch (e) {
      // blocked
    }
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access…</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  // Filter rows
  const pendingCount = rows.filter((r) => r.status === "pending").length;
  const verifiedCount = rows.filter((r) => r.status === "verified").length;
  const rejectedCount = rows.filter((r) => r.status === "rejected").length;

  const filtered = rows.filter((r) => {
    const matchesTab = tab === "all" || r.status === tab;
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      (r.display_name && r.display_name.toLowerCase().includes(q)) ||
      (r.agent_code && r.agent_code.toLowerCase().includes(q)) ||
      (r.nid_number && r.nid_number.toLowerCase().includes(q));
    return matchesTab && matchesQ;
  });

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display font-extrabold text-[24px] text-ink">Identity Verifications (NID / Student ID)</h1>
          <p className="text-[13.5px] text-inksoft mt-1">
            Review submitted National ID and Student ID cards. Verified profiles receive a verified tick mark and unlock unlimited projects and deals.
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
        <div className="p-4 rounded-[8px] bg-red-500/10 border border-red-500/25 text-red-600 text-[13px] space-y-2">
          <div className="font-semibold flex items-center gap-2">
            <span>Database Setup Notice</span>
          </div>
          <p>{error}</p>
          <div className="text-[12px] opacity-90 pt-1 border-t border-red-500/20">
            To create the table, open your <strong>Supabase Dashboard ➔ SQL Editor</strong> and execute the script in <code className="bg-red-500/15 px-1.5 py-0.5 rounded font-mono">supabase/verifications.sql</code>.
          </div>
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
          placeholder="Search by name, agent code, or NID…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full sm:w-64 h-9 px-3 text-[13px] border border-line rounded-[4px] bg-paper text-ink"
        />
      </div>

      {/* Verification Items List */}
      {loading ? (
        <p className="text-[14px] text-inksoft">Loading verifications…</p>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-16 text-center text-[14px] text-inksoft">
          No verification requests found in this view.
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((item) => {
            const frontUrl = getImageUrl(item.nid_front_path);
            const backUrl = getImageUrl(item.nid_back_path);
            const isPending = item.status === "pending";
            const isVerified = item.status === "verified";
            const isRejected = item.status === "rejected";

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
                {/* Header: User details & Status */}
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <Avatar
                      tag={initials(item.display_name)}
                      size={40}
                      src={item.avatar_url}
                    />
                    <div>
                      <div className="font-display font-bold text-[16px] text-ink">
                        {item.display_name || "Unknown User"}
                      </div>
                      <div className="text-[12px] text-inksoft font-mono">
                        {item.agent_code || "No code"} {item.email ? `• ${item.email}` : ""}
                      </div>
                      <div className="text-[11.5px] text-inksoft mt-0.5">
                        Submitted: {fmt(item.submitted_at)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isPending && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-amber-500 text-amber-600 bg-amber-500/10">
                        Pending Review
                      </span>
                    )}
                    {isVerified && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-emerald-500 text-emerald-600 bg-emerald-500/10">
                        Verified
                      </span>
                    )}
                    {isRejected && (
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-red-500 text-red-600 bg-red-500/10">
                        Rejected
                      </span>
                    )}
                  </div>
                </div>

                {/* NID Number Banner */}
                <div className="bg-paperdim/60 rounded-[4px] p-3 border border-line flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] uppercase tracking-wide text-inksoft font-semibold">
                      National ID (NID):
                    </span>
                    <span className="text-[15px] font-mono font-bold text-ink">
                      {item.nid_number}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyNid(item.nid_number)}
                    className="text-[11.5px] text-accent font-medium hover:underline"
                  >
                    {copiedNid === item.nid_number ? "Copied" : "Copy NID"}
                  </button>
                </div>

                {/* ID Card Document Image */}
                <div>
                  <div className="text-[12px] text-inksoft uppercase tracking-wide mb-2 font-medium">
                    Uploaded ID Document (Click to Enlarge)
                  </div>
                  {frontUrl === backUrl || !backUrl ? (
                    <div className="border border-line rounded-[6px] overflow-hidden bg-paper max-w-md">
                      <div className="px-3 py-1.5 border-b border-line text-[11.5px] text-ink font-medium bg-paperdim flex items-center justify-between">
                        <span>Identity Card (NID / Student ID)</span>
                        <span className="text-[11px] text-accent">Click to zoom</span>
                      </div>
                      <div
                        onClick={() => setLightboxImg({ url: frontUrl || backUrl, title: `${item.display_name} — ID Document` })}
                        className="h-56 w-full bg-black/5 cursor-pointer flex items-center justify-center overflow-hidden hover:opacity-90 transition-opacity"
                      >
                        {frontUrl || backUrl ? (
                          <img src={frontUrl || backUrl} alt="ID Document" className="h-full w-full object-contain p-2" />
                        ) : (
                          <span className="text-[12px] text-inksoft">No image uploaded</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="border border-line rounded-[4px] overflow-hidden bg-paper">
                        <div className="px-3 py-1.5 border-b border-line text-[11.5px] text-ink font-medium bg-paperdim">
                          Front Side
                        </div>
                        <div
                          onClick={() => setLightboxImg({ url: frontUrl, title: `${item.display_name} — Front` })}
                          className="h-44 w-full bg-black/5 cursor-pointer flex items-center justify-center overflow-hidden hover:opacity-90 transition-opacity"
                        >
                          {frontUrl ? (
                            <img src={frontUrl} alt="Front" className="h-full w-full object-contain p-2" />
                          ) : (
                            <span className="text-[12px] text-inksoft">No front image</span>
                          )}
                        </div>
                      </div>
                      <div className="border border-line rounded-[4px] overflow-hidden bg-paper">
                        <div className="px-3 py-1.5 border-b border-line text-[11.5px] text-ink font-medium bg-paperdim">
                          Back Side
                        </div>
                        <div
                          onClick={() => setLightboxImg({ url: backUrl, title: `${item.display_name} — Back` })}
                          className="h-44 w-full bg-black/5 cursor-pointer flex items-center justify-center overflow-hidden hover:opacity-90 transition-opacity"
                        >
                          {backUrl ? (
                            <img src={backUrl} alt="Back" className="h-full w-full object-contain p-2" />
                          ) : (
                            <span className="text-[12px] text-inksoft">No back image</span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Rejection notice if present */}
                {isRejected && item.rejection_reason && (
                  <div className="text-[12.5px] text-red-600 bg-red-500/10 border border-red-500/20 p-2.5 rounded-[4px]">
                    <strong>Rejection reason:</strong> {item.rejection_reason}
                  </div>
                )}

                {/* Action buttons */}
                <div className="pt-3 border-t border-line flex items-center justify-end gap-3">
                  {item.status !== "verified" && (
                    <button
                      type="button"
                      onClick={() => setActionModal({ item, type: "approve" })}
                      className="btn-press bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-[13px] px-4 py-2 rounded-[4px]"
                    >
                      Verify Account
                    </button>
                  )}
                  {item.status !== "rejected" && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionModal({ item, type: "reject" });
                        setRejectReason("");
                      }}
                      className="btn-press bg-red-600 hover:bg-red-700 text-white font-medium text-[13px] px-4 py-2 rounded-[4px]"
                    >
                      Reject Account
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
              {actionModal.type === "approve" ? "Approve & Verify Account?" : "Reject NID Verification"}
            </h3>

            {actionModal.type === "approve" ? (
              <p className="text-[13.5px] text-inksoft leading-relaxed">
                Are you sure you want to verify{" "}
                <strong className="text-ink">{actionModal.item.display_name}</strong>? Their account will be marked as
                verified, giving them full access to post projects and accept work.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="text-[13px] text-inksoft">
                  Select or write a reason why this verification is rejected. The user will be notified so they can correct it.
                </p>

                {/* Quick select buttons */}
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
                    placeholder="Provide a clear explanation for the user…"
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

      {/* Lightbox Modal */}
      {lightboxImg && (
        <div
          onClick={() => setLightboxImg(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur flex flex-col items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="text-white text-[14px] font-medium mb-3 flex items-center justify-between w-full max-w-4xl px-2">
            <span>{lightboxImg.title}</span>
            <button onClick={() => setLightboxImg(null)} className="hover:opacity-75 text-[20px]">
              ✕
            </button>
          </div>
          <div className="relative max-w-4xl max-h-[85vh]">
            <img src={lightboxImg.url} alt={lightboxImg.title} className="max-w-full max-h-[80vh] object-contain rounded" />
          </div>
        </div>
      )}
    </div>
  );
}

