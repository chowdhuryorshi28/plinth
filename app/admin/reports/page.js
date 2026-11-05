"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");
const TYPE_LABEL = { project: "Project", user: "User", review: "Review" };
const REASON_LABEL = {
  spam: "Spam",
  scam: "Scam or fraud",
  inappropriate: "Inappropriate content",
  harassment: "Harassment",
  other: "Something else",
};

export default function AdminReportsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("pending");
  const [action, setAction] = useState(null); // { id, kind: "hide" | "resolved" | "dismissed", row }
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_list_reports", { p_status: "all" });
    if (rpcError) {
      console.warn("admin_list_reports RPC warning:", rpcError);
      const { data: tableData } = await supabase
        .from("reports")
        .select("*")
        .order("created_at", { ascending: false });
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
    if (action.kind === "hide" && note.trim().length < 5) return;
    setBusy(true);
    setError("");

    if (action.kind === "hide") {
      const r = action.row;
      const res =
        r.target_type === "project"
          ? await supabase.rpc("admin_set_project_hidden", { p_project: r.target_id, p_hide: true, p_reason: note.trim() })
          : await supabase.rpc("admin_set_review_hidden", { p_review: r.target_id, p_hide: true, p_reason: note.trim() });
      if (res.error) {
        setBusy(false);
        setError(res.error.message);
        return;
      }
    }

    const { error: resolveError } = await supabase.rpc("admin_resolve_report", {
      p_report: action.id,
      p_action: action.kind === "dismissed" ? "dismissed" : "resolved",
      p_note: note.trim(),
    });
    setBusy(false);
    if (resolveError) {
      setError(resolveError.message);
      return;
    }
    setAction(null);
    setNote("");
    await load();
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  const pending = rows.filter((r) => r.report_status === "pending");
  const done = rows.filter((r) => r.report_status !== "pending");
  const shown = tab === "pending" ? pending : done;

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Reports</h1>
      <p className="text-[13.5px] text-inksoft mb-6">Problems that users have reported. Review each one, then act or dismiss it.</p>

      <div className="flex gap-2 mb-6">
        <button type="button" onClick={() => setTab("pending")}
          className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border ${tab === "pending" ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:text-ink"}`}>
          To review ({pending.length})
        </button>
        <button type="button" onClick={() => setTab("done")}
          className={`text-[13px] px-3.5 py-1.5 rounded-[4px] border ${tab === "done" ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:text-ink"}`}>
          Handled ({done.length})
        </button>
      </div>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : shown.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">
          {tab === "pending" ? "No reports waiting." : "Nothing handled yet."}
        </div>
      ) : (
        <div className="space-y-5">
          {shown.map((r) => {
            const picking = action && action.id === r.report_id;
            const canHide = (r.target_type === "project" || r.target_type === "review") && r.target_state !== "hidden";
            return (
              <div key={r.report_id} className="border border-line rounded-[6px] bg-surface p-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-accent text-accent">{TYPE_LABEL[r.target_type]}</span>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-[var(--amber)] text-[var(--amber)]">{REASON_LABEL[r.reason] || r.reason}</span>
                      {r.target_state && <span className="text-[11px] px-2 py-0.5 rounded-full border border-line text-inksoft">{r.target_state}</span>}
                    </div>
                    <h2 className="font-display font-bold text-[16px] text-ink mt-2 break-words">{r.target_label}</h2>
                    {r.target_owner && (
                      <p className="text-[12px] text-inksoft">{r.target_type === "review" ? "Written by" : "Posted by"} {r.target_owner}</p>
                    )}
                  </div>
                  <span className="text-[11.5px] text-inksoft font-mono">{fmt(r.created_at)}</span>
                </div>

                {r.target_preview && (
                  <p className="text-[13px] text-ink mt-3 break-words border-l-2 border-line pl-3">{r.target_preview}</p>
                )}
                <p className="text-[12.5px] text-inksoft mt-3">Reported by {r.reporter_name || "someone"}</p>
                {r.details && <p className="text-[13px] text-ink mt-1 break-words">&ldquo;{r.details}&rdquo;</p>}

                {r.report_status !== "pending" && (
                  <p className="text-[12.5px] text-inksoft mt-3">
                    {r.report_status === "resolved" ? "Resolved" : "Dismissed"} {fmt(r.resolved_at)}
                    {r.admin_note ? <span className="block text-ink mt-1 break-words">Note: {r.admin_note}</span> : null}
                  </p>
                )}

                {r.report_status === "pending" && !picking && (
                  <div className="flex items-center gap-2 mt-5 flex-wrap">
                    {canHide && (
                      <button type="button" onClick={() => { setAction({ id: r.report_id, kind: "hide", row: r }); setNote(""); setError(""); }}
                        className="btn-press bg-red-600 text-white hover:bg-red-700 text-[13px] font-medium px-4 py-2 rounded-[4px]">
                        {r.target_type === "project" ? "Hide project" : "Hide review"}
                      </button>
                    )}
                    {r.target_type === "user" && (
                  <Link href={"/admin/users?q=" + encodeURIComponent(r.target_label || "")} className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px]">
                        Open Users
                      </Link>
                    )}
                    <button type="button" onClick={() => { setAction({ id: r.report_id, kind: "resolved", row: r }); setNote(""); setError(""); }}
                      className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px]">
                      Mark resolved
                    </button>
                    <button type="button" onClick={() => { setAction({ id: r.report_id, kind: "dismissed", row: r }); setNote(""); setError(""); }}
                      className="btn-press border border-line text-inksoft text-[13px] px-4 py-2 rounded-[4px]">
                      Dismiss
                    </button>
                  </div>
                )}

                {picking && (
                  <div className="mt-5 border border-line rounded-[4px] p-4 bg-paperdim/50 space-y-3">
                    <div className="text-[13.5px] text-ink font-medium">
                      {action.kind === "hide" ? (r.target_type === "project" ? "Hide this project?" : "Hide this review?")
                        : action.kind === "resolved" ? "Mark this report as resolved?" : "Dismiss this report?"}
                    </div>
                    <p className="text-[12.5px] text-inksoft">
                      {action.kind === "hide"
                        ? "It disappears for other people, and the report is marked resolved. The reason below is shown to the owner of a project."
                        : "The person who reported it is told that it was reviewed."}
                    </p>
                    <div>
                      <label htmlFor={"rnote-" + r.report_id} className="text-[12px] text-inksoft block mb-1">
                        {action.kind === "hide" ? "Reason (required)" : "Note (optional)"}
                      </label>
                      <textarea id={"rnote-" + r.report_id} name="reportNote" value={note}
                        onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={2}
                        className="w-full px-3 py-2 rounded-[4px] border border-line text-[13px] text-ink resize-none bg-paper" />
                    </div>
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || (action.kind === "hide" && note.trim().length < 5)} onClick={confirmAction}
                        className={`btn-press text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40 ${action.kind === "hide" ? "bg-red-600 text-white hover:bg-red-700" : "bg-ink text-paper hover:bg-accent"}`}>
                        {busy ? "Saving\u2026" : "Confirm"}
                      </button>
                      <button type="button" disabled={busy} onClick={() => { setAction(null); setNote(""); }}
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