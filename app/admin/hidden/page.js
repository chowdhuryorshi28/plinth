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

  async function restore(r) {
    if (busyId) return;
    if (!window.confirm("Make \u201C" + (r.title || "this project") + "\u201D visible again?")) return;
    setBusyId(r.project_id);
    setError("");
    const { error: rpcError } = await supabase.rpc("admin_set_project_hidden", {
      p_project: r.project_id,
      p_hide: false,
      p_reason: "",
    });
    setBusyId("");
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    await load();
  }

  async function deletePermanently(r) {
    if (busyId) return;
    if (!window.confirm("Admin: Permanently delete \u201C" + (r.title || "this project") + "\u201D? This will remove all associated proposals, messages, and data. Cannot be undone.")) return;
    setBusyId(r.project_id);
    setError("");
    const { error: rpcError } = await supabase.rpc("admin_delete_project", {
      p_project_id: r.project_id,
    });
    setBusyId("");
    if (rpcError) {
      console.warn("admin_delete_project RPC fallback:", rpcError);
      const { error: delError } = await supabase.from("projects").delete().eq("id", r.project_id);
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
        Projects that are hidden from other people, either by a moderation decision or because their owner is suspended.
      </p>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : rows.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">No hidden projects.</div>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => (
            <div key={r.project_id} className="border border-line rounded-[6px] bg-surface p-5">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <div className="font-display font-bold text-[16px] text-ink break-words">{r.title || "Project"}</div>
                  <div className="text-[12.5px] text-inksoft mt-0.5">
                    Posted by {r.owner_name || "someone"} &middot; {fmt(r.posted_at)} &middot; status {r.project_status || "open"}
                  </div>
                </div>
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${r.hidden_kind === "moderation" ? "border-red-500 text-red-500" : "border-[var(--amber)] text-[var(--amber)]"}`}>
                  {r.hidden_kind === "moderation" ? "Removed by moderation" : "Hidden by suspension"}
                </span>
              </div>
              {r.hidden_reason && <p className="text-[13px] text-ink mt-3 break-words">Reason: {r.hidden_reason}</p>}
              {r.owner_suspended && (
                <p className="text-[12.5px] text-[var(--amber)] mt-3">The owner&apos;s account is suspended. Restore the account first.</p>
              )}
              <div className="mt-4 flex items-center gap-2">
                <button type="button" disabled={busyId === r.project_id || r.owner_suspended} onClick={() => restore(r)}
                  className="btn-press bg-ink text-paper hover:bg-accent text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40">
                  {busyId === r.project_id ? "Saving\u2026" : "Restore project"}
                </button>
                <button type="button" disabled={busyId === r.project_id} onClick={() => deletePermanently(r)}
                  className="btn-press bg-red-600 hover:bg-red-700 text-white text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40 transition-colors">
                  Delete permanently
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}