"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { checkIsAdmin } from "../../../lib/admin";

const fmt = (ts) => (ts ? new Date(ts).toLocaleString() : "");
const AUDIENCE_LABEL = { all: "Everyone", agents: "People in agent mode", clients: "People in client mode" };

export default function AdminAnnouncementsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [allowed, setAllowed] = useState(undefined);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("all");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");

  async function load() {
    setLoading(true);
    const { data, error: rpcError } = await supabase.rpc("admin_list_announcements");
    if (rpcError) {
      console.warn("admin_list_announcements RPC warning:", rpcError);
      const { data: tableData } = await supabase
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false });
      setHistory(tableData || []);
      setError("");
    } else {
      setHistory(data || []);
      setError("");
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

  async function send() {
    if (busy || message.trim().length < 5) return;
    if (!window.confirm("Send this announcement to: " + AUDIENCE_LABEL[audience] + "? This cannot be undone.")) return;
    setBusy(true);
    setError("");
    setSent("");

    const msg = message.trim();
    const lk = link.trim() || "/";
    let recipientCount = 0;

    const { data, error: rpcError } = await supabase.rpc("admin_send_announcement", {
      p_message: msg,
      p_link: lk,
      p_audience: audience,
    });

    if (rpcError) {
      console.warn("admin_send_announcement RPC warning, falling back to direct table inserts:", rpcError);
      try {
        let query = supabase.from("profiles").select("id");
        if (audience === "agents") {
          query = query.neq("account_type", "client");
        } else if (audience === "clients") {
          query = query.eq("account_type", "client");
        }
        const { data: targetUsers, error: usersErr } = await query;
        if (usersErr) throw usersErr;

        const usersList = targetUsers || [];
        recipientCount = usersList.length;

        if (recipientCount > 0) {
          const notifRows = usersList.map((u) => ({
            user_id: u.id,
            message: msg,
            link: lk,
            created_at: new Date().toISOString(),
          }));

          // Batch insert in chunks of 100 to avoid payload size limits
          for (let i = 0; i < notifRows.length; i += 100) {
            await supabase.from("notifications").insert(notifRows.slice(i, i + 100));
          }
        }

        // Also record in announcements table
        const { data: authData } = await supabase.auth.getUser();
        await supabase.from("announcements").insert({
          message: msg,
          link: lk,
          audience: audience,
          sent_by: authData?.user?.id || null,
          created_at: new Date().toISOString(),
        });
      } catch (directErr) {
        setBusy(false);
        setError("Failed to deliver announcement: " + directErr.message);
        return;
      }
    } else {
      recipientCount = Number(data) || 0;
    }

    setBusy(false);
    setSent("Sent to " + recipientCount + " " + (recipientCount === 1 ? "person" : "people") + ".");
    setMessage("");
    setLink("");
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
      <h1 className="font-display font-extrabold text-[24px] text-ink mb-1">Announcements</h1>
      <p className="text-[13.5px] text-inksoft mb-6">Send one notification to many people. It appears in their bell.</p>

      <div className="border border-line rounded-[6px] bg-surface p-5 space-y-4 mb-8">
        <div>
          <label htmlFor="annMessage" className="text-[12px] text-inksoft block mb-1">Message ({message.length}/300)</label>
          <textarea id="annMessage" name="annMessage" value={message} rows={3}
            onChange={(e) => setMessage(e.target.value.slice(0, 300))}
            placeholder="e.g. Plinth will be down for maintenance on Friday from 2 to 4 AM."
            className="w-full px-3 py-2 rounded-[4px] border border-line text-[13.5px] text-ink resize-none bg-paper" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="annAudience" className="text-[12px] text-inksoft block mb-1">Send to</label>
            <select id="annAudience" name="annAudience" value={audience} onChange={(e) => setAudience(e.target.value)}
              className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper">
              <option value="all">Everyone</option>
              <option value="agents">People in agent mode</option>
              <option value="clients">People in client mode</option>
            </select>
          </div>
          <div>
            <label htmlFor="annLink" className="text-[12px] text-inksoft block mb-1">Link when tapped (optional, like /earnings)</label>
            <input id="annLink" name="annLink" autoComplete="off" value={link} onChange={(e) => setLink(e.target.value)}
              className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper font-mono" />
          </div>
        </div>
        <button type="button" onClick={send} disabled={busy || message.trim().length < 5}
          className="btn-press bg-ink text-paper hover:bg-accent text-[13px] font-medium px-5 py-2.5 rounded-[4px] disabled:opacity-40">
          {busy ? "Sending\u2026" : "Send announcement"}
        </button>
        {error && <p className="text-[12.5px] text-red-500">{error}</p>}
        {sent && <p className="text-[12.5px] text-accent">{sent}</p>}
      </div>

      <h2 className="font-display font-bold text-[16px] text-ink mb-3">Sent so far</h2>
      {loading ? (
        <p className="text-[14px] text-inksoft">Loading&hellip;</p>
      ) : history.length === 0 ? (
        <div className="border border-dashed border-line rounded-[6px] py-10 text-center text-[14px] text-inksoft">Nothing sent yet.</div>
      ) : (
        <div className="border border-line rounded-[6px] bg-surface divide-y divide-line">
          {history.map((h) => (
            <div key={h.announcement_id} className="p-4">
              <div className="text-[13.5px] text-ink break-words">{h.message}</div>
              <div className="text-[12px] text-inksoft mt-1">
                {AUDIENCE_LABEL[h.audience] || h.audience} &middot; {h.recipients} people &middot; by {h.admin_name} &middot; {fmt(h.sent_at)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}