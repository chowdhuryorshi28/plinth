"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../lib/supabase/client";
import { checkIsAdmin } from "../lib/admin";
import { Avatar, PrimaryButton, IconPlus, IconMenu, IconX, IconBell, IconChat, initials } from "./ui";
import { useOnline } from "../lib/presence";
import { useTheme } from "./ThemeProvider";
import Link from "next/link";

function ThemeToggle({ className = "" }) {
  const { theme, toggle } = useTheme();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? "Switch to day mode" : "Switch to dark mode"}
      title={isDark ? "Switch to day mode" : "Switch to dark mode"}
      className={`relative p-2 rounded-full text-inksoft hover:text-ink transition-all duration-200 ease-out hover:bg-ink/[0.06] ${className}`}
    >
      <span
        className="block w-[19px] h-[19px] transition-transform duration-300"
        style={{ transform: isDark ? "rotate(0deg)" : "rotate(180deg)" }}
      >
        {isDark ? (
          /* Sun icon */
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
          </svg>
        ) : (
          /* Moon icon */
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
        )}
      </span>
    </button>
  );
}

// Soft audio notification chime using Web Audio API
function playNotifSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (_) {}
}

function fireBrowserNotification(notif) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission === "granted") {
    try {
      new Notification("Plinth", {
        body: notif.message,
        icon: "/icons/icon-192.png",
      });
    } catch (_) {}
  }
}

