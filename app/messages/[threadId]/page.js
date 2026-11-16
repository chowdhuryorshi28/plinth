"use client";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { Avatar, money, initials, IconArrowLeft, IconStar, SecondaryButton, OnlineDot } from "../../../components/ui";
import { useOnline, useOnlineSet } from "../../../lib/presence";
import { budgetLabel, negotiableLabel } from "../../../lib/format";
import DealPanel from "../../../components/DealPanel";
import ReportButton from "../../../components/ReportButton";
import SkillScores from "../../../components/SkillScores";

export default function ChatDetailPage() {
  const { threadId } = useParams();
  const router = useRouter();
  const supabase = createClient();

  const [user, setUser] = useState(undefined);
  const [currentUserProfile, setCurrentUserProfile] = useState(null);
  const [dealsCount, setDealsCount] = useState(null);
  const [thread, setThread] = useState(undefined);
  const [messages, setMessages] = useState([]);
  const [deal, setDeal] = useState(null);
  const [dealProjectTitle, setDealProjectTitle] = useState("");
  const [text, setText] = useState("");
  const [otherTyping, setOtherTyping] = useState(false);
  const [otherSkillScores, setOtherSkillScores] = useState([]);

  const isOwner = user && thread ? user.id === thread.owner_id : false;
  const otherId = user && thread ? (user.id === thread.owner_id ? thread.helper_id : thread.owner_id) : null;
  const otherIsOnline = useOnline(otherId);
  const onlineIds = useOnlineSet();

  useEffect(() => {
    if (!otherId) return;
    supabase
      .rpc("get_experts_skill_scores", { expert_ids: [otherId] })
      .then(({ data, error }) => {
        if (!error && Array.isArray(data)) {
          setOtherSkillScores(data);
        }
      })
      .catch(() => {});
  }, [otherId]);
  const [ratingStars, setRatingStars] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [projectCards, setProjectCards] = useState({});
  const [threadList, setThreadList] = useState([]);
  const [replyingTo, setReplyingTo] = useState(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
   const forceScrollRef = useRef(false);
  const didInitialScrollRef = useRef(false);

  useEffect(() => {
    didInitialScrollRef.current = false;
    setMessages([]);
  }, [threadId]);
  const channelRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const lastTypingSentRef = useRef(0);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        supabase
          .from("profiles")
          .select("verification_status")
          .eq("id", u.id)
          .single()
          .then(({ data: p }) => setCurrentUserProfile(p || null));

        supabase
          .from("deals")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", u.id)
          .then(({ count }) => setDealsCount(count || 0));
      }
    });
  }, []);

  useEffect(() => {
    supabase
      .from("threads")
      .select(`
        *,
        owner:profiles!threads_owner_id_fkey(display_name, avatar_url, specialty, skills, rating_sum, rating_count, completed_count),
        helper:profiles!threads_helper_id_fkey(display_name, avatar_url, specialty, skills, rating_sum, rating_count, completed_count)
      `)
      .eq("id", threadId)
      .single()
      .then(({ data }) => setThread(data || null));
  }, [threadId]);

  // left-sidebar conversation list (desktop only)
  useEffect(() => {
    if (!user) return;
    supabase
      .from("threads")
      .select(`*, projects(title), owner:profiles!threads_owner_id_fkey(display_name, avatar_url), helper:profiles!threads_helper_id_fkey(display_name, avatar_url)`)
      .or(`owner_id.eq.${user.id},helper_id.eq.${user.id}`)
      .then(async ({ data }) => {
        const list = data || [];
        const withLast = await Promise.all(
          list.map(async (t) => {
            const { data: lastMsg } = await supabase
              .from("messages")
              .select("content, created_at, file_name, project_id")
              .eq("thread_id", t.id)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            return { ...t, lastMsg };
          })
        );
        withLast.sort((a, b) => {
          const at = a.lastMsg?.created_at || a.created_at;
          const bt = b.lastMsg?.created_at || b.created_at;
          return new Date(bt) - new Date(at);
        });
        setThreadList(withLast);
      });
  }, [user, threadId]);

  useEffect(() => {
    if (!thread || !user) return;

    const loadMessages = () => {
      supabase.from("messages").select("*").eq("thread_id", thread.id)
        .order("created_at", { ascending: true })
        .then(({ data }) => setMessages(data || []));
    };
    const loadDeal = () => {
supabase.from("deals").select("*").eq("thread_id", thread.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
        .then(({ data }) => {
          setDeal(data || null);
          if (data) {
            supabase.from("ratings").select("id").eq("deal_id", data.id).maybeSingle()
              .then(({ data: existingRating }) => setRatingSubmitted(!!existingRating));
            supabase.from("projects").select("title").eq("id", data.project_id).single()
              .then(({ data: proj }) => setDealProjectTitle(proj?.title || ""));
          }
        });
    };

    loadMessages();
    loadDeal();
    supabase.from("messages").update({ read_at: new Date().toISOString() })
      .eq("thread_id", thread.id).neq("sender_id", user.id).is("read_at", null)
      .then(() => {});

    const channel = supabase
      .channel(`thread-${thread.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `thread_id=eq.${thread.id}` },
        (payload) => {
          setMessages((prev) => [...prev, payload.new]);
          if (payload.new.sender_id !== user.id) {
            supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("id", payload.new.id).then(() => {});
          }
          if (payload.new.content?.startsWith("💼")) {
            // Partner updated the offer, reload offers for cards
            const pids = [...new Set(messages.concat(payload.new).filter((m) => m.project_id).map((m) => m.project_id))];
            pids.forEach(async (pid) => {
              const { data: updatedOffer } = await supabase.from("offers").select("*").eq("project_id", pid).maybeSingle();
              if (updatedOffer) {
                setProjectCards((cur) => cur[pid] ? { ...cur, [pid]: { ...cur[pid], offer: updatedOffer } } : cur);
              }
            });
          }
        }
      )
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload.user_id === user.id) return;
        setOtherTyping(true);
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => setOtherTyping(false), 2500);
      })
      .subscribe();

    channelRef.current = channel;
    const dealInterval = setInterval(loadDeal, 6000);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(dealInterval);
    };
  }, [thread, user]);

  useEffect(() => {
    if (!thread) return;
    const missingIds = [...new Set(messages.filter((m) => m.project_id).map((m) => m.project_id))]
      .filter((id) => !projectCards[id]);
    if (missingIds.length === 0) return;

    (async () => {
      for (const pid of missingIds) {
        const { data: proj } = await supabase.from("projects").select("id, title, category, budget, budget_min, budget_max, budget_negotiable, location, deadline, owner_id").eq("id", pid).single();
   if (!proj) {
          setProjectCards((cur) => ({ ...cur, [pid]: { missing: true } }));
          continue;
        }
        const { data: file } = await supabase.from("project_files").select("file_path").eq("project_id", pid).limit(1).maybeSingle();
        const imageUrl = file ? supabase.storage.from("project-files").getPublicUrl(file.file_path).data.publicUrl : null;
        const agentId = proj.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id;
        const { data: offer } = await supabase.from("offers").select("*").eq("project_id", pid).eq("agent_id", agentId).maybeSingle();
        setProjectCards((cur) => ({ ...cur, [pid]: { ...proj, imageUrl, offer: offer || null } }));
      }
    })();
  }, [messages, thread]);

  const messagesContainerRef = useRef(null);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    if (!didInitialScrollRef.current && messages.length > 0) {
      didInitialScrollRef.current = true;
      container.scrollTop = container.scrollHeight;
      setTimeout(() => {
        if (messagesContainerRef.current) {
          messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
        }
      }, 300);
      return;
    }

    if (forceScrollRef.current) {
      forceScrollRef.current = false;
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      return;
    }

    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 120) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  async function sendMessage() {
    if (!text.trim() || !thread) return;
    const content = text.trim();
    const replyId = replyingTo?.id || null;
    setText("");
    setReplyingTo(null);
    forceScrollRef.current = true;
    await supabase.from("messages").insert({ thread_id: thread.id, sender_id: user.id, content, reply_to_id: replyId });

    // Notify other participant in the chat
    const otherParticipantId = user.id === thread.owner_id ? thread.helper_id : thread.owner_id;
    if (otherParticipantId) {
      supabase.from("notifications").insert({
        user_id: otherParticipantId,
        message: `💬 New message: "${content.slice(0, 60)}${content.length > 60 ? "…" : ""}"`,
        link: `/messages/${thread.id}`,
      }).then(() => {});
    }
  }
  async function sendFile(file) {
    if (!file || !thread) return;
    const path = `chat/${thread.id}/${Date.now()}-${file.name}`;
    const { error } = await supabase.storage.from("project-files").upload(path, file);
    if (!error) {
      await supabase.from("messages").insert({
        thread_id: thread.id, sender_id: user.id,
        file_path: path, file_name: file.name, file_type: file.type,
      });
    }
  }

  async function acceptOfferForCard(card, overrideAmount) {
    if (!card.offer || (deal && !["completed", "cancelled"].includes(deal.status))) return;
    // 1 free deal/order allowance before requiring ID verification
    if (dealsCount !== null && dealsCount >= 1 && currentUserProfile && currentUserProfile.verification_status !== "verified") {
      window.alert("Identity Verification Required: You've used your 1 free deal acceptance. To accept more offers and start new orders, please verify your profile with a National ID or Student ID card.");
      router.push("/profile#nid-verification-section");
      return;
    }
    const agentId = card.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id;
    const finalAmount = overrideAmount ?? card.offer.amount;
    const { data, error } = await supabase.from("deals").insert({
      thread_id: thread.id, project_id: card.id,
      owner_id: card.owner_id, helper_id: agentId, amount: finalAmount,
    }).select().single();
    if (error) {
      window.alert(error.message);
      return;
    }
    setDeal(data);
    setDealProjectTitle(card.title);

    // Notify agent that their offer was accepted
    supabase.from("notifications").insert({
      user_id: agentId,
      message: `🎉 Your offer for "${card.title}" was accepted! (${money(finalAmount)})`,
      link: `/messages/${thread.id}`,
    }).then(() => {});
  }

  async function submitCustomOffer(card, { amount, delivery_days, pitch }) {
    if (!thread) return null;
    const agentId = card.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id;
    const isAgent = user.id === agentId;

    let updatedOffer = null;
    if (card.offer?.id) {
      const { data, error } = await supabase
        .from("offers")
        .update({
          amount,
          delivery_days: delivery_days || card.offer.delivery_days || 7,
          pitch: pitch !== undefined ? pitch : (card.offer.pitch || ""),
          status: "pending",
        })
        .eq("id", card.offer.id)
        .select()
        .single();
      if (error) {
        window.alert("Failed to update offer: " + error.message);
        return null;
      }
      updatedOffer = data;
    } else {
      const { data, error } = await supabase
        .from("offers")
        .insert({
          project_id: card.id,
          agent_id: agentId,
          amount,
          delivery_days: delivery_days || 7,
          pitch: pitch || "",
          status: "pending",
        })
        .select()
        .single();
      if (error) {
        window.alert("Failed to create offer: " + error.message);
        return null;
      }
      updatedOffer = data;
    }

    // Update local card state immediately so UI and pinned bar react
    setProjectCards((cur) => ({
      ...cur,
      [card.id]: {
        ...(cur[card.id] || card),
        offer: updatedOffer,
      },
    }));

    // Send a system-style chat message notifying both parties
    const role = isAgent ? "Agent" : "Client";
    await supabase.from("messages").insert({
      thread_id: thread.id,
      sender_id: user.id,
      content: `💼 ${role} updated the offer: ${money(amount)} · ${delivery_days} day delivery${pitch ? ` · "${pitch}"` : ""}`,
    });

    // Notify the other user
    const recipientId = user.id === thread.owner_id ? thread.helper_id : thread.owner_id;
    if (recipientId) {
      supabase.from("notifications").insert({
        user_id: recipientId,
        message: `💼 ${role} updated the offer for "${card.title}" to ${money(amount)}`,
        link: `/messages/${thread.id}`,
      }).then(() => {});
    }

    return updatedOffer;
  }



  async function markComplete() {
    if (!deal) return;
    await supabase.from("deals").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", deal.id);
    await supabase.from("projects").update({ status: "completed" }).eq("id", deal.project_id);
    setDeal({ ...deal, status: "completed" });

    // Notify partner
    const partnerId = user.id === thread.owner_id ? thread.helper_id : thread.owner_id;
    if (partnerId) {
      supabase.from("notifications").insert({
        user_id: partnerId,
        message: `✅ Deal marked as completed for "${dealProjectTitle || "project"}"!`,
        link: `/messages/${thread.id}`,
      }).then(() => {});
    }
  }

  async function submitRating() {
    if (!deal || !ratingStars) return;
    setSubmittingRating(true);
    const { error } = await supabase.from("ratings").insert({
      deal_id: deal.id, rater_id: user.id, ratee_id: deal.helper_id,
      stars: ratingStars, comment: ratingComment.trim(),
    });
    if (!error) {
      const { data: agentProfile } = await supabase.from("profiles").select("rating_sum, rating_count").eq("id", deal.helper_id).single();
      await supabase.from("profiles").update({
        rating_sum: (agentProfile?.rating_sum || 0) + ratingStars,
        rating_count: (agentProfile?.rating_count || 0) + 1,
      }).eq("id", deal.helper_id);
      setRatingSubmitted(true);

      // Notify ratee
      supabase.from("notifications").insert({
        user_id: deal.helper_id,
        message: `⭐ You received a ${ratingStars}-star rating for "${dealProjectTitle || "project"}"!`,
        link: `/agents/${deal.helper_id}`,
      }).then(() => {});
    }
    setSubmittingRating(false);
  }
  const fmtListTime = (ts) => {
    if (!ts) return "";
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const yesterday = new Date();
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
    return d.toLocaleDateString([], { day: "numeric", month: "short" });
  };
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const fmtDay = (ts) => {
    const d = new Date(ts);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const sameDay = (a, b) => a.toDateString() === b.toDateString();
    if (sameDay(d, today)) return "Today";
    if (sameDay(d, yesterday)) return "Yesterday";
    return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  };

  if (user === undefined || thread === undefined) {
    return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading…</div>;
  }
  if (!thread || !user || (user.id !== thread.owner_id && user.id !== thread.helper_id)) {
    return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Conversation not found.</div>;
  }

  const otherProfile = isOwner ? thread.helper : thread.owner;
  const otherName = otherProfile?.display_name;
  const otherAvatar = otherProfile?.avatar_url;
  const dealIsOwner = deal && user.id === deal.owner_id;
  const otherRating = otherProfile?.rating_count ? (otherProfile.rating_sum / otherProfile.rating_count).toFixed(1) : null;
  const otherHasAgentProfile = otherProfile?.specialty || (otherProfile?.skills || []).length > 0 || otherProfile?.rating_count > 0;

  return (
    <div className="chat-page-height overflow-hidden px-5 md:px-8 py-4 flex flex-col">
      <button onClick={() => router.push("/messages")} className="lg:hidden shrink-0 inline-flex items-center gap-2 text-[13.5px] text-inksoft hover:text-ink mb-4">
        <IconArrowLeft size={15} /> Back to messages
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr_260px] gap-5 flex-1 min-h-0 min-w-0">

        {/* Left: conversation list, desktop only */}
        <div className="hidden lg:flex flex-col border border-line rounded-[14px] bg-surface overflow-hidden min-h-0 shadow-sm">
          <div className="px-4 py-3.5 border-b border-line font-display font-bold text-[14px] text-ink">Messages</div>
          <div className="flex-1 overflow-y-auto divide-y divide-line">
            {threadList.map((t) => {
              const tIsOwner = t.owner_id === user.id;
              const tName = tIsOwner ? t.helper?.display_name : t.owner?.display_name;
              const tAvatar = tIsOwner ? t.helper?.avatar_url : t.owner?.avatar_url;
              const active = t.id === threadId;
              return (
                <button
                  key={t.id}
                  onClick={() => router.push(`/messages/${t.id}`)}
                  className={`w-full flex items-center gap-2.5 px-3.5 py-3 text-left ${active ? "bg-accent/10" : "hover:bg-paperdim/60"}`}
                >
                  <div className="relative shrink-0">
                    <Avatar tag={initials(tName || "Agent")} size={30} src={tAvatar} />
                    {onlineIds.has(tIsOwner ? t.helper_id : t.owner_id) && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-surface"></span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12.5px] font-medium text-ink truncate">{tName || "Agent"}</span>
                      <span className="text-[10px] text-inksoft shrink-0">{fmtListTime(t.lastMsg?.created_at)}</span>
                    </div>
                    <div className="text-[11px] text-inksoft truncate mt-0.5">
                      {t.lastMsg ? (t.lastMsg.content || (t.lastMsg.project_id ? "Shared a project" : t.lastMsg.file_name ? "Attached: " + t.lastMsg.file_name : "")) : "No messages yet"}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center: conversation */}
        <div className="border border-line rounded-[14px] bg-surface flex flex-col overflow-hidden min-h-0 shadow-sm">
          <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-line shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar tag={initials(otherName || "Agent")} size={32} src={otherAvatar} />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[13.5px] font-semibold text-ink truncate">{otherName || "Agent"}</span>
                  <span className="shrink-0"><OnlineDot online={otherIsOnline} /></span>
                  <button
                    type="button"
                    onClick={() => router.push(`/post?thread=${thread.id}&agent=${otherId}&name=${encodeURIComponent(otherName || "Agent")}`)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-accent/10 text-accent hover:bg-accent hover:text-paper border border-accent/25 transition-all shadow-sm shrink-0"
                    title={`Create a project discussed with ${otherName || "this user"}`}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    <span>Create Project</span>
                  </button>
                </div>
                {deal && (
                  <div className="text-[11.5px] text-accent truncate">
{{ completed: "Deal completed", cancelled: "Deal cancelled", disputed: "Under review", awaiting_payment: "Awaiting payment" }[deal.status] || "Deal accepted"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Sticky pinned offer bar — shows the active project offer at the top of the chat */}
          {(() => {
            const firstProjectMsg = messages.find(m => m.project_id);
            const pinnedCard = firstProjectMsg ? projectCards[firstProjectMsg.project_id] : null;
            if (!pinnedCard || pinnedCard.missing) return null;
            const agentId = thread
              ? (pinnedCard.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id)
              : null;
            const isOwnerPin = user.id === pinnedCard.owner_id;
            const isAgentPin = user.id === agentId;
            const dealPin = deal && deal.project_id === pinnedCard.id && ["accepted", "completed"].includes(deal.status);
            const canAcceptPin = isOwnerPin && pinnedCard.offer && ["pending", "shortlisted"].includes(pinnedCard.offer.status) && (!deal || ["completed", "cancelled"].includes(deal.status));
            return (
              <div className="shrink-0 mx-0 px-5 py-2.5 border-b border-line bg-surface/95 backdrop-blur-sm flex items-center gap-3 min-w-0">
                {/* Project name + offer amount */}
                <button
                  onClick={() => router.push(`/projects/${pinnedCard.id}`)}
                  className="flex items-center gap-2 min-w-0 flex-1 group"
                >
                  <div className="w-7 h-7 rounded-[6px] overflow-hidden border border-line shrink-0 bg-paperdim flex items-center justify-center">
                    {pinnedCard.imageUrl
                      ? <img src={pinnedCard.imageUrl} className="w-full h-full object-cover" alt="" />
                      : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-inksoft">
                          <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>
                        </svg>
                    }
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-semibold text-ink truncate group-hover:text-accent transition-colors leading-tight">{pinnedCard.title}</div>
                    {pinnedCard.offer ? (
                      <div className="flex items-center gap-1.5 text-[10px] text-inksoft">
                        <span className="font-mono font-semibold text-accent">{money(pinnedCard.offer.amount)}</span>
                        {pinnedCard.offer.delivery_days && (
                          <>
                            <span className="text-line">·</span>
                            <span className="flex items-center gap-0.5">
                              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                              {pinnedCard.offer.delivery_days}d
                            </span>
                          </>
                        )}
                        {pinnedCard.offer.status && (
                          <>
                            <span className="text-line">·</span>
                            <span className={`capitalize ${pinnedCard.offer.status === "shortlisted" ? "text-amber-500" : pinnedCard.offer.status === "accepted" ? "text-emerald-500" : ""}`}>{pinnedCard.offer.status}</span>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="text-[10px] text-inksoft">{pinnedCard.category}</div>
                    )}
                  </div>
                </button>

                {/* Action pills */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {dealPin ? (
                    <span className="flex items-center gap-1 text-[10.5px] font-semibold text-emerald-500 px-2.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10">
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      {deal.status === "completed" ? "Completed" : "Active deal"}
                    </span>
                  ) : (
                    <>
                      {canAcceptPin && (
                        <button
                          onClick={() => acceptOfferForCard(pinnedCard)}
                          className="btn-press text-[10.5px] font-semibold px-3 py-1.5 rounded-[8px] bg-ink text-paper hover:bg-accent transition-colors whitespace-nowrap"
                        >
                          Accept {money(pinnedCard.offer.amount)}
                        </button>
                      )}
                      {(isAgentPin || isOwnerPin) && pinnedCard.offer && (
                        <button
                          onClick={() => {
                            const el = document.querySelector("[data-offer-card]");
                            el?.scrollIntoView({ behavior: "smooth", block: "center" });
                          }}
                          className="btn-press text-[10.5px] font-medium px-2.5 py-1.5 rounded-[8px] border border-line text-inksoft hover:border-accent hover:text-accent transition-colors whitespace-nowrap flex items-center gap-1"
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                          </svg>
                          Edit
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          <div ref={messagesContainerRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-3 min-h-[140px]">
            {messages.length === 0 && (
              <p className="text-[13px] text-inksoft text-center mt-10">No messages yet — say hello.</p>
            )}
          {messages.map((m, i) => {
            const mine = m.sender_id === user.id;
            const fileUrl = m.file_path ? supabase.storage.from("project-files").getPublicUrl(m.file_path).data.publicUrl : null;
            const isImage = m.file_type?.startsWith("image/");

            const showDateDivider = i === 0 || fmtDay(m.created_at) !== fmtDay(messages[i - 1].created_at);
            const isLastMineMessage = mine && messages.slice(i + 1).every((later) => later.sender_id !== user.id);

            return (
              <div key={m.id}>
                {showDateDivider && (
                  <div className="flex items-center gap-3 my-4">
                    <div className="flex-1 h-px bg-line"></div>
                    <span className="text-[10.5px] font-mono text-inksoft uppercase tracking-wide">{fmtDay(m.created_at)}</span>
                    <div className="flex-1 h-px bg-line"></div>
                  </div>
                )}
                {m.project_id ? (
                  <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`} data-offer-card>
                    <ProjectCardMessage
                      card={projectCards[m.project_id]}
                      currentUserId={user.id}
                      thread={thread}
                      deal={deal}
                      onClick={() => router.push(`/projects/${m.project_id}`)}
                      onAccept={acceptOfferForCard}
                      onCustomOffer={submitCustomOffer}
                    />
                  </div>
                ) : (
                    <MessageRow m={m} mine={mine} allMessages={messages} onReply={(msg) => { setReplyingTo(msg); inputRef.current?.focus(); }}>
                    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                      {fileUrl ? (
                        isImage ? (
                          <a href={fileUrl} target="_blank" rel="noopener noreferrer" className="block rounded-[8px] overflow-hidden border border-line">
                            <img src={fileUrl} alt={m.file_name} className="max-w-full h-auto max-h-64 object-cover" />
                          </a>
                        ) : (
                          <a href={fileUrl} target="_blank" rel="noopener noreferrer"
                            className={`flex items-center gap-2 px-4 py-2.5 rounded-[8px] text-[13px] ${mine ? "bg-ink text-paper rounded-br-[2px]" : "bg-paperdim text-ink rounded-bl-[2px]"}`}>
                            <span className="truncate">{m.file_name}</span>
                          </a>
                        )
                      ) : (
                        <div className={`px-4 py-2.5 rounded-[8px] text-[13.5px] leading-relaxed break-words ${mine ? "bg-ink text-paper rounded-br-[2px]" : "bg-paperdim text-ink rounded-bl-[2px]"}`}>
                          {m.content}
                        </div>
                      )}
                      <span className="text-[10.5px] text-inksoft mt-1 px-1">
                        {fmtTime(m.created_at)}
                        {isLastMineMessage && (m.read_at ? " · Seen" : " · Sent")}
                      </span>
                    </div>
                  </MessageRow>
                )}
              </div>
            );
          })}
            {otherTyping && (
              <div className="flex items-center gap-1.5 text-[12.5px] text-inksoft px-1">
                <span className="flex gap-0.5">
                  <span className="w-1.5 h-1.5 bg-inksoft rounded-full animate-bounce" style={{ animationDelay: "0ms" }}></span>
                  <span className="w-1.5 h-1.5 bg-inksoft rounded-full animate-bounce" style={{ animationDelay: "150ms" }}></span>
                  <span className="w-1.5 h-1.5 bg-inksoft rounded-full animate-bounce" style={{ animationDelay: "300ms" }}></span>
                </span>
                {otherName} is typing
              </div>
            )}
            <div ref={bottomRef}></div>
          </div>

          {deal && (
            <DealPanel
              key={deal.id}
              deal={deal}
              user={user}
              supabase={supabase}
              otherName={otherName}
              onMarkComplete={markComplete}
              onDealChange={setDeal}
            />
          )}

          {replyingTo && (
            <div className="flex items-center justify-between gap-2 px-5 py-2 border-t border-line bg-paperdim/50 shrink-0">
              <div className="min-w-0">
                <div className="text-[10.5px] text-accent font-medium">
                  Replying to {replyingTo.sender_id === user.id ? "yourself" : otherName}
                </div>
                <div className="text-[12px] text-inksoft truncate">
                  {replyingTo.content || (replyingTo.file_name ? "Attached: " + replyingTo.file_name : "a message")}
                </div>
              </div>
              <button onClick={() => setReplyingTo(null)} className="shrink-0 text-inksoft hover:text-ink text-[14px]">✕</button>
            </div>
          )}

          <div className="flex items-center gap-2 px-5 pt-4 border-t border-line shrink-0" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
            <input
              type="file"
              id="chatFileInput"
              className="hidden"
              onChange={(e) => { if (e.target.files[0]) sendFile(e.target.files[0]); e.target.value = ""; }}
            />
            <label htmlFor="chatFileInput" className="btn-press shrink-0 w-11 h-11 rounded-[4px] border border-line flex items-center justify-center cursor-pointer text-inksoft hover:text-ink hover:border-ink">
              📎
            </label>
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                const now = Date.now();
                if (channelRef.current && now - lastTypingSentRef.current > 1500) {
                  lastTypingSentRef.current = now;
                  channelRef.current.send({ type: "broadcast", event: "typing", payload: { user_id: user.id } });
                }
              }}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              placeholder="Write a message…"
              className="flex-1 min-w-0 h-11 px-4 rounded-[4px] border border-line text-[13.5px] text-ink placeholder:text-inksoft/70"
            />
            <button onClick={sendMessage} className="btn-press w-11 h-11 rounded-[4px] bg-ink text-paper hover:bg-accent flex items-center justify-center shrink-0">
              →
            </button>
          </div>
        </div>

        {/* Right: the other person's info, desktop only */}
        <div className="hidden lg:block border border-line rounded-[14px] bg-surface p-5 overflow-y-auto min-h-0 shadow-sm">
          <div className="flex flex-col items-center text-center">
            <Avatar tag={initials(otherName || "Agent")} size={64} src={otherAvatar} />
            <h3 className="font-display font-bold text-[16px] text-ink mt-3">{otherName || "Agent"}</h3>
            {otherProfile?.specialty && <p className="text-[12.5px] text-accent mt-1">{otherProfile.specialty}</p>}
          <div className="mt-1.5"><OnlineDot online={otherIsOnline} /></div>
            <div className="mt-3 w-full"><ReportButton type="user" targetId={otherId} supabase={supabase} viewerId={user.id} ownerId={null} label="Report this person" /></div>
          </div>
          {otherHasAgentProfile ? (
            <>
              <div className="flex items-center justify-center gap-6 mt-5 pt-5 border-t border-line">
                <div className="text-center">
                  <div className="flex items-center justify-center gap-1 text-[15px] font-display font-bold text-ink">
                    <IconStar size={13} className="text-[var(--amber,#D7A354)]" /> {otherRating || "New"}
                  </div>
                  <div className="text-[10.5px] text-inksoft mt-0.5">Rating</div>
                </div>
                <div className="text-center">
                  <div className="text-[15px] font-display font-bold text-ink">{otherProfile?.completed_count || 0}</div>
                  <div className="text-[10.5px] text-inksoft mt-0.5">Completed</div>
                </div>
              </div>

              {(otherProfile?.skills || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 justify-center mt-5">
                  {otherProfile.skills.map((s) => (
                    <span key={s} className="text-[11px] text-inksoft bg-paperdim px-2 py-0.5 rounded-[3px] border border-line">{s}</span>
                  ))}
                </div>
              )}

              {/* Skill Scores (Compact) */}
              {otherSkillScores.length > 0 && (
                <div className="mt-4 pt-4 border-t border-line text-left">
                  <div className="text-[10.5px] uppercase font-mono tracking-wider text-inksoft mb-2">
                    Top Skills
                  </div>
                  <SkillScores scores={otherSkillScores} variant="compact" />
                </div>
              )}

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => router.push(`/post?thread=${thread.id}&agent=${otherId}&name=${encodeURIComponent(otherName || "Agent")}`)}
                  className="w-full inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold py-2 px-3 rounded-[6px] border border-accent/40 text-accent hover:bg-accent hover:text-paper bg-accent/5 transition-colors"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  Create Project
                </button>
                <SecondaryButton className="w-full" onClick={() => router.push(`/agents/${otherId}`)}>
                  View Full Profile
                </SecondaryButton>
              </div>
            </>
          ) : (
            <div className="mt-5 pt-5 border-t border-line space-y-3 text-center">
              <p className="text-[12.5px] text-inksoft">
                No public agent profile yet.
              </p>
              <button
                type="button"
                onClick={() => router.push(`/post?thread=${thread.id}&agent=${otherId}&name=${encodeURIComponent(otherName || "Agent")}`)}
                className="w-full inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold py-2 px-3 rounded-[6px] border border-accent/40 text-accent hover:bg-accent hover:text-paper bg-accent/5 transition-colors"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Create Project
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

function ProjectCardMessage({ card, currentUserId, thread, deal, onClick, onAccept, onCustomOffer }) {
  const [mode, setMode] = useState("idle"); // "idle" | "edit" | "counter"
  const [draftAmount, setDraftAmount] = useState("");
  const [draftDays, setDraftDays] = useState("");
  const [draftPitch, setDraftPitch] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (card?.offer) {
      if (card.offer.amount) setDraftAmount(card.offer.amount);
      if (card.offer.delivery_days) setDraftDays(card.offer.delivery_days);
      if (card.offer.pitch) setDraftPitch(card.offer.pitch);
    }
  }, [card?.offer?.amount, card?.offer?.delivery_days, card?.offer?.pitch]);

  if (!card) {
    return <div className="w-80 h-28 rounded-[14px] border border-line bg-paperdim animate-pulse" />;
  }
  if (card.missing) {
    return (
      <div className="w-80 rounded-[14px] border border-line bg-paperdim px-4 py-3 text-[12.5px] text-inksoft">
        This project is no longer available.
      </div>
    );
  }

  const agentId = thread
    ? (card.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id)
    : null;
  const isAgent = currentUserId === agentId;
  const isOwner = currentUserId === card.owner_id;
  const dealIsForThisCard = deal && deal.project_id === card.id && ["accepted", "completed"].includes(deal.status);
  const canAccept = isOwner && card.offer && ["pending", "shortlisted"].includes(card.offer.status) && (!deal || ["completed", "cancelled"].includes(deal.status));
  const hasOffer = !!card.offer;
  const fee = card.offer ? Math.round(card.offer.amount * 0.1) : 0;
  const clientPays = card.offer ? card.offer.amount : 0;
  const agentGets = card.offer ? clientPays - fee : 0;

  async function handleSaveCustomOffer() {
    const amt = parseInt(draftAmount, 10);
    const days = parseInt(draftDays, 10);
    if (!amt || amt <= 0 || !days || days <= 0) return;
    setSaving(true);
    await onCustomOffer(card, { amount: amt, delivery_days: days, pitch: draftPitch.trim() });
    setSaving(false);
    setMode("idle");
  }

  async function handleConfirmCounter() {
    const amt = parseInt(draftAmount, 10);
    const days = parseInt(draftDays, 10);
    if (!amt || amt <= 0) return;
    setSaving(true);
    await onCustomOffer(card, {
      amount: amt,
      delivery_days: days || card.offer?.delivery_days || 7,
      pitch: card.offer?.pitch || "",
    });
    setSaving(false);
    setMode("idle");
  }

  function openEdit() {
    setDraftAmount(card.offer?.amount || "");
    setDraftDays(card.offer?.delivery_days || "");
    setDraftPitch(card.offer?.pitch || "");
    setMode("edit");
  }
  function openCounter() {
    setDraftAmount(card.offer?.amount || "");
    setDraftDays(card.offer?.delivery_days || "");
    setMode("counter");
  }

  // Shared SVG icons
  const IconEdit = () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
  const IconPlus = () => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );

  return (
    <div className="w-80 sm:w-[340px] rounded-[16px] border border-line bg-surface shadow-md overflow-hidden">

      {/* Header strip */}
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-line">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
          </span>
          <span className="text-[10.5px] font-mono font-semibold uppercase tracking-widest text-inksoft">Project Offer</span>
        </div>
        {card.offer?.status && (
          <span className={`text-[9.5px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
            card.offer.status === "shortlisted" ? "border-amber-400/50 text-amber-500 bg-amber-400/10" :
            card.offer.status === "accepted" ? "border-emerald-400/50 text-emerald-500 bg-emerald-400/10" :
            "border-line text-inksoft bg-paperdim"
          }`}>{card.offer.status}</span>
        )}
      </div>

      {/* Clickable project info */}
      <button onClick={onClick} className="text-left w-full block px-4 pt-3 pb-2 hover:bg-paperdim/50 transition-colors">
        {card.imageUrl && (
          <div className="relative w-full h-24 rounded-[8px] overflow-hidden mb-3">
            <img src={card.imageUrl} alt={card.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
          </div>
        )}
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-[10px] font-medium px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-inksoft">{card.category}</span>
          <span className="text-[12px] font-mono font-semibold text-accent whitespace-nowrap">{budgetLabel(card)}</span>
        </div>
        <h4 className="font-display font-bold text-[14px] text-ink leading-snug">{card.title}</h4>
        <div className="flex items-center justify-between gap-2 mt-1.5 text-[11px] text-inksoft">
          <span className="flex items-center gap-1">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
            </svg>
            {card.deadline}
          </span>
          {card.location && (
            <span className="flex items-center gap-1 truncate">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" /><circle cx="12" cy="10" r="3" />
              </svg>
              <span className="truncate">{card.location}</span>
            </span>
          )}
        </div>
        {negotiableLabel(card) && (
          <span className="inline-block mt-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft">{negotiableLabel(card)}</span>
        )}
      </button>

      {/* Offer summary box */}
      {hasOffer && mode === "idle" && (
        <div className="mx-4 mb-3 rounded-[10px] border border-line bg-paperdim/60 p-3 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Agreed Offer</span>
            {card.offer.delivery_days && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-accent">
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
                {card.offer.delivery_days}d delivery
              </span>
            )}
          </div>
          <div className="text-[18px] font-display font-bold text-ink">{money(clientPays)}</div>
          <div className="space-y-0.5 pt-1 border-t border-line/60">
            <div className="flex justify-between text-[10.5px] text-inksoft">
              <span>Platform fee (10%)</span>
              <span className="text-red-400 font-mono">−{money(fee)}</span>
            </div>
            <div className="flex justify-between text-[10.5px] font-semibold text-ink">
              <span>Agent receives</span>
              <span className="font-mono text-emerald-500">{money(agentGets)}</span>
            </div>
          </div>
          {card.offer.pitch?.trim() ? (
            <p className="text-[11px] text-inksoft italic border-t border-line/60 pt-1.5 leading-relaxed">"{card.offer.pitch.trim()}"</p>
          ) : null}
        </div>
      )}

      {/* Edit offer form (agent) */}
      {mode === "edit" && (
        <div className="mx-4 mb-3 rounded-[10px] border border-accent/30 bg-accent/5 p-3 space-y-2.5">
          <div className="text-[11px] font-semibold text-accent uppercase tracking-wide">Update Offer Terms</div>
          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <label className="text-[10px] text-inksoft mb-1 block">Amount (৳)</label>
              <input type="number" value={draftAmount} onChange={e => setDraftAmount(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface"
                placeholder="e.g. 20000" />
            </div>
            <div className="w-20 shrink-0">
              <label className="text-[10px] text-inksoft mb-1 block">Delivery days</label>
              <input type="number" value={draftDays} onChange={e => setDraftDays(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface"
                placeholder="7" />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-inksoft mb-1 block">Scope / Notes</label>
            <textarea rows={2} value={draftPitch} onChange={e => setDraftPitch(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface resize-none leading-relaxed"
              placeholder="e.g. Includes 3 renders + 2 revisions…" />
          </div>
          <div className="flex gap-2">
            <button onClick={() => setMode("idle")} className="flex-1 h-8 rounded-[6px] border border-line text-[12px] text-inksoft hover:text-ink hover:border-ink transition-colors">
              Cancel
            </button>
            <button onClick={handleSaveCustomOffer} disabled={saving}
              className="flex-1 h-8 rounded-[6px] bg-accent text-white text-[12px] font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity">
              {saving ? "Saving…" : "Send Updated Offer"}
            </button>
          </div>
        </div>
      )}

      {/* Counter-offer form (client) */}
      {mode === "counter" && (
        <div className="mx-4 mb-3 rounded-[10px] border border-amber-400/30 bg-amber-400/5 p-3 space-y-2.5">
          <div className="text-[11px] font-semibold text-amber-500 uppercase tracking-wide">Propose Custom Terms</div>
          <div className="flex gap-2">
            <div className="flex-1 min-w-0">
              <label className="text-[10px] text-inksoft mb-1 block">Your offer (৳)</label>
              <input type="number" value={draftAmount} onChange={e => setDraftAmount(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface"
                placeholder="e.g. 18000" />
            </div>
            <div className="w-20 shrink-0">
              <label className="text-[10px] text-inksoft mb-1 block">Delivery days</label>
              <input type="number" value={draftDays} onChange={e => setDraftDays(e.target.value)}
                className="w-full h-8 px-2.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface"
                placeholder="7" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setMode("idle")} className="flex-1 h-8 rounded-[6px] border border-line text-[12px] text-inksoft hover:text-ink hover:border-ink transition-colors">
              Cancel
            </button>
            <button onClick={handleConfirmCounter} disabled={saving}
              className="flex-1 h-8 rounded-[6px] bg-ink text-paper text-[12px] font-semibold hover:bg-accent disabled:opacity-50 transition-colors">
              {saving ? "Confirming…" : "Confirm"}
            </button>
          </div>
        </div>
      )}

      {/* Deal status banner */}
      {dealIsForThisCard && (
        <div className="mx-4 mb-3 px-3 py-2 rounded-[8px] bg-emerald-500/10 border border-emerald-500/30 text-[11.5px] text-emerald-600 font-semibold flex items-center gap-1.5">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          {deal.status === "completed" ? "Deal completed" : "Deal accepted — work in progress"}
        </div>
      )}

      {/* Action buttons */}
      {!dealIsForThisCard && mode === "idle" && (
        <div className="px-4 pb-4 space-y-2">
          {canAccept && (
            <button
              onClick={() => onAccept(card)}
              className="btn-press w-full rounded-[10px] bg-ink text-paper font-semibold text-[13px] py-2.5 hover:bg-accent transition-colors border border-transparent"
            >
              Accept Offer — {money(clientPays)} (10% fee)
            </button>
          )}
          {canAccept && (
            <button onClick={openCounter}
              className="btn-press w-full rounded-[10px] border border-line text-inksoft font-medium text-[12px] py-2 hover:border-accent hover:text-accent transition-colors flex items-center justify-center gap-1.5">
              <IconEdit /> Propose Custom Terms
            </button>
          )}
          {isAgent && hasOffer && (
            <button onClick={openEdit}
              className="btn-press w-full rounded-[10px] border border-line text-inksoft font-medium text-[12px] py-2 hover:border-accent hover:text-accent transition-colors flex items-center justify-center gap-1.5">
              <IconEdit /> Modify / Update Offer
            </button>
          )}
          {isAgent && !hasOffer && (
            <button onClick={openEdit}
              className="btn-press w-full rounded-[10px] bg-accent text-white font-semibold text-[12.5px] py-2.5 hover:opacity-90 transition-opacity flex items-center justify-center gap-1.5">
              <IconPlus /> Send Custom Offer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MessageRow({ m, mine, allMessages, onReply, children }) {
  const [dragX, setDragX] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const touchStartX = useRef(null);
  const wrapperRef = useRef(null);
  const SWIPE_THRESHOLD = 60;

  const repliedMsg = m.reply_to_id ? allMessages.find((x) => x.id === m.reply_to_id) : null;

  useEffect(() => {
    if (!menuOpen) return;
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  function handleTouchStart(e) {
    touchStartX.current = e.touches[0].clientX;
  }
  function handleTouchMove(e) {
    if (touchStartX.current === null) return;
    const delta = e.touches[0].clientX - touchStartX.current;
    if (mine && delta < 0) {
      setDragX(Math.max(delta, -70));
    } else if (!mine && delta > 0) {
      setDragX(Math.min(delta, 70));
    }
  }
  function handleTouchEnd() {
    if (mine && dragX <= -SWIPE_THRESHOLD) onReply(m);
    if (!mine && dragX >= SWIPE_THRESHOLD) onReply(m);
    setDragX(0);
    touchStartX.current = null;
  }

  const indicatorOpacity = Math.min(Math.abs(dragX) / SWIPE_THRESHOLD, 1);

  return (
    <div className={`relative flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`absolute inset-y-0 ${mine ? "right-1" : "left-1"} flex items-center text-accent sm:hidden pointer-events-none`}
        style={{ opacity: indicatorOpacity }}
      >
        ↩
      </div>

      <div
        ref={wrapperRef}
        className="relative max-w-[55%]"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          style={{ transform: `translateX(${dragX}px)`, transition: dragX === 0 ? "transform .2s ease" : "none" }}
        >
          {repliedMsg && (
            <div className="mb-1 px-2.5 py-1.5 rounded-[6px] bg-paperdim/70 border-l-2 border-accent text-[11px] text-inksoft">
              {repliedMsg.content
                ? (repliedMsg.content.length > 60 ? repliedMsg.content.slice(0, 60) + "…" : repliedMsg.content)
                : repliedMsg.file_name ? "Attached: " + repliedMsg.file_name : "a message"}
            </div>
          )}
          {children}
        </div>

        <div className={`hidden sm:block absolute top-0 ${mine ? "-left-9" : "-right-9"}`}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className={`flex items-center justify-center w-7 h-7 rounded-full border border-line bg-surface text-inksoft hover:text-ink transition-opacity ${hovered || menuOpen ? "opacity-100" : "opacity-0"}`}
          >
            +
          </button>
        </div>

        {menuOpen && (
          <div className={`hidden sm:block absolute top-9 ${mine ? "right-0" : "left-0"} w-32 bg-surface border border-line rounded-[6px] shadow-xl z-20 overflow-hidden`}>
            <button
              onClick={() => { onReply(m); setMenuOpen(false); }}
              className="w-full text-left px-3 py-2 text-[12.5px] text-ink hover:bg-paperdim/60"
            >
              ↩ Reply
            </button>
          </div>
        )}
      </div>
    </div>
  );
}