"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const fmt = (ts) => (ts ? new Date(ts).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "");

export default function AdminReviewsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [action, setAction] = useState(null); // { id, hide }
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_list_reviews", { p_limit: 200 });
    if (rpcError) {
      console.warn("admin_list_reviews RPC warning:", rpcError);
      const { data: tableData } = await supabase
        .from("reviews")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      setRows(tableData || []);
      setError("");
    } else {
      setError("");
      setRows(data || []);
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
      if (ok) load();
    });
  }, []);

  async function confirmAction() {
    if (!action || busy) return;
    if (action.hide && reason.trim().length < 5) return;
    setBusy(true);
    setError("");
    const { error: rpcError } = await supabase.rpc("admin_set_review_hidden", {
      p_review: action.id,
      p_hide: action.hide,
      p_reason: reason.trim(),
    });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setAction(null);
    setReason("");
    await load();
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      !q ||
      (r.comment || "").toLowerCase().includes(q) ||
      (r.rater_name || "").toLowerCase().includes(q) ||
      (r.ratee_name || "").toLowerCase().includes(q) ||
      (r.project_title || "").toLowerCase().includes(q)
  );

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Reviews</h1>
      <p className="text-[13.5px] text-inksoft mb-6">
        Hiding a review removes its stars from the agent&apos;s rating. Restoring it adds them back.
      </p>

      <div className="mb-5">
        <label htmlFor="reviewSearch" className="text-[12px] text-inksoft block mb-1">Search</label>
        <input id="reviewSearch" name="reviewSearch" autoComplete="off" value={query}
          onChange={(e) => setQuery(e.target.value)} placeholder="Comment, name or project"
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper" />
      </div>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : shown.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">No reviews to show.</div>
      ) : (
        <div className="space-y-4">
          {shown.map((r) => {
            const picking = action && action.id === r.review_id;
            return (
              <div key={r.review_id} className={`border rounded-[6px] bg-surface p-5 ${r.hidden ? "border-red-500" : "border-line"}`}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="font-mono text-[16px] text-[var(--amber)]">{r.stars} stars</div>
                    <div className="text-[12.5px] text-inksoft mt-0.5">
                      {r.rater_name || "Someone"} rated {r.ratee_name || "someone"}{r.project_title ? " on \u201C" + r.project_title + "\u201D" : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11.5px] text-inksoft font-mono">{fmt(r.created_at)}</span>
                    {r.hidden && <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-red-500 text-red-500">Hidden</span>}
                  </div>
                </div>
                {r.comment && <p className="text-[13.5px] text-ink mt-3 break-words">{r.comment}</p>}
                {r.hidden && r.hidden_reason && <p className="text-[12.5px] text-red-500 mt-2 break-words">Reason: {r.hidden_reason}</p>}

                {!picking && (
                  <div className="mt-4">
                    <button type="button" onClick={() => { setAction({ id: r.review_id, hide: !r.hidden }); setReason(""); setError(""); }}
                      className={`btn-press text-[12.5px] px-3 py-1.5 rounded-[4px] ${r.hidden ? "border border-line text-ink" : "bg-red-600 text-white hover:bg-red-700 font-medium"}`}>
                      {r.hidden ? "Restore review" : "Hide review"}
                    </button>
                  </div>
                )}

                {picking && (
                  <div className="mt-4 border border-line rounded-[4px] p-4 bg-paperdim/50 space-y-3">
                    <div className="text-[13.5px] text-ink font-medium">{action.hide ? "Hide this review?" : "Restore this review?"}</div>
                    {action.hide && (
                      <div>
                        <label htmlFor={"rvreason-" + r.review_id} className="text-[12px] text-inksoft block mb-1">Reason (required)</label>
                        <textarea id={"rvreason-" + r.review_id} name="reviewReason" value={reason}
                          onChange={(e) => setReason(e.target.value.slice(0, 500))} rows={2}
                          className="w-full px-3 py-2 rounded-[4px] border border-line text-[13px] text-ink resize-none bg-paper" />
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || (action.hide && reason.trim().length < 5)} onClick={confirmAction}
                        className={`btn-press text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40 ${action.hide ? "bg-red-600 text-white hover:bg-red-700" : "bg-ink text-paper hover:bg-accent"}`}>
                        {busy ? "Saving\u2026" : "Confirm"}
                      </button>
                      <button type="button" disabled={busy} onClick={() => { setAction(null); setReason(""); }}
                        className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px]">
                        Back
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