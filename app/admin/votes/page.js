"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import AdminTabs from "../../../components/AdminTabs";

const SUBTABS = [
  { id: "suspicious", label: "Suspicious activity" },
  { id: "inspect", label: "Inspect piece votes" },
  { id: "disqualified", label: "Disqualifications" },
];

const PATTERN_LABELS = {
  new_account_cluster: "Cluster from new accounts (<7d old)",
  concentrated_votes: "Concentrated votes (>60% from <=3 accounts)",
  vote_burst: "Vote burst (5+ votes in 1 hour)",
};

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");

export default function AdminVotesPage() {
  const supabase = createClient();
  const router = useRouter();

  const [allowed, setAllowed] = useState(undefined);
  const [subtab, setSubtab] = useState("suspicious");

  // Suspicious list
  const [suspicious, setSuspicious] = useState([]);
  const [loadingSuspicious, setLoadingSuspicious] = useState(true);

  // Inspect piece vote history
  const [inspectItemId, setInspectItemId] = useState("");
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [inspectedOwner, setInspectedOwner] = useState(null);

  // Active disqualifications
  const [disqualifications, setDisqualifications] = useState([]);
  const [loadingDq, setLoadingDq] = useState(false);

  // Modal / action state
  // action = { kind: "void_vote" | "disqualify" | "reinstate", targetId, type, name, voteId }
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      const ok = await checkIsAdmin(supabase);
      setAllowed(ok);
      if (ok) {
        loadSuspicious();
        loadDisqualifications();
      }
    });
  }, []);

  async function loadSuspicious() {
    setLoadingSuspicious(true);
    setError("");
    const { data, error: err } = await supabase.rpc("admin_get_suspicious_votes");
    if (err) {
      console.error("admin_get_suspicious_votes error:", err);
      setError(err.message || "Failed to load suspicious votes");
    } else {
      setSuspicious(data || []);
    }
    setLoadingSuspicious(false);
  }

  async function loadHistory(itemId) {
    if (!itemId) return;
    setLoadingHistory(true);
    setError("");
    const { data, error: err } = await supabase.rpc("admin_get_vote_history", {
      p_item_id: itemId,
    });
    if (err) {
      console.error("admin_get_vote_history error:", err);
      setError(err.message || "Failed to load vote history");
      setHistory([]);
    } else {
      setHistory(data || []);
    }

    // Also get item and owner info
    const { data: itemData } = await supabase
      .from("portfolio_items")
      .select("id, title, profile_id")
      .eq("id", itemId)
      .maybeSingle();

    if (itemData) {
      let ownerName = "Architect";
      let ownerCode = null;
      if (itemData.profile_id) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("display_name, agent_code")
          .eq("id", itemData.profile_id)
          .maybeSingle();
        if (prof) {
          ownerName = prof.display_name;
          ownerCode = prof.agent_code;
        }
      }

      setInspectedOwner({
        itemId: itemData.id,
        itemTitle: itemData.title,
        ownerId: itemData.profile_id,
        ownerName,
        ownerCode,
      });
    }

    setLoadingHistory(false);
  }

  async function loadDisqualifications() {
    setLoadingDq(true);
    const { data, error: err } = await supabase
      .from("showcase_disqualifications")
      .select("*, admin:profiles!showcase_disqualifications_by_admin_fkey(display_name)")
      .eq("active", true)
      .order("created_at", { ascending: false });

    if (!err) {
      setDisqualifications(data || []);
    }
    setLoadingDq(false);
  }

  function handleInspect(itemId) {
    setInspectItemId(itemId);
    setSubtab("inspect");
    loadHistory(itemId);
  }

  async function handleConfirmAction() {
    if (!action || busy) return;
    if (reason.trim().length < 4) {
      setError("Please provide a reason (at least 4 characters).");
      return;
    }

    setBusy(true);
    setError("");

    try {
      if (action.kind === "void_vote") {
        const { error: err } = await supabase.rpc("admin_void_vote", {
          p_vote_id: action.voteId,
          p_reason: reason.trim(),
        });
        if (err) throw err;
        // Refresh history
        if (inspectItemId) loadHistory(inspectItemId);
      } else if (action.kind === "disqualify") {
        const { error: err } = await supabase.rpc("admin_disqualify", {
          p_target_id: action.targetId,
          p_type: action.type,
          p_reason: reason.trim(),
        });
        if (err) throw err;
        loadDisqualifications();
        loadSuspicious();
      } else if (action.kind === "reinstate") {
        const { error: err } = await supabase.rpc("admin_reinstate", {
          p_target_id: action.targetId,
          p_type: action.type,
          p_reason: reason.trim(),
        });
        if (err) throw err;
        loadDisqualifications();
      }

      setAction(null);
      setReason("");
    } catch (e) {
      console.error("Admin action failed:", e);
      setError(e.message || "Action failed");
    } finally {
      setBusy(false);
    }
  }

  if (allowed === undefined) {
    return (
      <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 text-inksoft text-[14px]">
        Checking permissions…
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="max-w-5xl mx-auto px-5 md:px-8 py-16 text-inksoft text-[14px]">
        Access denied.
      </div>
    );
  }

  return (
    <div className="w-full pb-20">
      <AdminTabs />

      <main className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-5">
          <div>
            <h1 className="font-display font-extrabold text-[24px] text-ink">
              Vote Review & Anti-Abuse
            </h1>
            <p className="text-[13px] text-inksoft mt-1">
              Monitor suspicious voting behavior, audit vote histories, void votes, and disqualify abusive entries.
            </p>
          </div>

          {/* Subtab selection */}
          <div className="flex gap-1.5 p-1 rounded-[10px] bg-paperdim border border-line self-start">
            {SUBTABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setSubtab(t.id)}
                className={`text-[12.5px] font-medium px-3 py-1.5 rounded-[7px] transition-colors ${
                  subtab === t.id
                    ? "bg-surface text-ink font-semibold shadow-sm border border-line"
                    : "text-inksoft hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-[8px] bg-red-500/10 border border-red-500/30 text-red-500 text-[13px]">
            {error}
          </div>
        )}

        {/* ── SUBTAB 1: SUSPICIOUS ACTIVITY ── */}
        {subtab === "suspicious" && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-[17px] text-ink">
                Detected Flag Patterns
              </h2>
              <button
                onClick={loadSuspicious}
                className="text-[12.5px] text-accent hover:underline font-medium"
              >
                Refresh
              </button>
            </div>

            {loadingSuspicious ? (
              <div className="py-12 text-center text-inksoft text-[13.5px]">
                Scanning vote patterns…
              </div>
            ) : suspicious.length === 0 ? (
              <div className="border border-dashed border-line rounded-[12px] py-14 text-center text-inksoft bg-surface/50">
                <span className="text-[24px] block mb-2">🛡️</span>
                <p className="text-[14px] font-medium text-ink">No suspicious voting patterns detected</p>
                <p className="text-[12.5px] text-inksoft mt-1">
                  Clusters, bursts, and abnormal vote concentrations will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="border border-line rounded-[12px] bg-surface overflow-hidden divide-y divide-line">
                {suspicious.map((s, idx) => (
                  <div key={idx} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-paperdim/40 transition-colors">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-red-500/10 border border-red-500/30 text-red-500 uppercase tracking-wide">
                          {PATTERN_LABELS[s.pattern] || s.pattern}
                        </span>
                        <span className="font-mono text-[12px] text-ink font-semibold">
                          {s.vote_count} votes flagged
                        </span>
                      </div>
                      <p className="text-[13px] text-ink">
                        Owner: <span className="font-semibold">{s.owner_name}</span>{" "}
                        <span className="text-inksoft font-mono text-[11.5px]">({s.owner_id})</span>
                      </p>
                      <p className="text-[12px] text-inksoft font-mono truncate">
                        Item ID: {s.item_id}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleInspect(s.item_id)}
                        className="btn-press border border-line bg-paper text-ink hover:border-accent text-[12.5px] font-medium px-3 py-1.5 rounded-[8px] transition-colors"
                      >
                        Inspect Votes
                      </button>
                      <button
                        onClick={() =>
                          setAction({
                            kind: "disqualify",
                            type: "item",
                            targetId: s.item_id,
                            name: `Piece (${s.item_id})`,
                          })
                        }
                        className="btn-press border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500/20 text-[12.5px] font-medium px-3 py-1.5 rounded-[8px] transition-colors"
                      >
                        Disqualify Piece
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* ── SUBTAB 2: INSPECT PIECE VOTES ── */}
        {subtab === "inspect" && (
          <section className="space-y-5">
            {/* Search / Target Input */}
            <div className="p-4 rounded-[12px] bg-surface border border-line flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                placeholder="Enter Portfolio Item ID (UUID)…"
                value={inspectItemId}
                onChange={(e) => setInspectItemId(e.target.value.trim())}
                className="flex-1 h-10 px-3 rounded-[8px] border border-line text-[13px] text-ink bg-paper focus:outline-none focus:border-accent font-mono"
              />
              <button
                onClick={() => loadHistory(inspectItemId)}
                disabled={loadingHistory || !inspectItemId}
                className="btn-press bg-ink text-paper hover:bg-accent text-[13px] font-medium px-5 h-10 rounded-[8px] transition-colors disabled:opacity-40"
              >
                {loadingHistory ? "Loading…" : "Inspect"}
              </button>
            </div>

            {/* Inspected piece & owner header */}
            {inspectedOwner && (
              <div className="p-4 rounded-[12px] bg-paperdim border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display font-bold text-[16px] text-ink">
                    {inspectedOwner.itemTitle}
                  </h3>
                  <p className="text-[12.5px] text-inksoft mt-0.5">
                    Owner: <span className="text-ink font-medium">{inspectedOwner.ownerName}</span> ({inspectedOwner.ownerCode})
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() =>
                      setAction({
                        kind: "disqualify",
                        type: "item",
                        targetId: inspectedOwner.itemId,
                        name: inspectedOwner.itemTitle,
                      })
                    }
                    className="btn-press text-[12px] font-medium px-3 py-1.5 rounded-[8px] border border-red-500/30 text-red-500 bg-red-500/10 hover:bg-red-500/20"
                  >
                    Disqualify Piece
                  </button>
                  <button
                    onClick={() =>
                      setAction({
                        kind: "disqualify",
                        type: "owner",
                        targetId: inspectedOwner.ownerId,
                        name: inspectedOwner.ownerName,
                      })
                    }
                    className="btn-press text-[12px] font-medium px-3 py-1.5 rounded-[8px] border border-red-500/30 text-red-500 bg-red-500/10 hover:bg-red-500/20"
                  >
                    Disqualify Owner
                  </button>
                </div>
              </div>
            )}

            {/* Vote History Table */}
            {loadingHistory ? (
              <div className="py-12 text-center text-inksoft text-[13.5px]">
                Loading vote records…
              </div>
            ) : history.length === 0 ? (
              <div className="border border-dashed border-line rounded-[12px] py-14 text-center text-inksoft bg-surface/50">
                <p className="text-[13.5px]">
                  {inspectItemId ? "No votes recorded for this piece." : "Enter a Portfolio Item ID to view its vote log."}
                </p>
              </div>
            ) : (
              <div className="border border-line rounded-[12px] bg-surface overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="bg-paperdim border-b border-line text-inksoft font-mono uppercase text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Voter</th>
                      <th className="py-3 px-4">Weight</th>
                      <th className="py-3 px-4">Month</th>
                      <th className="py-3 px-4">Cast At</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {history.map((v) => (
                      <tr key={v.vote_id} className={`hover:bg-paperdim/30 ${v.voided ? "opacity-60 bg-red-500/[0.02]" : ""}`}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-ink">{v.voter_name}</div>
                          <div className="text-[11px] font-mono text-inksoft">{v.voter_code || v.voter_id}</div>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold">
                          {v.weight === 5 ? (
                            <span className="text-accent font-bold">5 (Jury)</span>
                          ) : (
                            v.weight
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono">{v.month_key}</td>
                        <td className="py-3 px-4 text-inksoft">{fmt(v.cast_at)}</td>
                        <td className="py-3 px-4">
                          {v.voided ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-red-500/10 text-red-500 border border-red-500/20" title={v.void_reason}>
                              Voided: {v.void_reason}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!v.voided && (
                            <button
                              onClick={() =>
                                setAction({
                                  kind: "void_vote",
                                  voteId: v.vote_id,
                                  name: `Vote by ${v.voter_name}`,
                                })
                              }
                              className="text-[12px] text-red-500 hover:underline font-medium"
                            >
                              Void Vote
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ── SUBTAB 3: DISQUALIFICATIONS ── */}
        {subtab === "disqualified" && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-[17px] text-ink">
                Active Disqualifications
              </h2>
              <button
                onClick={loadDisqualifications}
                className="text-[12.5px] text-accent hover:underline font-medium"
              >
                Refresh
              </button>
            </div>

            {loadingDq ? (
              <div className="py-12 text-center text-inksoft text-[13.5px]">
                Loading disqualifications…
              </div>
            ) : disqualifications.length === 0 ? (
              <div className="border border-dashed border-line rounded-[12px] py-14 text-center text-inksoft bg-surface/50">
                <p className="text-[13.5px]">No active disqualifications.</p>
              </div>
            ) : (
              <div className="border border-line rounded-[12px] bg-surface overflow-hidden divide-y divide-line">
                {disqualifications.map((dq) => (
                  <div key={dq.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-red-500/10 text-red-500 border border-red-500/20 uppercase">
                          {dq.dq_type}
                        </span>
                        <span className="font-mono text-[12px] text-ink font-semibold">
                          {dq.target_id}
                        </span>
                      </div>
                      <p className="text-[13px] text-ink font-medium">
                        Reason: <span className="text-inksoft font-normal">{dq.reason}</span>
                      </p>
                      <p className="text-[11.5px] text-inksoft">
                        Disqualified on {fmt(dq.created_at)}
                      </p>
                    </div>

                    <button
                      onClick={() =>
                        setAction({
                          kind: "reinstate",
                          type: dq.dq_type,
                          targetId: dq.target_id,
                          name: `${dq.dq_type}: ${dq.target_id}`,
                        })
                      }
                      className="btn-press border border-line bg-paper text-ink hover:border-emerald-500 hover:text-emerald-500 text-[12.5px] font-medium px-3.5 py-1.5 rounded-[8px] transition-colors shrink-0"
                    >
                      Reinstate
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {/* ── MODAL: ACTION CONFIRMATION ── */}
      {action && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-surface border border-line rounded-[14px] p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <h3 className="font-display font-bold text-[18px] text-ink">
                {action.kind === "void_vote" && "Void Vote"}
                {action.kind === "disqualify" && `Disqualify ${action.type}`}
                {action.kind === "reinstate" && `Reinstate ${action.type}`}
              </h3>
              <p className="text-[13px] text-inksoft mt-1">
                Target: <span className="font-medium text-ink">{action.name}</span>
              </p>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-inksoft uppercase tracking-wide mb-1.5">
                Reason for Audit Log (required)
              </label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this action is taken…"
                rows={3}
                className="w-full px-3 py-2 rounded-[8px] border border-line text-[13px] text-ink bg-paper focus:outline-none focus:border-accent resize-none"
              />
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setAction(null);
                  setReason("");
                  setError("");
                }}
                disabled={busy}
                className="btn-press border border-line text-ink text-[13px] px-4 py-2 rounded-[8px] hover:bg-paperdim transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                disabled={busy || reason.trim().length < 4}
                className={`btn-press text-white text-[13px] font-medium px-4 py-2 rounded-[8px] transition-colors disabled:opacity-40 ${
                  action.kind === "reinstate"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {busy ? "Processing…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
