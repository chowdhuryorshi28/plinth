"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { Avatar, initials } from "../../components/ui";
import { maskBlockedContacts } from "../../lib/contactFilter";

function fmtListTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

export default function MessagesPage() {
  const supabase = createClient();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [threads, setThreads] = useState([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (!user) return;

    async function loadThreads() {
      const { data } = await supabase
        .from("threads")
        .select(`
          *,
          projects(title, owner_id),
          owner:profiles!threads_owner_id_fkey(display_name, avatar_url),
          helper:profiles!threads_helper_id_fkey(display_name, avatar_url)
        `)
        .or(`owner_id.eq.${user.id},helper_id.eq.${user.id}`);

      const list = data || [];
      const withMeta = await Promise.all(
        list.map(async (t) => {
          const { data: lastMsg } = await supabase
            .from("messages")
            .select("content, created_at, file_name, project_id")
            .eq("thread_id", t.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          const { count: unread } = await supabase
            .from("messages")
            .select("id", { count: "exact", head: true })
            .eq("thread_id", t.id)
            .neq("sender_id", user.id)
            .is("read_at", null);
          return { ...t, lastMsg, unread: unread || 0 };
        })
      );
      withMeta.sort((a, b) => {
        const at = a.lastMsg?.created_at || a.created_at;
        const bt = b.lastMsg?.created_at || b.created_at;
        return new Date(bt) - new Date(at);
      });
      setThreads(withMeta);
    }

    loadThreads();

    const ch = supabase
      .channel(`inbox-live-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        loadThreads();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "threads" }, () => {
        loadThreads();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [user]);

  if (user === undefined) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading…</div>;
  if (!user) return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Log in to see your messages.</div>;

  return (
    <div className="max-w-3xl mx-auto px-5 md:px-8 py-10">
      <h1 className="font-display font-extrabold text-[26px] text-ink mb-6">Messages</h1>

      {threads.length === 0 && (
        <p className="text-[13.5px] text-inksoft">No conversations yet.</p>
      )}

      <div className="border border-line rounded-[14px] bg-surface divide-y divide-line overflow-hidden shadow-sm">
        {threads.map((t) => {
          const isOwner = t.owner_id === user.id;
          const otherName = isOwner ? t.helper?.display_name : t.owner?.display_name;
          const otherAvatar = isOwner ? t.helper?.avatar_url : t.owner?.avatar_url;
          const previewText = t.lastMsg
            ? (t.lastMsg.content ? maskBlockedContacts(t.lastMsg.content) : (t.lastMsg.project_id ? "Shared a project" : t.lastMsg.file_name ? "Attached: " + t.lastMsg.file_name : ""))
            : "No messages yet";

          return (
            <button
              key={t.id}
              onClick={() => router.push(`/messages/${t.id}`)}
              className="w-full flex items-center gap-3.5 px-5 py-4 text-left hover:bg-paperdim/60 transition-colors"
            >
              <Avatar tag={initials(otherName || "Agent")} size={36} src={otherAvatar} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-medium text-ink truncate">{otherName || "Agent"}</span>
                  <span className="text-[11px] text-inksoft shrink-0">{fmtListTime(t.lastMsg?.created_at)}</span>
                </div>
                <div className={`text-[12.5px] truncate mt-0.5 ${t.unread > 0 ? "text-ink font-medium" : "text-inksoft"}`}>
                  {previewText}
                </div>
              </div>
              {t.unread > 0 && (
                <span className="shrink-0 bg-accent text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center">
                  {t.unread > 9 ? "9+" : t.unread}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}