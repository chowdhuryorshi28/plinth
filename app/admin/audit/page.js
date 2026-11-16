"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const LABEL = {
  payment_approved: "Payment approved",
  payment_rejected: "Payment rejected",
  withdrawal_paid: "Withdrawal paid",
  withdrawal_rejected: "Withdrawal rejected",
  dispute_resolved: "Dispute resolved",
  user_suspended: "User suspended",
  user_restored: "User restored",
  project_hidden: "Project hidden",
  project_restored: "Project restored",
  review_hidden: "Review hidden",
  review_restored: "Review restored",
  report_resolved: "Report resolved",
  report_dismissed: "Report dismissed",
  announcement_sent: "Announcement sent",
  vote_voided: "Vote voided",
  showcase_disqualified: "Showcase disqualified",
  showcase_reinstated: "Showcase reinstated",
};
const TONE = {
  payment_approved: "border-accent text-accent",
  withdrawal_paid: "border-accent text-accent",
  payment_rejected: "border-red-500 text-red-500",
  withdrawal_rejected: "border-red-500 text-red-500",
  dispute_resolved: "border-[var(--amber)] text-[var(--amber)]",
  user_suspended: "border-red-500 text-red-500",
  project_hidden: "border-red-500 text-red-500",
  review_hidden: "border-red-500 text-red-500",
  user_restored: "border-accent text-accent",
  project_restored: "border-accent text-accent",
  review_restored: "border-accent text-accent",
  vote_voided: "border-red-500 text-red-500",
  showcase_disqualified: "border-red-500 text-red-500",
  showcase_reinstated: "border-accent text-accent",
};

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");

export default function AdminAuditPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_list_audit", { p_limit: 300 });
    if (rpcError) {
      console.warn("admin_list_audit RPC warning:", rpcError);
      const { data: tableData } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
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
      (r.admin_name || "").toLowerCase().includes(q) ||
      (r.details || "").toLowerCase().includes(q) ||
      (LABEL[r.action] || r.action || "").toLowerCase().includes(q)
  );

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Audit log</h1>
      <p className="text-[13.5px] text-inksoft mb-6">
        Every payment, payout and dispute decision, with who made it and when. Entries start from today.
      </p>

      <div className="mb-5">
        <label htmlFor="auditSearch" className="text-[12px] text-inksoft block mb-1">Search</label>
        <input id="auditSearch" name="auditSearch" autoComplete="off" value={query}
          onChange={(e) => setQuery(e.target.value)} placeholder="Admin name, action or detail"
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper" />
      </div>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : shown.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">
          No entries yet.
        </div>
      ) : (
        <div className="border border-line rounded-[6px] bg-surface divide-y divide-line">
          {shown.map((r) => (
            <div key={r.entry_id} className="p-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${TONE[r.action] || "border-line text-inksoft"}`}>
                  {LABEL[r.action] || r.action}
                </span>
                <span className="text-[11.5px] text-inksoft font-mono">{fmt(r.logged_at)}</span>
              </div>
              <div className="text-[13.5px] text-ink mt-2 break-words">{r.details}</div>
              <div className="text-[12px] text-inksoft mt-1">
                By {r.admin_name} &middot; {r.target_type} <span className="font-mono">{String(r.target_id || "").slice(0, 8)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}