export default function NavBar() {
  const supabase = createClient();
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifUnread, setNotifUnread] = useState(0);
  const notifRef = useRef(null);
  const isOnline = useOnline(user?.id);

  // In-app instant notification toast
  const [activeToast, setActiveToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToastNotification = (notif) => {
    if (!notif?.message) return;
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setActiveToast(notif);
    fireBrowserNotification(notif);
    toastTimerRef.current = setTimeout(() => {
      setActiveToast(null);
    }, 6500);
  };

  // Sync count badges to MobileBottomNav
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("plinth:counts", {
          detail: { notifUnread, unreadCount },
        })
      );
    }
  }, [notifUnread, unreadCount]);

  // Close notifications dropdown when clicking outside
  useEffect(() => {
    if (!notifOpen) return;
    function handleClickOutside(e) {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [notifOpen]);

  const [logoKey, setLogoKey] = useState(0);
  const hadUserRef = useRef(false);
  const mountedAtRef = useRef(Date.now());

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      hadUserRef.current = !!data.user;
      setUser(data.user || null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null);
      if (event === "INITIAL_SESSION") {
        hadUserRef.current = !!session;
      } else if (event === "SIGNED_OUT") {
        hadUserRef.current = false;
      } else if (event === "SIGNED_IN" && session && !hadUserRef.current) {
        hadUserRef.current = true;
        if (Date.now() - mountedAtRef.current > 1500) setLogoKey((k) => k + 1);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) { setProfile(null); setIsAdmin(false); return; }
    supabase.from("profiles").select("*").eq("id", user.id).single()
      .then(({ data }) => setProfile(data || null));
    checkIsAdmin(supabase).then((ok) => setIsAdmin(ok));
  }, [user]);

  useEffect(() => {
    if (!user) { setUnreadCount(0); return; }
    const checkUnread = () => {
      supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .is("read_at", null)
        .neq("sender_id", user.id)
        .then(({ count }) => setUnreadCount(count || 0));
    };
    checkUnread();
    const interval = setInterval(checkUnread, 4000);

    const msgChannel = supabase
      .channel(`navbar-msgs-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => {
        checkUnread();
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(msgChannel);
    };
  }, [user]);

  useEffect(() => {
    if (!user) { setNotifications([]); setNotifUnread(0); return; }
    const loadNotifs = () => {
      supabase
        .from("notifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(25)
        .then(({ data }) => {
          if (data) {
            setNotifications(data);
            setNotifUnread(data.filter((n) => !n.read_at).length);
          }
        });
    };
    loadNotifs();

    // Instant Real-time notification updates
    const channel = supabase
      .channel(`navbar-notifs-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        (payload) => {
          const isTarget =
            (payload.new && payload.new.user_id === user.id) ||
            (payload.old && payload.old.user_id === user.id);
          if (!isTarget) return;

          loadNotifs();

          if (payload.eventType === "INSERT" && payload.new) {
            playNotifSound();
            showToastNotification(payload.new);
          }
        }
      )
      .subscribe();

    const interval = setInterval(loadNotifs, 4000);
    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      supabase.from("profiles").select("suspended_at").eq("id", user.id).single()
        .then(({ data }) => {
          if (data) setProfile((p) => (p ? { ...p, suspended_at: data.suspended_at } : p));
        });
    }, 20000);
    return () => clearInterval(timer);
  }, [user]);

  async function openNotif(n) {
    if (!n.read_at) {
      await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      setNotifications((cur) => cur.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)));
      setNotifUnread((c) => Math.max(0, c - 1));
    }
    setNotifOpen(false);
    router.push(n.link || "/");
  }

  async function markAllRead() {
    const unreadIds = notifications.filter((n) => !n.read_at).map((n) => n.id);
    if (unreadIds.length === 0) return;
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).in("id", unreadIds);
    setNotifications((cur) => cur.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
    setNotifUnread(0);
  }

  const timeAgo = (ts) => {
    const diff = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (diff < 60) return "just now";
    if (diff < 3600) return Math.floor(diff / 60) + "m ago";
    if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
    return Math.floor(diff / 86400) + "d ago";
  };

  const logout = async () => {
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur shadow-[0_2px_16px_-2px_rgba(0,0,0,0.12)]">
      <div className="max-w-7xl mx-auto px-5 md:px-8 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2" aria-label="Plinth home">
          <img
            src="/plinth-icon.png"
            alt=""
            draggable={false}
            className="relative z-10 h-5 w-auto shrink-0"
          />
          <span className="logo-wordmark-clip">
            <span key={logoKey} className="logo-wordmark text-ink">PLINTH</span>
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <PrimaryButton
                onClick={() => router.push("/post")}
                className="hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(124,144,242,0.3)] transition-all duration-200 ease-out"
              >
                <IconPlus size={15} /> Post a Project
              </PrimaryButton>

              <Link
                href="/agents"
                className="relative text-[14px] text-inksoft hover:text-ink px-2.5 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Find Experts
                <span className="absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>

              <Link
                href="/showcase"
                className="relative text-[14px] text-inksoft hover:text-ink px-2.5 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Showcase
                <span className="absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>

              <Link
                href="/dashboard"
                className="relative text-[14px] text-inksoft hover:text-ink px-2.5 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Dashboard
                <span className="absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>

              <Link
                href="/earnings"
                className="relative text-[14px] text-inksoft hover:text-ink px-2.5 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Earnings
                <span className="absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>

              {isAdmin && (
                <Link
                  href="/admin/overview"
                  className="relative text-[14px] text-accent hover:text-accentink px-2.5 py-1.5 rounded-[4px] hover:bg-accent/10 transition-all duration-200 ease-out group font-medium"
                >
                  Admin
                  <span className="absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
                </Link>
              )}

              <Link
                href="/messages"
                className="group relative p-2 text-inksoft hover:text-ink rounded-full hover:bg-ink/[0.06] transition-all duration-200 ease-out"
                title="Messages"
                aria-label="Messages"
              >
                <div className="transition-transform duration-200 ease-out group-hover:scale-110">
                  <IconChat size={19} />
                </div>
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-accent text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Link>

              <div ref={notifRef} className="relative">
                <button
                  onClick={() => setNotifOpen((o) => !o)}
                  className="group hover-bell relative p-2 text-inksoft hover:text-ink rounded-full hover:bg-ink/[0.06] transition-all duration-200 ease-out"
                  title="Notifications"
                  aria-label="Notifications"
                >
                  <div className="transition-transform duration-200 ease-out">
                    <IconBell size={19} />
                  </div>
                  {notifUnread > 0 && (
                    <span className="absolute top-0.5 right-0.5 bg-accent text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                      {notifUnread > 9 ? "9+" : notifUnread}
                    </span>
                  )}
                </button>
                {notifOpen && (
                  <div className="absolute right-0 top-full mt-2 w-80 max-h-96 overflow-y-auto bg-surface border border-line rounded-[6px] shadow-2xl z-50">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-line sticky top-0 bg-surface">
                      <span className="text-[13px] font-medium text-ink">Notifications</span>
                      {notifUnread > 0 && (
                        <button onClick={markAllRead} className="text-[11.5px] text-accent hover:underline">Mark all read</button>
                      )}
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-[13px] text-inksoft text-center py-8">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => openNotif(n)}
                          className={`w-full text-left px-4 py-3 border-b border-line last:border-b-0 hover:bg-paperdim/60 ${!n.read_at ? "bg-accent/5" : ""}`}
                        >
                          <div className="flex items-start gap-2">
                            {!n.read_at && <span className="w-1.5 h-1.5 rounded-full bg-accent mt-1.5 shrink-0"></span>}
                            <div className="min-w-0">
                              <p className="text-[12.5px] text-ink leading-snug">{n.message}</p>
                              <p className="text-[10.5px] text-inksoft mt-1">{timeAgo(n.created_at)}</p>
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <Link href="/profile" className="group flex items-center gap-1.5 p-0.5" title="Profile">
                <div className="relative rounded-full transition-all duration-200 ease-out group-hover:scale-105 group-hover:ring-2 group-hover:ring-accent/70">
                  <Avatar tag={profile ? initials(profile.display_name) : "?"} size={36} src={profile?.avatar_url} />
                  {isOnline && <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-surface" title="You're online"></span>}
                </div>
              </Link>

              <ThemeToggle />

              <button
                onClick={logout}
                className="text-[13px] text-inksoft hover:text-red-400 px-2.5 py-1.5 rounded-[4px] hover:bg-red-500/10 transition-colors duration-200 ease-out"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/showcase"
                className="relative text-[14px] text-inksoft hover:text-ink px-3 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Showcase
                <span className="absolute bottom-0.5 left-3 right-3 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>
              <Link
                href="/login"
                className="relative text-[14px] text-inksoft hover:text-ink px-3 py-1.5 rounded-[4px] hover:bg-ink/[0.06] transition-all duration-200 ease-out group"
              >
                Log in
                <span className="absolute bottom-0.5 left-3 right-3 h-[1.5px] bg-accent scale-x-0 group-hover:scale-x-100 transition-transform duration-200 ease-out origin-left" />
              </Link>
              <PrimaryButton
                onClick={() => router.push("/signup")}
                className="hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(124,144,242,0.3)] transition-all duration-200 ease-out"
              >
                Sign up
              </PrimaryButton>
              <ThemeToggle />
            </>
          )}
        </nav>

        <div className="flex items-center gap-1 md:hidden">
          {user && (
            <>
              <Link href="/messages" className="relative text-ink p-1.5" title="Messages" aria-label="Messages">
                <IconChat size={20} />
                {unreadCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-accent text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Link>
              <Link href="/notifications" className="relative text-ink p-1.5" title="Notifications" aria-label="Notifications">
                <IconBell size={20} />
                {notifUnread > 0 && (
                  <span className="absolute top-0.5 right-0.5 bg-accent text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">
                    {notifUnread > 9 ? "9+" : notifUnread}
                  </span>
                )}
              </Link>
            </>
          )}
          <ThemeToggle />
          <button className="text-ink p-1.5" onClick={() => setMobileOpen(!mobileOpen)} aria-label={mobileOpen ? "Close menu" : "Open menu"}>
            {mobileOpen ? <IconX /> : <IconMenu />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-line bg-paper px-5 py-4 flex flex-col gap-4">
          <Link href="/" onClick={() => setMobileOpen(false)}>Discover</Link>
          <Link href="/showcase" onClick={() => setMobileOpen(false)}>Showcase</Link>
          {user ? (
            <>

              <Link href="/post" onClick={() => setMobileOpen(false)}>Post a Project</Link>
              <Link href="/agents" onClick={() => setMobileOpen(false)}>Find Experts</Link>
              <Link href="/dashboard" onClick={() => setMobileOpen(false)}>Dashboard</Link>
              <Link href="/earnings" onClick={() => setMobileOpen(false)}>Earnings</Link>
              <Link href="/helpline" onClick={() => setMobileOpen(false)} className="text-accent font-medium flex items-center gap-1.5">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
                </svg>
                Helpline &amp; Feedback
              </Link>
              {isAdmin && <Link href="/admin/overview" onClick={() => setMobileOpen(false)}>Admin</Link>}
              <Link href="/profile" onClick={() => setMobileOpen(false)}>Profile</Link>
              <button onClick={logout} className="text-left text-inksoft hover:text-red-400 transition-colors duration-200">Log out</button>
            </>
          ) : (
            <>
              <Link href="/login" onClick={() => setMobileOpen(false)}>Log in</Link>
              <Link href="/signup" onClick={() => setMobileOpen(false)}>Sign up</Link>
              <Link href="/helpline" onClick={() => setMobileOpen(false)} className="text-accent font-medium flex items-center gap-1.5">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" />
                </svg>
                Helpline &amp; Feedback
              </Link>
            </>
          )}
        </div>
      )}
      {/* Instant Notification Toast */}
      {activeToast && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-[99] pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-300"
        >
          <div className="bg-surface/95 border border-accent/40 shadow-2xl backdrop-blur-md rounded-xl p-3.5 flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0 mt-0.5">
              <IconBell size={16} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-mono font-bold tracking-wider uppercase text-accent">New Notification</p>
                <button
                  type="button"
                  onClick={() => setActiveToast(null)}
                  className="text-inksoft hover:text-ink text-[12px] p-0.5 rounded transition-colors"
                  aria-label="Dismiss notification"
                >
                  ✕
                </button>
              </div>
              <p className="text-[13px] text-ink font-medium leading-snug mt-0.5 line-clamp-2">
                {activeToast.message}
              </p>
              {activeToast.link && (
                <button
                  type="button"
                  onClick={() => {
                    const link = activeToast.link;
                    openNotif(activeToast);
                    setActiveToast(null);
                    router.push(link);
                  }}
                  className="mt-2 text-[12px] text-accent font-semibold hover:underline flex items-center gap-1"
                >
                  View details →
                </button>
              )}
            </div>
          </div>
        </aside>
      )}
    </header>
  );
}
