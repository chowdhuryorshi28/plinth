"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const fmt = (ts) => (ts ? new Date(ts).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "");

export default function AdminHiddenProjectsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [hideInput, setHideInput] = useState("");
  const [hideReason, setHideReason] = useState("");
  const [hidingQuick, setHidingQuick] = useState(false);

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_list_hidden_projects");
    if (rpcError) {
      console.warn("admin_list_hidden_projects RPC warning:", rpcError);
      const { data: tableData } = await supabase
        .from("projects")
        .select("id, title, status, created_at")
        .eq("status", "hidden");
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

  async function handleQuickHide(e) {
    e.preventDefault();
    const raw = hideInput.trim();
    if (!raw) return;
    const match = raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const targetId = match ? match[0] : raw;
    setHidingQuick(true);
    setError("");
    try {
      const { error: rpcErr } = await supabase.rpc("admin_set_project_hidden", {
        p_project: targetId,
        p_hide: true,
        p_reason: hideReason.trim() || "Hidden by admin from admin panel",
      });
      if (rpcErr) {
        console.warn("admin_set_project_hidden RPC fallback:", rpcErr);
        const { error: updErr } = await supabase.from("projects").update({ status: "hidden" }).eq("id", targetId);
        if (updErr) throw updErr;
      }
      setHideInput("");
      setHideReason("");
      await load();
    } catch (err) {
      setError("Failed to hide project: " + (err.message || "Unknown error"));
    } finally {
      setHidingQuick(false);
    }
  }

  async function restore(r) {
    if (busyId) return;
    if (!window.confirm("Make \u201C" + (r.title || "this project") + "\u201D visible again?")) return;
    setBusyId(r.project_id || r.id);
    setError("");
    const targetId = r.project_id || r.id;
    const { error: rpcError } = await supabase.rpc("admin_set_project_hidden", {
      p_project: targetId,
      p_hide: false,
      p_reason: "",
    });
    if (rpcError) {
      console.warn("admin_set_project_hidden RPC fallback:", rpcError);
      await supabase.from("projects").update({ status: "open" }).eq("id", targetId);
    }
    setBusyId("");
    await load();
  }

  async function deletePermanently(r) {
    if (busyId) return;
    const targetId = r.project_id || r.id;
    if (!window.confirm("Admin: Permanently delete \u201C" + (r.title || "this project") + "\u201D? This will remove all associated proposals, messages, and data. Cannot be undone.")) return;
    setBusyId(targetId);
    setError("");
    const { error: rpcError } = await supabase.rpc("admin_delete_project", {
      p_project_id: targetId,
    });
    setBusyId("");
    if (rpcError) {
      console.warn("admin_delete_project RPC fallback:", rpcError);
      const { error: delError } = await supabase.from("projects").delete().eq("id", targetId);
      if (delError) {
        setError(delError.message);
        return;
      }
    }
    await load();
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Hidden projects</h1>
      <p className="text-[13.5px] text-inksoft mb-6">
        Projects that are hidden from the public feed, either by a moderation decision or because their owner is suspended. Admins can hide any post, unhide it, or delete it permanently.
      </p>

      {/* Quick Hide Tool */}
      <div className="border border-line rounded-[8px] bg-surface p-5 mb-8 space-y-3">
        <h2 className="font-display font-bold text-[15px] text-ink flex items-center gap-2">
          <span>🛡️ Hide any post from public feed</span>
        </h2>
        <p className="text-[12.5px] text-inksoft">
          Paste a project ID or project link to immediately hide it from other users and the public feed.
        </p>
        <form onSubmit={handleQuickHide} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={hideInput}
            onChange={(e) => setHideInput(e.target.value)}
            placeholder="Project ID (UUID) or /projects/... link"
            className="flex-1 h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink bg-paper font-mono"
            required
          />
          <input
            type="text"
            value={hideReason}
            onChange={(e) => setHideReason(e.target.value)}
            placeholder="Reason (optional)"
            className="sm:w-64 h-10 px-3 rounded-[4px] border border-line text-[13px] text-ink bg-paper"
          />
          <button
            type="submit"
            disabled={hidingQuick || !hideInput.trim()}
            className="btn-press h-10 bg-amber-600 hover:bg-amber-700 text-white text-[13px] font-semibold px-4 rounded-[4px] disabled:opacity-40 whitespace-nowrap"
          >
            {hidingQuick ? "Hiding…" : "Hide post"}
          </button>
        </form>
      </div>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : rows.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">No hidden projects.</div>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => {
            const rowId = r.project_id || r.id;
            return (
              <div key={rowId} className="border border-line rounded-[6px] bg-surface p-5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-[16px] text-ink break-words">{r.title || "Project"}</div>
                    <div className="text-[12.5px] text-inksoft mt-0.5">
                      Posted by {r.owner_name || "someone"} &middot; {fmt(r.posted_at || r.created_at)} &middot; status {r.project_status || r.status || "hidden"}
                    </div>
                  </div>
                  <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${r.hidden_kind === "moderation" ? "border-red-500 text-red-500" : "border-[var(--amber)] text-[var(--amber)]"}`}>
                    {r.hidden_kind === "moderation" ? "Removed by moderation" : "Hidden"}
                  </span>
                </div>
                {r.hidden_reason && <p className="text-[13px] text-ink mt-3 break-words">Reason: {r.hidden_reason}</p>}
                {r.owner_suspended && (
                  <p className="text-[12.5px] text-[var(--amber)] mt-3">The owner&apos;s account is suspended. Restore the account first.</p>
                )}
                <div className="mt-4 flex items-center gap-2">
                  <button type="button" disabled={busyId === rowId || r.owner_suspended} onClick={() => restore(r)}
                    className="btn-press bg-ink text-paper hover:bg-accent text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40">
                    {busyId === rowId ? "Saving\u2026" : "Restore project"}
                  </button>
                  <button type="button" disabled={busyId === rowId} onClick={() => deletePermanently(r)}
                    className="btn-press bg-red-600 hover:bg-red-700 text-white text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40 transition-colors">
                    Delete permanently
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
