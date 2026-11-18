"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");

export default function AdminFeedbackPage() {
  const supabase = createClient();
  const router = useRouter();

  const [allowed, setAllowed] = useState(undefined);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterType, setFilterType] = useState("all"); // "all" | "helpline" | "feedback"
  const [filterStatus, setFilterStatus] = useState("pending"); // "pending" | "resolved" | "all"
  const [updatingId, setUpdatingId] = useState(null);
  const [noteText, setNoteText] = useState("");
  const [editingNoteId, setEditingNoteId] = useState(null);

  async function loadData() {
    setLoading(true);
    try {
      const { data, error: fetchErr } = await supabase
        .from("helpline_feedback")
        .select("*")
        .order("created_at", { ascending: false });

      if (fetchErr) {
        console.warn("helpline_feedback fetch warning:", fetchErr);
        // Table might not exist yet before SQL migration is executed
        setItems([]);
      } else {
        setItems(data || []);
      }
    } catch (e) {
      console.warn("Load data error:", e);
      setItems([]);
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
      if (ok) loadData();
    });
  }, []);

  async function updateStatus(id, newStatus) {
    setUpdatingId(id);
    const updates = {
      status: newStatus,
      resolved_at: newStatus === "resolved" ? new Date().toISOString() : null,
    };
    const { error: err } = await supabase
      .from("helpline_feedback")
      .update(updates)
      .eq("id", id);

    if (!err) {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
      );
    }
    setUpdatingId(null);
  }

  async function saveNote(id) {
    if (!noteText.trim()) return;
    setUpdatingId(id);
    const { error: err } = await supabase
      .from("helpline_feedback")
      .update({ admin_note: noteText.trim() })
      .eq("id", id);

    if (!err) {
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, admin_note: noteText.trim() } : item))
      );
      setEditingNoteId(null);
      setNoteText("");
    }
    setUpdatingId(null);
  }

  if (allowed === undefined) {
    return <div className="max-w-5xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return (
      <div className="max-w-5xl mx-auto px-5 py-16 text-inksoft">
        You don&apos;t have access to this page.
      </div>
    );
  }

  const filtered = items.filter((item) => {
    if (filterType !== "all" && item.type !== filterType) return false;
    if (filterStatus === "pending" && item.status === "resolved") return false;
    if (filterStatus === "resolved" && item.status !== "resolved") return false;
    return true;
  });

  const pendingCount = items.filter((i) => i.status !== "resolved").length;
  const helplineCount = items.filter((i) => i.type === "helpline" && i.status !== "resolved").length;
  const feedbackCount = items.filter((i) => i.type === "feedback" && i.status !== "resolved").length;

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
      
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">
            Helpline &amp; User Feedback
          </h1>
          <p className="text-[13.5px] text-inksoft">
            Review callback requests, user suggestions, and platform feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px] disabled:opacity-50"
        >
          {loading ? "Refreshing\u2026" : "Refresh"}
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="border border-line rounded-[8px] bg-surface p-4">
          <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Pending Total</div>
          <div className="text-[26px] font-mono font-bold text-ink mt-1">{pendingCount}</div>
        </div>
        <div className="border border-red-500/40 rounded-[8px] bg-surface p-4">
          <div className="text-[10.5px] uppercase tracking-wide text-red-500 font-semibold">
            Urgent Helpline Requests
          </div>
          <div className="text-[26px] font-mono font-bold text-red-500 mt-1">{helplineCount}</div>
        </div>
        <div className="border border-accent/40 rounded-[8px] bg-surface p-4">
          <div className="text-[10.5px] uppercase tracking-wide text-accent font-semibold">
            Pending Feedback
          </div>
          <div className="text-[26px] font-mono font-bold text-accent mt-1">{feedbackCount}</div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-4 flex-wrap border-b border-line pb-4">
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setFilterType("all")}
            className={`text-[12.5px] px-3 py-1.5 rounded-[4px] border ${
              filterType === "all" ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:text-ink"
            }`}
          >
            All Items ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType("helpline")}
            className={`text-[12.5px] px-3 py-1.5 rounded-[4px] border ${
              filterType === "helpline" ? "bg-red-500 text-white border-red-500" : "border-line text-inksoft hover:text-ink"
            }`}
          >
            Helpline ({items.filter((i) => i.type === "helpline").length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType("feedback")}
            className={`text-[12.5px] px-3 py-1.5 rounded-[4px] border ${
              filterType === "feedback" ? "bg-accent text-white border-accent" : "border-line text-inksoft hover:text-ink"
            }`}
          >
            Feedback ({items.filter((i) => i.type === "feedback").length})
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFilterStatus("pending")}
            className={`text-[12px] px-3 py-1 rounded-full border ${
              filterStatus === "pending" ? "bg-amber-500/15 border-amber-500/50 text-amber-600 font-semibold" : "border-line text-inksoft"
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("resolved")}
            className={`text-[12px] px-3 py-1 rounded-full border ${
              filterStatus === "resolved" ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-600 font-semibold" : "border-line text-inksoft"
            }`}
          >
            Resolved ({items.filter((i) => i.status === "resolved").length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus("all")}
            className={`text-[12px] px-3 py-1 rounded-full border ${
              filterStatus === "all" ? "bg-ink text-paper border-ink" : "border-line text-inksoft"
            }`}
          >
            Show All
          </button>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <p className="text-[14px] text-inksoft">Loading feedback &amp; helpline records&hellip;</p>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-line rounded-[8px] py-16 text-center text-inksoft space-y-2">
          <p className="text-[14px]">No tickets matching this filter.</p>
          <p className="text-[12px]">New helpline callback requests and user feedback will appear here in real-time.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((r) => {
            const isHelpline = r.type === "helpline";
            const isResolved = r.status === "resolved";

            return (
              <div
                key={r.id}
                className={`border rounded-[10px] bg-surface p-5 space-y-4 transition-all ${
                  isHelpline && !isResolved ? "border-red-500/40 shadow-sm" : "border-line"
                }`}
              >
                {/* Item Header */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                        isHelpline
                          ? "bg-red-500/15 text-red-600 border border-red-500/30"
                          : "bg-accent/15 text-accent border border-accent/30"
                      }`}
                    >
                      {isHelpline ? "📞 Helpline" : "💬 Feedback"}
                    </span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft">
                      {r.category || "General"}
                    </span>
                    {r.rating && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-600 border border-amber-400/30">
                        ★ {r.rating}/5
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        isResolved
                          ? "bg-emerald-500/15 text-emerald-600 border border-emerald-500/30"
                          : "bg-amber-500/15 text-amber-600 border border-amber-500/30"
                      }`}
                    >
                      {isResolved ? "Resolved" : "Pending Action"}
                    </span>
                  </div>
                  <span className="text-[11.5px] font-mono text-inksoft">{fmt(r.created_at)}</span>
                </div>

                {/* Subject & Message */}
                <div>
                  <h3 className="font-display font-bold text-[16px] text-ink">{r.subject || "No Subject"}</h3>
                  <p className="text-[13.5px] text-ink mt-2 leading-relaxed bg-paperdim/50 p-3.5 rounded-[8px] border border-line/60">
                    &ldquo;{r.message}&rdquo;
                  </p>
                </div>

                {/* Contact Information & Direct Action Buttons */}
                <div className="flex items-center justify-between gap-3 flex-wrap pt-1 text-[12.5px] border-t border-line/60">
                  <div className="flex items-center gap-4 flex-wrap text-inksoft">
                    {r.contact_name && (
                      <div>
                        User: <strong className="text-ink">{r.contact_name}</strong>
                      </div>
                    )}
                    {r.contact_phone && (
                      <div className="flex items-center gap-1.5 font-mono">
                        📞 <a href={`tel:${r.contact_phone}`} className="text-accent underline font-semibold">{r.contact_phone}</a>
                        <a
                          href={`https://wa.me/${r.contact_phone.replace(/[^0-9]/g, "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 text-[11px] font-bold"
                        >
                          WhatsApp &rarr;
                        </a>
                      </div>
                    )}
                    {r.contact_email && (
                      <div className="flex items-center gap-1">
                        ✉️ <a href={`mailto:${r.contact_email}`} className="text-ink hover:underline">{r.contact_email}</a>
                      </div>
                    )}
                  </div>

                  {/* Status buttons */}
                  <div className="flex items-center gap-2">
                    {!isResolved ? (
                      <button
                        type="button"
                        onClick={() => updateStatus(r.id, "resolved")}
                        disabled={updatingId === r.id}
                        className="btn-press bg-emerald-600 text-white hover:bg-emerald-700 text-[12px] font-semibold px-3 py-1.5 rounded-[4px] transition-colors"
                      >
                        {updatingId === r.id ? "Updating..." : "Mark Resolved ✓"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateStatus(r.id, "pending")}
                        disabled={updatingId === r.id}
                        className="btn-press border border-line text-inksoft hover:text-ink text-[12px] px-3 py-1.5 rounded-[4px]"
                      >
                        Re-open
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingNoteId(editingNoteId === r.id ? null : r.id);
                        setNoteText(r.admin_note || "");
                      }}
                      className="border border-line text-ink text-[12px] px-3 py-1.5 rounded-[4px] hover:bg-paperdim"
                    >
                      {r.admin_note ? "Edit Note" : "+ Note"}
                    </button>
                  </div>
                </div>

                {/* Admin Note Display */}
                {r.admin_note && editingNoteId !== r.id && (
                  <div className="text-[12px] bg-paperdim px-3 py-2 rounded-[6px] border border-line text-inksoft">
                    <strong className="text-ink">Admin Note:</strong> {r.admin_note}
                  </div>
                )}

                {/* Edit Note Input */}
                {editingNoteId === r.id && (
                  <div className="space-y-2 pt-2 border-t border-line">
                    <textarea
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add an admin note or outcome regarding this ticket..."
                      rows={2}
                      className="w-full p-2.5 rounded-[6px] border border-line text-[12.5px] text-ink bg-paper"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => saveNote(r.id)}
                        disabled={updatingId === r.id}
                        className="bg-ink text-paper hover:bg-accent text-[12px] px-3 py-1 rounded-[4px]"
                      >
                        Save Note
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="border border-line text-inksoft text-[12px] px-3 py-1 rounded-[4px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
}
