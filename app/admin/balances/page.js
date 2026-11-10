"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";
import { money } from "../../../components/ui";

const fmtDate = (ts) =>
  ts ? new Date(ts).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "No payout yet";
const num = (v) => Number(v || 0);
const owed = (r) => num(r.pending_release) + num(r.available) + num(r.withdrawal_requested);

export default function AdminBalancesPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_agent_balances");
    if (rpcError) {
      console.warn("admin_agent_balances RPC warning:", rpcError);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name, agent_code, avatar_url");
      const fallbackRows = (profiles || []).map((p) => ({
        user_id: p.id,
        display_name: p.display_name,
        agent_code: p.agent_code,
        avatar_url: p.avatar_url,
        earned_net: 0,
        paid_out: 0,
        withdrawal_requested: 0,
      }));
      setRows(fallbackRows);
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
    (r) => !q || (r.display_name || "").toLowerCase().includes(q) || (r.agent_code || "").toLowerCase().includes(q)
  );
  const totalOwed = rows.reduce((s, r) => s + owed(r), 0);
  const totalRequested = rows.reduce((s, r) => s + num(r.withdrawal_requested), 0);
  const totalPaid = rows.reduce((s, r) => s + num(r.paid_out), 0);

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-8">
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Balances</h1>
      <p className="text-[13.5px] text-inksoft mb-6">
        What each person has earned and what you still owe them. To pay a request, use the{" "}
        <Link href="/admin/withdrawals" className="text-accent underline">Withdrawals</Link> tab.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="border border-line rounded-[6px] bg-surface p-5">
          <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Total you still owe</div>
          <div className="text-[24px] font-mono font-bold text-accent mt-1">{money(totalOwed)}</div>
        </div>
        <div className="border border-line rounded-[6px] bg-surface p-5">
          <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Requested, not paid yet</div>
          <div className="text-[24px] font-mono font-bold text-[var(--amber)] mt-1">{money(totalRequested)}</div>
        </div>
        <div className="border border-line rounded-[6px] bg-surface p-5">
          <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Paid out so far</div>
          <div className="text-[24px] font-mono font-bold text-ink mt-1">{money(totalPaid)}</div>
        </div>
      </div>

      <div className="mb-5">
        <label htmlFor="balanceSearch" className="text-[12px] text-inksoft block mb-1">Search by name or agent code</label>
        <input id="balanceSearch" name="balanceSearch" autoComplete="off" value={query}
          onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Mim or AG-1042"
          className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper" />
      </div>

      {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}

      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : shown.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-14 text-center text-[14px] text-inksoft">
          No balances to show.
        </div>
      ) : (
        <div className="space-y-4">
          {shown.map((r) => (
            <div key={r.person_id} className="border border-line rounded-[6px] bg-surface p-5">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="min-w-0">
                  <div className="font-display font-bold text-[16px] text-ink break-words">{r.display_name || "Unknown"}</div>
                  <div className="text-[12px] text-inksoft font-mono">{r.agent_code || "no agent code"}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">You owe</div>
                  <div className="text-[22px] font-mono font-bold text-accent">{money(owed(r))}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mt-4 pt-4 border-t border-line">
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Earned</div>
                  <div className="text-[14px] font-mono text-ink">{money(num(r.earned_total))}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Pending release</div>
                  <div className="text-[14px] font-mono text-ink">{money(num(r.pending_release))}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Available</div>
                  <div className="text-[14px] font-mono text-ink">{money(num(r.available))}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Requested</div>
                  <div className="text-[14px] font-mono text-[var(--amber)]">{money(num(r.withdrawal_requested))}</div>
                </div>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-inksoft">Paid out</div>
                  <div className="text-[14px] font-mono text-ink">{money(num(r.paid_out))}</div>
                  <div className="text-[11px] text-inksoft mt-0.5">Last: {fmtDate(r.last_payout)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}