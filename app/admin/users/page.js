"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import { money } from "../../../components/ui";

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "";
const DEAL_TONE = {
  completed: "border-accent text-accent",
  accepted: "border-accent text-accent",
  cancelled: "border-red-500 text-red-500",
  disputed: "border-[var(--amber)] text-[var(--amber)]",
  awaiting_payment: "border-[var(--amber)] text-[var(--amber)]",
};

export default function AdminUsersPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [details, setDetails] = useState({});
  const [action, setAction] = useState(null); // { id, kind: "suspend" | "restore" | "delete", name, email, code }
  const [reason, setReason] = useState("");
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  async function search(q) {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_search_users", { p_query: q });
    if (rpcError) {
      console.warn("admin_search_users RPC warning:", rpcError);
      let queryBuilder = supabase
        .from("profiles")
        .select("id, display_name, agent_code, avatar_url, bio, created_at, available_for_work");
      if (q && q.trim()) {
        queryBuilder = queryBuilder.or(`display_name.ilike.%${q.trim()}%,agent_code.ilike.%${q.trim()}%`);
      }
      const { data: profiles } = await queryBuilder.limit(100);
      setRows(profiles || []);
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
      if (ok) {
        const initial = new URLSearchParams(window.location.search).get("q") || "";
        setQuery(initial);
        search(initial);
      }
    });
  }, []);

  async function toggleDetails(id) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!details[id]) {
      const { data, error: rpcError } = await supabase.rpc("admin_user_detail", { p_user: id });
      setDetails((cur) => ({ ...cur, [id]: rpcError ? { error: rpcError.message } : data }));
    }
  }

  async function confirmAction() {
    if (!action || busy) return;
    if (action.kind === "suspend" && reason.trim().length < 10) return;
    if (action.kind === "delete" && deleteConfirmText.trim().toUpperCase() !== "DELETE") return;

    setBusy(true);
    setError("");

    if (action.kind === "delete") {
      try {
        const { error: rpcError } = await supabase.rpc("admin_delete_user", { p_user_id: action.id });
        if (rpcError) {
          console.warn("admin_delete_user RPC fallback:", rpcError);
          const { error: delErr } = await supabase.from("profiles").delete().eq("id", action.id);
          if (delErr) {
            if (delErr.message?.includes("permission denied") || rpcError.message?.includes("function") || rpcError.code === "PGRST202") {
              throw new Error("Database deletion procedure not installed yet. Please run the SQL script in your Supabase SQL Editor (see supabase/admin-delete-user.sql).");
            }
            throw delErr;
          }
        }
        setRows((prev) => prev.filter((u) => u.person_id !== action.id));
        setAction(null);
        setDeleteConfirmText("");
      } catch (err) {
        setError("Failed to delete user account: " + (err.message || "Unknown error"));
      } finally {
        setBusy(false);
      }
      return;
    }

    const { error: rpcError } =
      action.kind === "suspend"
        ? await supabase.rpc("admin_suspend_user", { p_user: action.id, p_reason: reason.trim() })
        : await supabase.rpc("admin_restore_user", { p_user: action.id });
    setBusy(false);
    if (rpcError) {
      setError(rpcError.message);
      return;
    }
    setAction(null);
    setReason("");
    await search(query);
  }

  if (allowed === undefined) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">Checking access&hellip;</div>;
  }
  if (!allowed) {
    return <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">You don&apos;t have access to this page.</div>;
  }

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Users</h1>
      <p className="text-[13.5px] text-inksoft mb-6">
        Search by name, email or agent code. Admins can manage accounts, suspend/restore access, or permanently delete accounts and their data.
      </p>

      <form onSubmit={(e) => { e.preventDefault(); search(query); }} className="flex gap-2 mb-6">
        <div className="flex-1">
          <label htmlFor="userSearch" className="text-[12px] text-inksoft block mb-1">Search</label>
          <input id="userSearch" name="userSearch" autoComplete="off" value={query}
            onChange={(e) => setQuery(e.target.value)} placeholder="Name, email or agent code"
            className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper" />
        </div>
        <button type="submit" className="btn-press self-end h-10 bg-ink text-paper hover:bg-accent text-[13px] font-medium px-5 rounded-[4px]">
          Search
        </button>
      </form>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : rows.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">No users found.</div>
      ) : (
        <div className="space-y-4">
          {rows.map((r) => {
            const suspended = !!r.suspended_at;
            const detail = details[r.person_id];
            const picking = action && action.id === r.person_id;
            const avg = Number(r.rating_count) ? (Number(r.rating_sum) / Number(r.rating_count)).toFixed(1) : "New";
            return (
              <div key={r.person_id} className={`border rounded-[6px] bg-surface p-5 ${suspended ? "border-red-500" : "border-line"}`}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-[16px] text-ink break-words">{r.display_name || "Unknown"}</div>
                    <div className="text-[12px] text-inksoft font-mono break-all">{r.email || "no email"} &middot; {r.agent_code || "no agent code"}</div>
                    <div className="text-[11.5px] text-inksoft mt-0.5">Joined {fmtDate(r.joined_at)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft">{r.mode || "client"}</span>
                    {suspended && <span className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-red-500 text-red-500">Suspended</span>}
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 pt-4 border-t border-line">
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Rating</div>
                    <div className="text-[14px] font-mono text-ink">{avg}{Number(r.rating_count) ? " (" + r.rating_count + ")" : ""}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Completed</div>
                    <div className="text-[14px] font-mono text-ink">{r.completed_count}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Deals as client</div>
                    <div className="text-[14px] font-mono text-ink">{r.deals_as_client}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Deals as agent</div>
                    <div className="text-[14px] font-mono text-ink">{r.deals_as_agent}</div>
                  </div>
                </div>

                {suspended && r.suspended_reason && (
                  <p className="text-[12.5px] text-red-500 mt-3 break-words">Reason: {r.suspended_reason}</p>
                )}

                <div className="flex items-center gap-4 mt-4 flex-wrap">
                  <button type="button" onClick={() => toggleDetails(r.person_id)} className="text-[12.5px] text-accent hover:underline">
                    {openId === r.person_id ? "Hide details" : "Show details"}
                  </button>
                  {!picking && (
                    <div className="flex items-center gap-2">
                      {suspended ? (
                        <button type="button" onClick={() => { setAction({ id: r.person_id, kind: "restore" }); setReason(""); setError(""); }}
                          className="btn-press border border-line text-ink text-[12.5px] px-3 py-1.5 rounded-[4px]">
                          Restore account
                        </button>
                      ) : (
                        <button type="button" onClick={() => { setAction({ id: r.person_id, kind: "suspend" }); setReason(""); setError(""); }}
                          className="btn-press bg-amber-600/90 text-white hover:bg-amber-600 text-[12.5px] font-medium px-3 py-1.5 rounded-[4px]">
                          Suspend account
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAction({ id: r.person_id, kind: "delete", name: r.display_name, email: r.email, code: r.agent_code });
                          setDeleteConfirmText("");
                          setError("");
                        }}
                        className="btn-press border border-red-500/40 text-red-500 hover:bg-red-600 hover:text-white hover:border-red-600 text-[12.5px] font-medium px-3 py-1.5 rounded-[4px] transition-colors"
                      >
                        Delete account
                      </button>
                    </div>
                  )}
                </div>

                {openId === r.person_id && (
                  <div className="mt-4 border border-line rounded-[4px] bg-paperdim/50 p-4 space-y-4">
                    {!detail && <p className="text-[12.5px] text-inksoft">Loading&hellip;</p>}
                    {detail?.error && <p className="text-[12.5px] text-red-500">{detail.error}</p>}
                    {detail && !detail.error && (
                      <>
                        <div className="flex flex-wrap gap-8">
                          <div>
                            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Earned</div>
                            <div className="text-[14px] font-mono text-ink">{money(Number(detail.earned || 0))}</div>
                          </div>
                          <div>
                            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Balance</div>
                            <div className="text-[14px] font-mono text-ink">{money(Number(detail.balance || 0))}</div>
                          </div>
                          <div>
                            <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Reports against</div>
                            <div className={`text-[14px] font-mono ${Number(detail.reports_against) > 0 ? "text-[var(--amber)]" : "text-ink"}`}>{detail.reports_against}</div>
                          </div>
                        </div>

                        <div>
                          <div className="text-[12px] font-medium text-ink mb-2">Recent deals</div>
                          {(detail.deals || []).length === 0 ? (
                            <p className="text-[12.5px] text-inksoft">No deals.</p>
                          ) : (
                            <div className="space-y-2">
                              {detail.deals.map((d) => (
                                <div key={d.id} className="flex items-center justify-between gap-3 flex-wrap text-[12.5px]">
                                  <span className="text-ink break-words">{d.project_title || "Project"} <span className="text-inksoft">({d.role})</span></span>
                                  <span className="flex items-center gap-2">
                                    <span className="font-mono text-ink">{money(Number(d.amount))}</span>
                                    <span className={`text-[10.5px] px-2 py-0.5 rounded-full border ${DEAL_TONE[d.status] || "border-line text-inksoft"}`}>{d.status}</span>
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="text-[12px] font-medium text-ink mb-2">Reviews received</div>
                          {(detail.reviews || []).length === 0 ? (
                            <p className="text-[12.5px] text-inksoft">No reviews.</p>
                          ) : (
                            <div className="space-y-2">
                              {detail.reviews.map((rv) => (
                                <div key={rv.id} className="text-[12.5px]">
                                  <span className="font-mono text-[var(--amber)]">{rv.stars} stars</span>
                                  <span className="text-inksoft"> from {rv.rater_name || "someone"}{rv.hidden ? " (hidden)" : ""}</span>
                                  {rv.comment && <div className="text-ink break-words">{rv.comment}</div>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {picking && (
                  <div className="mt-4 border border-line rounded-[4px] p-4 bg-paperdim/50 space-y-3">
                    <div className="text-[13.5px] text-ink font-medium">
                      {action.kind === "delete"
                        ? "Permanently delete this account?"
                        : action.kind === "suspend"
                        ? "Suspend this account?"
                        : "Restore this account?"}
                    </div>

                    {action.kind === "delete" ? (
                      <>
                        <p className="text-[12.5px] text-red-400 leading-relaxed">
                          This will permanently delete the profile, all posted projects, offers, deals, files, and Supabase auth access for <strong className="text-ink">{action.name || "this user"}</strong> ({action.email || action.code || "no email"}). This action <strong>cannot be undone</strong>.
                        </p>
                        <div>
                          <label htmlFor={"del-" + r.person_id} className="text-[12px] text-inksoft block mb-1">
                            Type <span className="font-mono font-bold text-red-500">DELETE</span> to confirm:
                          </label>
                          <input
                            id={"del-" + r.person_id}
                            type="text"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            placeholder="DELETE"
                            className="w-full h-9 px-3 rounded-[4px] border border-red-500/40 text-[13px] text-ink bg-paper font-mono focus:outline-none focus:border-red-500"
                          />
                        </div>
                      </>
                    ) : action.kind === "suspend" ? (
                      <>
                        <p className="text-[12.5px] text-inksoft">
                          They can&apos;t post, offer, message or pay, and their open projects are hidden. They are told the reason below.
                        </p>
                        <div>
                          <label htmlFor={"susp-" + r.person_id} className="text-[12px] text-inksoft block mb-1">Reason (required, at least 10 characters)</label>
                          <textarea id={"susp-" + r.person_id} name="suspendReason" value={reason}
                            onChange={(e) => setReason(e.target.value.slice(0, 500))} rows={2}
                            className="w-full px-3 py-2 rounded-[4px] border border-line text-[13px] text-ink resize-none bg-paper" />
                        </div>
                      </>
                    ) : (
                      <p className="text-[12.5px] text-inksoft">Their projects that were hidden by the suspension come back, and they are notified.</p>
                    )}

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={confirmAction}
                        disabled={
                          busy ||
                          (action.kind === "suspend" && reason.trim().length < 10) ||
                          (action.kind === "delete" && deleteConfirmText.trim().toUpperCase() !== "DELETE")
                        }
                        className={`btn-press text-[13px] font-medium px-4 py-2 rounded-[4px] disabled:opacity-40 ${
                          action.kind === "delete"
                            ? "bg-red-600 hover:bg-red-700 text-white font-bold"
                            : action.kind === "suspend"
                            ? "bg-red-600 text-white hover:bg-red-700"
                            : "bg-ink text-paper hover:bg-accent"
                        }`}
                      >
                        {busy ? "Processing\u2026" : action.kind === "delete" ? "Permanently Delete" : "Confirm"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => { setAction(null); setReason(""); setDeleteConfirmText(""); }}
                        className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[4px]"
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
