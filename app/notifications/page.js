"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { IconBell, IconCheck } from "../../components/ui";

export default function NotificationsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [user, setUser] = useState(undefined);
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
  }, []);

  useEffect(() => {
    if (!user) return;
    const load = () => {
      supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(50)
        .then(({ data }) => setNotifications(data || []));
    };
    load();

    const channel = supabase
      .channel(`page-notifs-live-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        (payload) => {
          const isTarget =
            (payload.new && payload.new.user_id === user.id) ||
            (payload.old && payload.old.user_id === user.id);
          if (!isTarget) return;
          load();
        }
      )
      .subscribe();

    const interval = setInterval(load, 3000);

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [user]);

  async function openNotif(n) {
    if (!n.read_at) {
      await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      setNotifications((cur) => cur.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
    }
    router.push(n.link || "/");
  }

  async function markAllRead() {
    const unreadIds = notifications.filter((n) => !n.read_at).map((n) => n.id);
    if (unreadIds.length === 0) return;
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", unreadIds);
    setNotifications((cur) => cur.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
  }

  const timeAgo = (ts) => {
    const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    return Math.floor(diff / 86400) + "d ago";
  };

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  if (user === undefined) {
    return (
      <div className="max-w-2xl mx-auto px-5 py-16 text-center text-inksoft animate-pulse">
        Loading notifications…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 text-center space-y-4">
        <h2 className="font-display font-extrabold text-[22px] text-ink">Sign in required</h2>
        <p className="text-[14px] text-inksoft">Log in to view your notifications and updates.</p>
        <button
          type="button"
          onClick={() => router.push("/login")}
          className="px-5 py-2.5 rounded-[8px] bg-ink text-paper text-[13.5px] font-medium"
        >
          Go to login
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-5 md:px-8 py-10 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-[28px] text-ink tracking-tight">Notifications</h1>
          <p className="text-[13.5px] text-inksoft mt-0.5">
            {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}` : "All caught up"}
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent hover:underline px-3 py-1.5 rounded-[8px] border border-line bg-surface hover:bg-paperdim transition-colors"
          >
            <IconCheck size={14} /> Mark all read
          </button>
        )}
      </div>

      {/* List */}
      {notifications.length === 0 ? (
        <div className="border border-dashed border-line rounded-[14px] bg-surface p-12 text-center text-inksoft space-y-3">
          <div className="w-12 h-12 rounded-full bg-paperdim flex items-center justify-center mx-auto text-inksoft">
            <IconBell size={20} />
          </div>
          <p className="font-display font-medium text-[16px] text-ink">No notifications yet</p>
          <p className="text-[13px] max-w-xs mx-auto">
            You will receive updates here when someone messages you, accepts a deal, or comments on your projects.
          </p>
        </div>
      ) : (
        <div className="border border-line rounded-[14px] bg-surface divide-y divide-line overflow-hidden shadow-sm">
          {notifications.map((n) => {
            const isUnread = !n.read_at;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => openNotif(n)}
                className={`w-full text-left px-5 py-4 transition-colors flex items-start gap-3.5 hover:bg-paperdim/50 ${
                  isUnread ? "bg-accent/5 font-medium" : ""
                }`}
              >
                <div className="mt-1 shrink-0">
                  {isUnread ? (
                    <span className="block w-2.5 h-2.5 rounded-full bg-accent ring-4 ring-accent/15"></span>
                  ) : (
                    <span className="block w-2 h-2 rounded-full bg-line"></span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className={`text-[13.5px] leading-relaxed break-words ${isUnread ? "text-ink" : "text-inksoft"}`}>
                    {n.message}
                  </p>
                  <p className="text-[11px] text-inksoft font-mono">{timeAgo(n.created_at)}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
