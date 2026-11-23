"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createClient } from "../lib/supabase/client";

export default function MobileBottomNav() {
  const pathname = usePathname();
  const supabase = createClient();

  const [user, setUser] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0); // Messages
  const [notifUnread, setNotifUnread] = useState(0); // Notifications

  // Sync with global auth
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data?.user || null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // Listen to cross-component sync event from NavBar
  useEffect(() => {
    function handleSync(e) {
      if (!e.detail) return;
      if (typeof e.detail.unreadCount === "number") setUnreadCount(e.detail.unreadCount);
      if (typeof e.detail.notifUnread === "number") setNotifUnread(e.detail.notifUnread);
    }
    window.addEventListener("plinth:counts", handleSync);
    return () => window.removeEventListener("plinth:counts", handleSync);
  }, []);

  // Direct fetch fallback and real-time updates for mobile bottom bar
  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setNotifUnread(0);
      return;
    }

    const checkCounts = async () => {
      // 1. Messages unread count
      const { count: msgCount } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .is("read_at", null)
        .neq("sender_id", user.id);
      if (typeof msgCount === "number") setUnreadCount(msgCount);

      // 2. Notifications unread count
      const { count: notifCount } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .is("read_at", null);
      if (typeof notifCount === "number") setNotifUnread(notifCount);
    };

    checkCounts();
    const interval = setInterval(checkCounts, 4000);

    // Instant real-time listener for mobile bottom nav
    const ch = supabase
      .channel(`mobile-bottom-nav-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, (payload) => {
        if (payload.new?.user_id === user.id || payload.old?.user_id === user.id) checkCounts();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        checkCounts();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(ch);
    };
  }, [user]);

  // Hide bottom nav when inside an active chat thread so keyboard & input have full viewport
  const isInsideChat = pathname.startsWith("/messages/") && pathname.split("/").filter(Boolean).length > 1;
  if (isInsideChat) return null;

  const isProfile = pathname.startsWith("/profile");
  const isEarnings = pathname.startsWith("/earnings");
  const isPost = pathname.startsWith("/post");
  const isMessages = pathname === "/messages";
  const isNotifs = pathname.startsWith("/notifications");
  const isHome = pathname === "/";
  const isShowcase = pathname.startsWith("/showcase");
  const isLogin = pathname.startsWith("/login");
  const isSignup = pathname.startsWith("/signup");

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-surface border-t border-line shadow-[0_-2px_12px_rgba(0,0,0,0.08)]"
      style={{ paddingBottom: "max(0.35rem, env(safe-area-inset-bottom))" }}
    >
      <div className="flex items-center justify-around px-2 pt-1.5 pb-1 max-w-md mx-auto">
        {/* Tab 1: Profile (logged in) or Home (logged out) */}
        {user ? (
          <Link
            href="/profile"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isProfile ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isProfile ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Profile</span>
          </Link>
        ) : (
          <Link
            href="/"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isHome ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isHome ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Home</span>
          </Link>
        )}

        {/* Tab 2: Earnings (logged in) or Showcase (logged out) */}
        {user ? (
          <Link
            href="/earnings"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isEarnings ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isEarnings ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
                <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Earnings</span>
          </Link>
        ) : (
          <Link
            href="/showcase"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isShowcase ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isShowcase ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="7" height="7" x="3" y="3" rx="1.5" />
                <rect width="7" height="7" x="14" y="3" rx="1.5" />
                <rect width="7" height="7" x="14" y="14" rx="1.5" />
                <rect width="7" height="7" x="3" y="14" rx="1.5" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Showcase</span>
          </Link>
        )}

        {/* Tab 3: Post (Elevated Center Button) */}
        <Link
          href="/post"
          className="flex flex-col items-center justify-center flex-1 -mt-3.5 group"
        >
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center shadow-lg transition-all duration-200 active:scale-90 border-[3px] border-surface ${
              isPost
                ? "bg-accent text-white ring-2 ring-accent/40 shadow-[0_4px_16px_rgba(124,144,242,0.45)]"
                : "bg-ink text-paper group-hover:bg-accent group-hover:text-white shadow-[0_4px_12px_rgba(0,0,0,0.18)]"
            }`}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </div>
          <span
            className={`text-[10px] mt-0.5 tracking-tight ${
              isPost ? "text-accent font-semibold" : "text-inksoft font-medium"
            }`}
          >
            Post
          </span>
        </Link>

        {/* Tab 4: Messages (or Login) */}
        {user ? (
          <Link
            href="/messages"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isMessages ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isMessages ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-2 bg-accent text-white text-[9.5px] font-bold min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center shadow-sm">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Messages</span>
          </Link>
        ) : (
          <Link
            href="/login"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isLogin ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isLogin ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Log in</span>
          </Link>
        )}

        {/* Tab 5: Alerts / Notifications (or Signup) */}
        {user ? (
          <Link
            href="/notifications"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isNotifs ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isNotifs ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              {notifUnread > 0 && (
                <span className="absolute -top-1 -right-2 bg-accent text-white text-[9.5px] font-bold min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center shadow-sm">
                  {notifUnread > 9 ? "9+" : notifUnread}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Alerts</span>
          </Link>
        ) : (
          <Link
            href="/signup"
            className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-lg transition-colors ${
              isSignup ? "text-accent font-semibold" : "text-inksoft hover:text-ink"
            }`}
          >
            <div className="relative">
              <svg
                width="21"
                height="21"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={isSignup ? "2.3" : "1.8"}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <line x1="19" y1="8" x2="19" y2="14" />
                <line x1="22" y1="11" x2="16" y2="11" />
              </svg>
            </div>
            <span className="text-[10px] mt-1 tracking-tight">Sign up</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
