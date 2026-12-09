"use client";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";
import { Avatar, money, initials, IconArrowLeft, IconStar, SecondaryButton, OnlineDot, CATEGORIES } from "../../../components/ui";
import { useOnline, useOnlineSet } from "../../../lib/presence";
import { budgetLabel, negotiableLabel } from "../../../lib/format";
import DealPanel from "../../../components/DealPanel";
import DealPayment from "../../../components/DealPayment";
import ReportButton from "../../../components/ReportButton";
import SkillScores from "../../../components/SkillScores";
import { detectBlockedContact, maskBlockedContacts } from "../../../lib/contactFilter";

/**
 * Determine which participant sent (or last countered) the active offer for a project card.
 * For public projects, clicking "Chat" inserts a `content: null` project-card link whose
 * sender_id is whoever opened the chat, so we only override `card.offer.agent_id` when
 * an explicit counter-offer/update ("💼 ...") message exists in the thread.
 */
function getOfferProposerId(card, messages) {
  if (!card) return null;
  const isDirect = card.status === "direct";
  const explicitOfferMsgs = (messages || []).filter((m) => {
    if (!m.content || !m.content.startsWith("💼")) return false;
    if (m.project_id && m.project_id === card.id) return true;
    if (card.title && m.content.includes(`"${card.title}"`)) return true;
    return false;
  });
  if (explicitOfferMsgs.length > 0) {
    return explicitOfferMsgs[explicitOfferMsgs.length - 1].sender_id;
  }
  if (!isDirect && card.offer?.agent_id) {
    return card.offer.agent_id;
  }
  const cardMsgs = (messages || []).filter((m) => m.content === null && m.project_id === card.id);
  const lastCardMsg = cardMsgs.length > 0 ? cardMsgs[cardMsgs.length - 1] : null;
  return lastCardMsg?.sender_id || card.offer?.agent_id || card.owner_id;
}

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
  const [cancelledProjectIds, setCancelledProjectIds] = useState(() => new Set());
  const [dealProjectTitle, setDealProjectTitle] = useState("");
  const [text, setText] = useState("");
  const [contactWarning, setContactWarning] = useState("");
  const [otherTyping, setOtherTyping] = useState(false);
  const [otherSkillScores, setOtherSkillScores] = useState([]);
  const [priorDealsByUserId, setPriorDealsByUserId] = useState({});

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
  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [projectForm, setProjectForm] = useState({
    title: "",
    category: "3D Rendering",
    amount: "",
    delivery_days: "7",
    description: "",
  });
  const [creatingProject, setCreatingProject] = useState(false);
  const [projectModalError, setProjectModalError] = useState("");
  const [threadList, setThreadList] = useState([]);
  const [replyingTo, setReplyingTo] = useState(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
   const forceScrollRef = useRef(false);
  const didInitialScrollRef = useRef(false);

  // Active project & deal evaluation for creating new projects
  const latestProjectMsg = [...messages].reverse().find((m) => m.project_id && projectCards[m.project_id] && !projectCards[m.project_id].missing);
  const activeProjectId = latestProjectMsg?.project_id || thread?.project_id;
  const activeCard = activeProjectId ? projectCards[activeProjectId] : null;

  // Unless the previous project is cancelled or completed, new projects cannot be created
  const hasActiveDeal = deal && !["completed", "cancelled"].includes(deal.status);
  const hasPendingOffer = !hasActiveDeal && activeCard && activeCard.offer && ["pending", "shortlisted"].includes(activeCard.offer.status);
  const isCreateProjectBlocked = hasActiveDeal || hasPendingOffer;
  const createProjectBlockedReason = hasActiveDeal
    ? `An active project ("${dealProjectTitle || "Current project"}") is in progress. Complete or cancel it before creating a new project.`
    : hasPendingOffer
    ? `A project offer ("${activeCard?.title || "Pending offer"}") is already awaiting confirmation. Complete, modify, or decline it first.`
    : null;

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
          .select("display_name, verification_status")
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
    const loadPriorDeals = () => {
      const uids = [thread.owner_id, thread.helper_id].filter(Boolean);
      if (!uids.length) return;
      supabase
        .from("deals")
        .select("helper_id")
        .in("helper_id", uids)
        .neq("status", "cancelled")
        .then(({ data }) => {
          const counts = {};
          (data || []).forEach((d) => {
            counts[d.helper_id] = (counts[d.helper_id] || 0) + 1;
          });
          setPriorDealsByUserId(counts);
        });
    };
    const loadDeal = () => {
      loadPriorDeals();
      supabase.from("deals").select("*").eq("thread_id", thread.id).order("created_at", { ascending: false })
        .then(({ data }) => {
          const allDeals = data || [];
          const latest = allDeals[0] || null;
          setDeal((prev) => {
            if (prev && latest && prev.id === latest.id && prev.status === "cancelled" && latest.status !== "cancelled") {
              return prev;
            }
            return latest;
          });
          setCancelledProjectIds(
            new Set(allDeals.filter((d) => d.status === "cancelled" && d.project_id).map((d) => d.project_id))
          );
          if (latest) {
            supabase.from("ratings").select("id").eq("deal_id", latest.id).maybeSingle()
              .then(({ data: existingRating }) => setRatingSubmitted(!!existingRating));
            supabase.from("projects").select("title").eq("id", latest.project_id).single()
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
          setMessages((prev) => (prev.some((m) => m.id === payload.new.id) ? prev : [...prev, payload.new]));
          if (payload.new.sender_id !== user.id) {
            supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("id", payload.new.id).then(() => {});
          }
          if (payload.new.content?.includes("Payment confirmed by platform") || payload.new.content?.includes("[CANCEL_")) {
            loadDeal();
          }
          if (payload.new.content?.startsWith("💼")) {
            // Partner updated the offer, reload offers for cards
            const otherAgentId = thread.owner_id === user.id ? thread.helper_id : thread.owner_id;
            const pids = [...new Set(messages.concat(payload.new).filter((m) => m.project_id).map((m) => m.project_id))];
            pids.forEach(async (pid) => {
              const { data: updatedOffer } = await supabase
                .from("offers")
                .select("*")
                .eq("project_id", pid)
                .eq("agent_id", otherAgentId)
                .maybeSingle();
              if (updatedOffer) {
                setProjectCards((cur) => cur[pid] ? { ...cur, [pid]: { ...cur[pid], offer: updatedOffer } } : cur);
              }
            });
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deals" },
        (payload) => {
          if (payload.new?.thread_id === thread.id || payload.old?.thread_id === thread.id) {
            loadDeal();
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payments" },
        () => {
          loadDeal();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "offers" },
        (payload) => {
          const changed = payload.new || payload.old;
          if (changed?.project_id) {
            const pid = changed.project_id;
            const otherAgentId = thread.owner_id === user.id ? thread.helper_id : thread.owner_id;
            if (changed.agent_id === otherAgentId) {
              setProjectCards((cur) => cur[pid] ? { ...cur, [pid]: { ...cur[pid], offer: payload.new || null } } : cur);
            }
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "deal_requests" },
        () => {
          loadDeal();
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
      .filter((id) => !projectCards[id] || projectCards[id].missing);
    if (missingIds.length === 0) return;

    (async () => {
      for (const pid of missingIds) {
        const { data: proj, error: projErr } = await supabase
          .from("projects")
          .select("id, title, category, budget, budget_min, budget_max, budget_negotiable, location, deadline, owner_id, status, description")
          .eq("id", pid)
          .maybeSingle();
        if (projErr || !proj) {
          // Retry once after 1.5s to handle race conditions (project insert propagation delay)
          await new Promise((r) => setTimeout(r, 1500));
          const { data: retryProj } = await supabase
            .from("projects")
            .select("id, title, category, budget, budget_min, budget_max, budget_negotiable, location, deadline, owner_id, status, description")
            .eq("id", pid)
            .maybeSingle();
          if (!retryProj) {
            console.warn("Project card not found after retry", pid);
            setProjectCards((cur) => ({ ...cur, [pid]: { missing: true } }));
            continue;
          }
          // Retry succeeded
          const agentId2 = retryProj.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id;
          const { data: offer2 } = await supabase.from("offers").select("*").eq("project_id", pid).eq("agent_id", agentId2).maybeSingle();
          const eff2 = offer2 || (retryProj.budget ? { project_id: pid, agent_id: agentId2, amount: retryProj.budget, delivery_days: parseInt(retryProj.deadline, 10) || 7, pitch: retryProj.description || "", status: "pending" } : null);
          setProjectCards((cur) => ({ ...cur, [pid]: { ...retryProj, imageUrl: null, offer: eff2 } }));
          continue;
        }
        const { data: file } = await supabase.from("project_files").select("file_path").eq("project_id", pid).limit(1).maybeSingle();
        const imageUrl = file ? supabase.storage.from("project-files").getPublicUrl(file.file_path).data.publicUrl : null;
        const agentId = proj.owner_id === thread.owner_id ? thread.helper_id : thread.owner_id;
        const { data: offer } = await supabase.from("offers").select("*").eq("project_id", pid).eq("agent_id", agentId).maybeSingle();
        const effectiveOffer = offer || (proj.budget ? {
          project_id: pid,
          agent_id: agentId,
          amount: proj.budget,
          delivery_days: proj.deadline ? (parseInt(proj.deadline, 10) || 7) : 7,
          pitch: proj.description || "",
          status: "pending",
        } : null);
        setProjectCards((cur) => ({ ...cur, [pid]: { ...proj, imageUrl, offer: effectiveOffer } }));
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
    const check = detectBlockedContact(content);
    if (check.blocked) {
      setContactWarning(check.message);
      return;
    }
    setContactWarning("");
    const replyId = replyingTo?.id || null;
    setText("");
    setReplyingTo(null);
    forceScrollRef.current = true;
    const { error: sendErr } = await supabase
      .from("messages")
      .insert({ thread_id: thread.id, sender_id: user.id, content, reply_to_id: replyId });
    if (sendErr) {
      setText(content);
      setContactWarning(sendErr.message || "Message blocked. Please keep all deals on Plinth.");
      return;
    }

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
    const finalAmount = overrideAmount ?? card.offer?.amount ?? card.budget;
    if (!finalAmount) return;
    // Prevent re-accepting if this exact project already has an active ongoing deal
    if (deal && deal.project_id === card.id && !["completed", "cancelled"].includes(deal.status)) return;
    // Prevent re-accepting an offer that was already cancelled in this conversation
    if (
      cancelledProjectIds.has(card.id) ||
      (deal && deal.project_id === card.id && deal.status === "cancelled") ||
      card.offer?.status === "declined"
    ) {
      window.alert("This offer was cancelled and cannot be accepted again by the same person.");
      return;
    }
    if (thread?.id) {
      const { data: prevCancelled } = await supabase
        .from("deals")
        .select("id")
        .eq("thread_id", thread.id)
        .eq("project_id", card.id)
        .eq("status", "cancelled")
        .limit(1);
      if (prevCancelled && prevCancelled.length > 0) {
        setCancelledProjectIds((prev) => new Set([...prev, card.id]));
        window.alert("This offer was cancelled and cannot be accepted again by the same person.");
        return;
      }
    }
    // 1 free deal/order allowance before requiring ID verification
    if (dealsCount !== null && dealsCount >= 1 && currentUserProfile && currentUserProfile.verification_status !== "verified") {
      window.alert("Identity Verification Required: You've used your 1 free deal acceptance. To accept more offers and start new orders, please verify your profile with a National ID or Student ID card.");
      router.push("/profile#nid-verification-section");
      return;
    }

    // The project poster (card.owner_id) is always the client who pays.
    // The architect/agent who sent the offer is always the helper who receives payment.
    // We determine helperId as whoever in the thread is NOT the project poster.
    const projectOwnerId = card.owner_id; // the person who posted the project — always the payer
    const ownerId = projectOwnerId;
    const helperId = thread
      ? (thread.owner_id === projectOwnerId ? thread.helper_id : thread.owner_id)
      : (card.owner_id === user.id ? (thread?.helper_id || user.id) : user.id);

    // Compulsory withdrawal after every project: if the expert has released earnings (>= 2 days old), they must withdraw first
    if (helperId === user.id) {
      try {
        const { data: sumData } = await supabase.rpc("wallet_summary");
        const sumRow = Array.isArray(sumData) ? sumData[0] : sumData;
        const availableBal = Number(sumRow?.available || 0);
        if (availableBal > 0) {
          window.alert(
            `Withdrawal Required: You have ৳${availableBal} released from a completed project. After every project, withdrawing your earnings (available after 2 days) is compulsory before accepting a new deal.`
          );
          router.push("/earnings");
          return;
        }
      } catch (_) {}
    }

    let data = null;

    // 1. First try atomic SECURITY DEFINER RPC accept_chat_deal (bypasses RLS and syncs offer)
    try {
      const { data: rpcDeal, error: rpcErr } = await supabase.rpc("accept_chat_deal", {
        p_thread_id: thread.id,
        p_project_id: card.id,
        p_owner_id: ownerId,
        p_helper_id: helperId,
        p_amount: finalAmount,
      });
      if (!rpcErr && rpcDeal) {
        data = rpcDeal;
      } else if (rpcErr) {
        console.warn("accept_chat_deal RPC call fallback:", rpcErr.message);
        if (rpcErr.message?.includes("cancelled") || rpcErr.message?.includes("active deal")) {
          window.alert(rpcErr.message);
          return;
        }
      }
    } catch (rpcCatch) {
      console.warn("accept_chat_deal RPC catch:", rpcCatch);
    }

    // 2. Direct table insert fallback if RPC not yet created
    if (!data) {
      // Check for any existing non-closed deal on this thread that would violate deals_one_live_per_thread
      try {
        const { data: liveDeals } = await supabase
          .from("deals")
          .select("*")
          .eq("thread_id", thread.id)
          .not("status", "in", "(completed,cancelled)");

        if (liveDeals && liveDeals.length > 0) {
          for (const ld of liveDeals) {
            const isUnpaidAwaiting = ld.status === "awaiting_payment" && (!ld.payment_status || ld.payment_status === "unpaid");
            if (isUnpaidAwaiting) {
              // Stale unpaid deal (e.g. cancelled via message fallback or abandoned) — close it first
              const { error: cErr } = await supabase.rpc("cancel_unpaid_deal", { p_deal_id: ld.id });
              if (cErr) {
                await supabase.from("deals").update({ status: "cancelled", payment_status: "cancelled" }).eq("id", ld.id);
              }
            } else {
              window.alert("An active deal already exists in this conversation. Complete or cancel it before accepting another offer.");
              setDeal(ld);
              return;
            }
          }
        }
      } catch (_) {}
      // Sync the offers table BEFORE inserting into deals.
      // Set status to 'accepted' so the DB trigger (which checks offer exists) passes.
      const deliveryDays = card.offer?.delivery_days || parseInt(card.deadline, 10) || 7;
      const offerPitch = card.offer?.pitch || card.description || "";

      // Helper to upsert offer as accepted for a given agentId
      async function syncOfferAccepted(agentId) {
        try {
          const { data: existing } = await supabase
            .from("offers")
            .select("id, amount, status")
            .eq("project_id", card.id)
            .eq("agent_id", agentId)
            .maybeSingle();

          if (!existing) {
            await supabase.from("offers").insert({
              project_id: card.id,
              agent_id: agentId,
              amount: finalAmount,
              delivery_days: deliveryDays,
              pitch: offerPitch,
              status: "accepted",
            });
          } else {
            await supabase.from("offers").update({
              amount: finalAmount,
              status: "accepted",
            }).eq("id", existing.id);
          }
        } catch (syncErr) {
          console.warn("Offer sync warning:", syncErr);
        }
      }

      // Always sync offer for the canonical helperId first
      await syncOfferAccepted(helperId);

      let dealInsertRes = await supabase.from("deals").insert({
        thread_id: thread.id,
        project_id: card.id,
        owner_id: ownerId,
        helper_id: helperId,
        amount: finalAmount,
        status: "awaiting_payment",
        payment_status: "unpaid",
      }).select().single();

      // If payment_status column doesn't exist, retry without it
      if (dealInsertRes.error?.message?.includes("payment_status")) {
        dealInsertRes = await supabase.from("deals").insert({
          thread_id: thread.id,
          project_id: card.id,
          owner_id: ownerId,
          helper_id: helperId,
          amount: finalAmount,
          status: "awaiting_payment",
        }).select().single();
      }

      // If RLS blocked or trigger failed, retry with the same correct roles.
      // Never swap owner/helper — the project poster always pays.
      if (dealInsertRes.error) {
        console.warn("Deal insert attempt 1 failed:", dealInsertRes.error.message);

        // Sync offer for helperId in case it wasn't done yet
        if (helperId) await syncOfferAccepted(helperId);

        dealInsertRes = await supabase.from("deals").insert({
          thread_id: thread.id,
          project_id: card.id,
          owner_id: ownerId,   // always the project poster (payer)
          helper_id: helperId, // always the architect (recipient)
          amount: finalAmount,
          status: "awaiting_payment",
          payment_status: "unpaid",
        }).select().single();
        // Degrade gracefully if payment_status column missing
        if (dealInsertRes.error?.message?.includes("payment_status")) {
          dealInsertRes = await supabase.from("deals").insert({
            thread_id: thread.id,
            project_id: card.id,
            owner_id: ownerId,
            helper_id: helperId,
            amount: finalAmount,
            status: "awaiting_payment",
          }).select().single();
        }
      }

      if (dealInsertRes.error) {
        console.error("Deal insert attempt 2 failed:", dealInsertRes.error.message);
        if (dealInsertRes.error.message?.includes("permission denied")) {
          window.alert("Database setup required: Please run the SQL migration in supabase/showcase-and-deals-fix.sql to enable secure deal acceptance.");
        } else {
          window.alert(dealInsertRes.error.message);
        }
        return;
      }
      data = dealInsertRes.data;
    }
    setDeal(data);
    setDealProjectTitle(card.title);

    // Update thread to point to this accepted project as active
    await supabase.from("threads").update({ project_id: card.id }).eq("id", thread.id);
    setThread((prev) => prev ? { ...prev, project_id: card.id } : prev);
    // Note: Do NOT set status to "in_progress" yet! Payment must be submitted and confirmed first.
    await supabase.from("projects").update({ budget: finalAmount }).eq("id", card.id);

    try {
      if (card.offer?.id) {
        await supabase.from("offers").update({ status: "accepted" }).eq("id", card.offer.id);
      } else {
        await supabase.from("offers").update({ status: "accepted" }).eq("project_id", card.id).eq("agent_id", helperId);
      }
    } catch (_) {}
    setProjectCards((cur) => ({
      ...cur,
      [card.id]: {
        ...(cur[card.id] || card),
        offer: { ...(cur[card.id]?.offer || card.offer), status: "accepted" },
      },
    }));

    const { data: newMsg } = await supabase.from("messages").insert({
      thread_id: thread.id,
      sender_id: user.id,
      project_id: card.id,
      content: `🎉 Accepted the offer for "${card.title}" (${money(finalAmount)})! Payment is needed before work starts.`,
    }).select().single();

    if (newMsg) {
      setMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));
    }

    // Notify the other participant that their offer was accepted
    const otherParticipantId = thread
      ? (thread.owner_id === user.id ? thread.helper_id : thread.owner_id)
      : otherId;
    if (otherParticipantId && otherParticipantId !== user.id) {
      const accepterName = currentUserProfile?.display_name || (user.id === thread.owner_id ? thread.owner?.display_name : thread.helper?.display_name) || "Partner";
      try {
        await supabase.from("notifications").insert({
          user_id: otherParticipantId,
          message: `🎉 ${accepterName} accepted the offer for "${card.title}"! (${money(finalAmount)})`,
          link: `/messages/${thread.id}`,
        });
      } catch (_) {}
    }
  }

  async function declineOfferForCard(card) {
    if (card.offer?.id) {
      await supabase
        .from("offers")
        .update({ status: "declined" })
        .eq("id", card.offer.id);
    } else {
      const agentId = thread ? thread.helper_id : otherId;
      await supabase
        .from("offers")
        .update({ status: "declined" })
        .eq("project_id", card.id)
        .eq("agent_id", agentId);
    }

    setProjectCards((cur) => ({
      ...cur,
      [card.id]: {
        ...(cur[card.id] || card),
        offer: { ...(cur[card.id]?.offer || card.offer), status: "declined" },
      },
    }));

    const declinerName = currentUserProfile?.display_name || (user.id === thread?.owner_id ? thread?.owner?.display_name : thread?.helper?.display_name) || "Partner";
    const { data: decMsg } = await supabase.from("messages").insert({
      thread_id: thread.id,
      sender_id: user.id,
      project_id: card.id,
      content: `❌ ${declinerName} declined the offer for "${card.title}".`,
    }).select().single();

    if (decMsg) {
      setMessages((prev) => (prev.some((m) => m.id === decMsg.id) ? prev : [...prev, decMsg]));
    }

    const otherParticipantId = thread
      ? (thread.owner_id === user.id ? thread.helper_id : thread.owner_id)
      : null;
    if (otherParticipantId && otherParticipantId !== user.id) {
      supabase.from("notifications").insert({
        user_id: otherParticipantId,
        message: `❌ ${declinerName} declined the offer for "${card.title}".`,
        link: `/messages/${thread.id}`,
      }).then(() => {});
    }
  }

  async function handleCreateProjectOffer(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (hasActiveDeal) {
      setProjectModalError(`Cannot create project: An active project ("${dealProjectTitle || "Current project"}") is currently in progress. You must complete or cancel it before starting a new project.`);
      return;
    }
    if (hasPendingOffer) {
      setProjectModalError(`Cannot create project: A project offer ("${activeCard?.title || "Pending offer"}") is already awaiting confirmation in this conversation.`);
      return;
    }
    if (!projectForm.title.trim()) {
      setProjectModalError("Please enter a project title.");
      return;
    }
    const titleCheck = detectBlockedContact(projectForm.title);
    if (titleCheck.blocked) {
      setProjectModalError(titleCheck.message);
      return;
    }
    const descCheck = detectBlockedContact(projectForm.description);
    if (descCheck.blocked) {
      setProjectModalError(descCheck.message);
      return;
    }
    const amt = parseInt(projectForm.amount, 10);
    if (!amt || amt <= 0) {
      setProjectModalError("Please enter a valid offer amount (৳).");
      return;
    }
    const days = parseInt(projectForm.delivery_days, 10);
    if (!days || days <= 0) {
      setProjectModalError("Please specify delivery days.");
      return;
    }

    setCreatingProject(true);
    setProjectModalError("");

    try {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + days);
      const dd = String(targetDate.getDate()).padStart(2, "0");
      const mm = String(targetDate.getMonth() + 1).padStart(2, "0");
      const yyyy = targetDate.getFullYear();
      const deadlineStr = `${dd}/${mm}/${yyyy}`;

      const { data: newProj, error: projErr } = await supabase
        .from("projects")
        .insert({
          owner_id: user.id,
          title: projectForm.title.trim(),
          category: projectForm.category || "3D Rendering",
          description: projectForm.description.trim() || `Project created in chat with ${otherName || "expert"}.`,
          deadline: deadlineStr,
          budget: amt,
          budget_min: amt,
          budget_max: amt,
          budget_negotiable: false,
          status: "direct",
          is_direct: true,
        })
        .select()
        .single();

      if (projErr) throw projErr;

      // The agent receiving the offer is always the OTHER participant in the thread (not the project creator)
      const targetAgentId = thread
        ? (thread.owner_id === user.id ? thread.helper_id : thread.owner_id)
        : otherId;

      // Ensure a row in the "offers" table is created so that the database trigger on deals
      // passes validation when accepted.
      let insertedOffer = null;
      try {
        const { data: offData, error: offErr } = await supabase
          .from("offers")
          .insert({
            project_id: newProj.id,
            agent_id: targetAgentId,
            amount: amt,
            delivery_days: days,
            pitch: projectForm.description.trim() || "",
            status: "pending",
          })
          .select()
          .maybeSingle();
        if (!offErr && offData) {
          insertedOffer = offData;
        } else if (offErr) {
          console.warn("Direct offer insert in offers table warning:", offErr.message);
        }
      } catch (e) {
        console.warn("Direct offer insert exception:", e);
      }

      const newOffer = insertedOffer || {
        project_id: newProj.id,
        agent_id: targetAgentId,
        amount: amt,
        delivery_days: days,
        pitch: projectForm.description.trim() || "",
        status: "pending",
      };

      await supabase.from("threads").update({ project_id: newProj.id }).eq("id", thread.id);
      setThread((cur) => cur ? { ...cur, project_id: newProj.id } : cur);

      const { data: newMsg } = await supabase
        .from("messages")
        .insert({
          thread_id: thread.id,
          sender_id: user.id,
          project_id: newProj.id,
          content: `💼 Created new project offer: "${newProj.title}" for ${money(amt)} · ${days}d delivery`,
        })
        .select()
        .single();

      setProjectCards((cur) => ({
        ...cur,
        [newProj.id]: {
          ...newProj,
          imageUrl: null,
          offer: newOffer,
        },
      }));

      if (newMsg) {
        setMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));
      }

      const recipientId = thread
        ? (thread.owner_id === user.id ? thread.helper_id : thread.owner_id)
        : otherId;

      if (recipientId && recipientId !== user.id) {
        const senderDisplayName = currentUserProfile?.display_name || (user.id === thread?.owner_id ? thread?.owner?.display_name : thread?.helper?.display_name) || "Partner";
        try {
          await supabase.from("notifications").insert({
            user_id: recipientId,
            message: `💼 ${senderDisplayName} sent you a project offer: "${newProj.title}" for ${money(amt)}`,
            link: `/messages/${thread.id}`,
          });
        } catch (notifErr) {
          console.warn("Notification insert error:", notifErr);
        }
      }

      setShowCreateProjectModal(false);
      setProjectForm({
        title: "",
        category: "3D Rendering",
        amount: "",
        delivery_days: "7",
        description: "",
      });
    } catch (err) {
      console.error("Create project offer error:", err);
      setProjectModalError(err.message || "Failed to create project offer.");
    } finally {
      setCreatingProject(false);
    }
  }

  async function submitCustomOffer(card, { amount, delivery_days, pitch }) {
    if (!thread) return null;
    const agentId = thread
      ? (thread.owner_id === card.owner_id ? thread.helper_id : thread.owner_id)
      : otherId;
    const isAgent = user.id === agentId;

    let updatedOffer = null;
    try {
      const { data: existingOffer } = await supabase
        .from("offers")
        .select("id")
        .eq("project_id", card.id)
        .eq("agent_id", agentId)
        .maybeSingle();

      if (existingOffer) {
        const { data, error } = await supabase
          .from("offers")
          .update({
            amount,
            delivery_days: delivery_days || card.offer?.delivery_days || 7,
            pitch: pitch !== undefined ? pitch : (card.offer?.pitch || ""),
            status: "pending",
          })
          .eq("id", existingOffer.id)
          .select()
          .maybeSingle();
        if (!error && data) updatedOffer = data;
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
          .maybeSingle();
        if (!error && data) updatedOffer = data;
      }
    } catch (_) {}

    if (!updatedOffer) {
      updatedOffer = {
        ...(card.offer || {}),
        project_id: card.id,
        agent_id: agentId,
        amount,
        delivery_days: delivery_days || card.offer?.delivery_days || 7,
        pitch: pitch !== undefined ? pitch : (card.offer?.pitch || ""),
        status: "pending",
      };
    }

    if (card.owner_id === user.id) {
      supabase.from("projects").update({ budget: amount, deadline: (delivery_days || 7) + "d" }).eq("id", card.id).then(() => {});
    }

    // Update local card state immediately so UI and pinned bar react
    setProjectCards((cur) => ({
      ...cur,
      [card.id]: {
        ...(cur[card.id] || card),
        offer: updatedOffer,
      },
    }));

    // Send a system-style chat message notifying both parties with project_id linked
    const updaterName = currentUserProfile?.display_name || (user.id === thread.owner_id ? thread.owner?.display_name : thread.helper?.display_name) || "Partner";
    const { data: newOfferMsg } = await supabase.from("messages").insert({
      thread_id: thread.id,
      sender_id: user.id,
      project_id: card.id,
      content: `💼 ${updaterName} updated the offer: ${money(amount)} · ${delivery_days || 7} day delivery${pitch ? ` · "${pitch}"` : ""}`,
    }).select().single();

    if (newOfferMsg) {
      setMessages((prev) => (prev.some((m) => m.id === newOfferMsg.id) ? prev : [...prev, newOfferMsg]));
    }

    // Notify the other user only
    const recipientId = thread
      ? (thread.owner_id === user.id ? thread.helper_id : thread.owner_id)
      : (user.id === thread.owner_id ? thread.helper_id : thread.owner_id);
    if (recipientId && recipientId !== user.id) {
      supabase.from("notifications").insert({
        user_id: recipientId,
        message: `💼 ${updaterName} updated the offer for "${card.title}" to ${money(amount)}`,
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
                      {t.lastMsg ? (t.lastMsg.content ? maskBlockedContacts(t.lastMsg.content) : (t.lastMsg.project_id ? "Shared a project" : t.lastMsg.file_name ? "Attached: " + t.lastMsg.file_name : "")) : "No messages yet"}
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
                    onClick={() => {
                      if (isCreateProjectBlocked) {
                        window.alert(createProjectBlockedReason);
                        return;
                      }
                      setProjectModalError("");
                      setShowCreateProjectModal(true);
                    }}
                    className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border transition-all shadow-sm shrink-0 ${
                      isCreateProjectBlocked
                        ? "bg-paperdim text-inksoft/60 border-line opacity-60 cursor-not-allowed"
                        : "bg-accent/10 text-accent hover:bg-accent hover:text-paper border-accent/25"
                    }`}
                    title={createProjectBlockedReason || `Create a project discussed with ${otherName || "this user"}`}
                  >
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    <span>Create Project</span>
                  </button>
                </div>
                {(() => {
                  const latestProjectMsg = [...messages].reverse().find((m) => m.project_id && projectCards[m.project_id] && !projectCards[m.project_id].missing);
                  const activeProjectId = latestProjectMsg?.project_id || thread.project_id;
                  const activeCard = activeProjectId ? projectCards[activeProjectId] : null;
                  const isNewOfferPending = activeCard && activeCard.offer && ["pending", "shortlisted"].includes(activeCard.offer.status) && (!deal || deal.project_id !== activeCard.id);
                  if (isNewOfferPending) {
                    return (
                      <div className="text-[11.5px] text-accent font-medium truncate flex items-center gap-1.5">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-60" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
                        </span>
                        <span>Offer pending confirmation</span>
                      </div>
                    );
                  }
                  if (deal) {
                    return (
                      <div className="text-[11.5px] text-accent truncate">
                        {{ completed: "Deal completed", cancelled: "Deal cancelled", disputed: "Under review", awaiting_payment: "Awaiting payment" }[deal.status] || "Deal accepted"}
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>
            </div>
          </div>

          {/* Sticky pinned offer bar — shows the active project offer at the top of the chat */}
          {(() => {
            const latestProjectMsg = [...messages].reverse().find((m) => m.project_id && projectCards[m.project_id] && !projectCards[m.project_id].missing);
            const activeProjectId = latestProjectMsg?.project_id || thread.project_id;
            const pinnedCard = activeProjectId ? projectCards[activeProjectId] : (latestProjectMsg ? projectCards[latestProjectMsg.project_id] : null);
            if (!pinnedCard || pinnedCard.missing) return null;
            const pinProposerId = getOfferProposerId(pinnedCard, messages);
            const isPinRecipient = user.id !== pinProposerId;
            const dealPin = deal && deal.project_id === pinnedCard.id && ["accepted", "completed"].includes(deal.status);
            const isCancelledPin = cancelledProjectIds.has(pinnedCard.id) || (deal && deal.project_id === pinnedCard.id && deal.status === "cancelled") || pinnedCard.offer?.status === "declined";
            const canAcceptPin = !isCancelledPin && isPinRecipient && pinnedCard.offer && ["pending", "shortlisted"].includes(pinnedCard.offer.status) && (!deal || deal.project_id !== pinnedCard.id || deal.status === "completed");
            return (
              <div className="shrink-0 mx-0 px-5 py-2.5 border-b border-line bg-surface/95 backdrop-blur-sm flex items-center gap-3 min-w-0">
                {/* Project name + offer amount */}
                <button
                  type="button"
                  onClick={() => {
                    const el = document.querySelector(`[data-offer-card="${pinnedCard.id}"]`) || document.querySelector("[data-offer-card]");
                    if (el) {
                      el.scrollIntoView({ behavior: "smooth", block: "center" });
                    } else if (pinnedCard.status !== "direct") {
                      router.push(`/projects/${pinnedCard.id}`);
                    }
                  }}
                  className="flex items-center gap-2 min-w-0 flex-1 group text-left"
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
                  ) : isCancelledPin ? (
                    <span className="text-[10.5px] font-semibold text-red-500 px-2.5 py-1 rounded-full border border-red-500/30 bg-red-500/10">
                      Cancelled
                    </span>
                  ) : (
                    <>
                      {canAcceptPin ? (
                        <button
                          onClick={() => acceptOfferForCard(pinnedCard)}
                          className="btn-press text-[10.5px] font-semibold px-3 py-1.5 rounded-[8px] bg-ink text-paper hover:bg-accent transition-colors whitespace-nowrap"
                        >
                          Accept {money(pinnedCard.offer.amount)}
                        </button>
                      ) : (
                        pinnedCard.offer && ["pending", "shortlisted"].includes(pinnedCard.offer.status) && (
                          <span className="text-[10px] font-medium text-inksoft px-2.5 py-1 rounded-full bg-paperdim border border-line">
                            Waiting for confirmation
                          </span>
                        )
                      )}
                      {pinnedCard.offer && (!deal || deal.status === "completed") && (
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
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-[8px] border border-amber-500/25 bg-amber-500/5 text-[11.5px] text-inksoft">
              <span className="shrink-0">🔒</span>
              <span>
                For your protection, sharing phone numbers, emails, or social media links is disabled. Keep all deals and payments on Plinth.
              </span>
            </div>
            {messages.length === 0 && (
              <p className="text-[13px] text-inksoft text-center mt-10">No messages yet — say hello.</p>
            )}
          {(() => {
            const seenCardProjectIds = new Set();
            return messages.map((m, i) => {
              const mine = m.sender_id === user.id;
              const fileUrl = m.file_path ? supabase.storage.from("project-files").getPublicUrl(m.file_path).data.publicUrl : null;
              const isImage = m.file_type?.startsWith("image/");

              const showDateDivider = i === 0 || fmtDay(m.created_at) !== fmtDay(messages[i - 1].created_at);
              const isLastMineMessage = mine && messages.slice(i + 1).every((later) => later.sender_id !== user.id);

              // Only render the ProjectCardMessage once per project_id
              const shouldRenderCard = m.project_id && !seenCardProjectIds.has(m.project_id);
              if (m.project_id) {
                seenCardProjectIds.add(m.project_id);
              }

              return (
                <div key={m.id}>
                  {showDateDivider && (
                    <div className="flex items-center gap-3 my-4">
                      <div className="flex-1 h-px bg-line"></div>
                      <span className="text-[10.5px] font-mono text-inksoft uppercase tracking-wide">{fmtDay(m.created_at)}</span>
                      <div className="flex-1 h-px bg-line"></div>
                    </div>
                  )}
                  {shouldRenderCard ? (
                    <div className={`flex flex-col ${mine ? "items-end" : "items-start"}`} data-offer-card={m.project_id}>
                      <ProjectCardMessage
                        card={projectCards[m.project_id]}
                        currentUserId={user.id}
                        thread={thread}
                        deal={deal}
                        priorDealsByUserId={priorDealsByUserId}
                        cancelledProjectIds={cancelledProjectIds}
                        messages={messages}
                        otherName={otherName}
                        onClick={
                          projectCards[m.project_id]?.status === "direct"
                            ? undefined
                            : () => router.push(`/projects/${m.project_id}`)
                        }
                        onAccept={acceptOfferForCard}
                        onDecline={declineOfferForCard}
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
                          {maskBlockedContacts(m.content)}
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
            });
          })()}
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

          {(() => {
            const latestProjectMsg = [...messages].reverse().find((m) => m.project_id);
            const activeProjectId = thread.project_id || latestProjectMsg?.project_id;
            const activeCard = activeProjectId ? projectCards[activeProjectId] : null;
            const isNewOfferPending = activeCard && activeCard.offer && ["pending", "shortlisted"].includes(activeCard.offer.status) && (!deal || deal.project_id !== activeCard.id);
            if (deal && !isNewOfferPending) {
              return (
                <DealPanel
                  key={deal.id}
                  deal={deal}
                  user={user}
                  supabase={supabase}
                  otherName={otherName}
                  onMarkComplete={markComplete}
                  onDealChange={(nextDeal) => {
                    setDeal(nextDeal);
                    if (nextDeal?.status === "cancelled" && nextDeal?.project_id) {
                      setCancelledProjectIds((prev) => new Set([...prev, nextDeal.project_id]));
                    }
                  }}
                />
              );
            }
            return null;
          })()}

          {replyingTo && (
            <div className="flex items-center justify-between gap-2 px-5 py-2 border-t border-line bg-paperdim/50 shrink-0">
              <div className="min-w-0">
                <div className="text-[10.5px] text-accent font-medium">
                  Replying to {replyingTo.sender_id === user.id ? "yourself" : otherName}
                </div>
                <div className="text-[12px] text-inksoft truncate">
                  {replyingTo.content ? maskBlockedContacts(replyingTo.content) : (replyingTo.file_name ? "Attached: " + replyingTo.file_name : "a message")}
                </div>
              </div>
              <button onClick={() => setReplyingTo(null)} className="shrink-0 text-inksoft hover:text-ink text-[14px]">✕</button>
            </div>
          )}

          {contactWarning && (
            <div className="flex items-start justify-between gap-2.5 px-5 py-2.5 border-t border-red-500/30 bg-red-500/10 text-red-500 text-[12px] shrink-0">
              <div className="flex items-start gap-2">
                <span className="shrink-0 font-bold">⛔</span>
                <span className="leading-snug font-medium">{contactWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => setContactWarning("")}
                className="shrink-0 text-red-400 hover:text-red-500 text-[13px]"
                aria-label="Dismiss warning"
              >
                ✕
              </button>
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
                const val = e.target.value;
                setText(val);
                const liveCheck = detectBlockedContact(val);
                setContactWarning(liveCheck.blocked ? liveCheck.message : "");
                const now = Date.now();
                if (channelRef.current && now - lastTypingSentRef.current > 1500) {
                  lastTypingSentRef.current = now;
                  channelRef.current.send({ type: "broadcast", event: "typing", payload: { user_id: user.id } });
                }
              }}
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
              placeholder="Write a message… (keep deals on Plinth)"
              className={`flex-1 min-w-0 h-11 px-4 rounded-[4px] border text-[13.5px] text-ink placeholder:text-inksoft/70 focus:outline-none ${
                contactWarning ? "border-red-500 bg-red-500/5" : "border-line focus:border-accent"
              }`}
            />
            <button
              onClick={sendMessage}
              disabled={!!contactWarning}
              title={contactWarning || "Send message"}
              className="btn-press w-11 h-11 rounded-[4px] bg-ink text-paper hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center shrink-0"
            >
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
                  onClick={() => {
                    if (isCreateProjectBlocked) {
                      window.alert(createProjectBlockedReason);
                      return;
                    }
                    setProjectModalError("");
                    setShowCreateProjectModal(true);
                  }}
                  className={`w-full inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold py-2 px-3 rounded-[6px] border transition-colors ${
                    isCreateProjectBlocked
                      ? "border-line text-inksoft/60 bg-paperdim cursor-not-allowed opacity-60"
                      : "border-accent/40 text-accent hover:bg-accent hover:text-paper bg-accent/5"
                  }`}
                  title={createProjectBlockedReason || "Create Project"}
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
                onClick={() => {
                  if (isCreateProjectBlocked) {
                    window.alert(createProjectBlockedReason);
                    return;
                  }
                  setProjectModalError("");
                  setShowCreateProjectModal(true);
                }}
                className={`w-full inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold py-2 px-3 rounded-[6px] border transition-colors ${
                  isCreateProjectBlocked
                    ? "border-line text-inksoft/60 bg-paperdim cursor-not-allowed opacity-60"
                    : "border-accent/40 text-accent hover:bg-accent hover:text-paper bg-accent/5"
                }`}
                title={createProjectBlockedReason || "Create Project"}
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

      {/* ── In-Chat Create Project & Offer Modal ── */}
      {showCreateProjectModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          onClick={() => !creatingProject && setShowCreateProjectModal(false)}
        >
          <div
            className="border border-line rounded-[16px] bg-surface w-full max-w-lg shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-line bg-paperdim/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/>
                    <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
                  </svg>
                </div>
                <div>
                  <h3 className="font-display font-bold text-[16px] text-ink">Create Project &amp; Offer</h3>
                  <p className="text-[12px] text-inksoft">In-chat project offer — will not appear on the public feed</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !creatingProject && setShowCreateProjectModal(false)}
                className="w-8 h-8 rounded-full hover:bg-paperdim flex items-center justify-center text-inksoft hover:text-ink transition-colors"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateProjectOffer} className="p-5 space-y-4 max-h-[calc(85vh-100px)] overflow-y-auto">
              {isCreateProjectBlocked && (
                <div className="p-3 rounded-[8px] bg-amber-500/10 border border-amber-500/30 text-amber-600 text-[12.5px] leading-relaxed">
                  ⚠️ {createProjectBlockedReason}
                </div>
              )}

              {projectModalError && (
                <div className="p-3 rounded-[8px] bg-red-500/10 border border-red-500/30 text-red-500 text-[12.5px]">
                  {projectModalError}
                </div>
              )}

              <div>
                <label className="block text-[12px] font-semibold text-ink mb-1.5">
                  Project Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={projectForm.title}
                  onChange={(e) => setProjectForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. 5-Story Residential 3D Exterior Visualization"
                  className="w-full h-10 px-3.5 rounded-[8px] border border-line text-[13.5px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
                />
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-ink mb-1.5">
                  Category <span className="text-red-500">*</span>
                </label>
                <select
                  value={projectForm.category}
                  onChange={(e) => setProjectForm((p) => ({ ...p, category: e.target.value }))}
                  className="w-full h-10 px-3.5 rounded-[8px] border border-line text-[13.5px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[12px] font-semibold text-ink mb-1.5">
                    Offer Amount (৳ BDT) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="500"
                    step="100"
                    required
                    value={projectForm.amount}
                    onChange={(e) => setProjectForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="e.g. 15000"
                    className="w-full h-10 px-3.5 rounded-[8px] border border-line text-[13.5px] font-mono text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-semibold text-ink mb-1.5">
                    Delivery Time (Days) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    required
                    value={projectForm.delivery_days}
                    onChange={(e) => setProjectForm((p) => ({ ...p, delivery_days: e.target.value }))}
                    placeholder="7"
                    className="w-full h-10 px-3.5 rounded-[8px] border border-line text-[13.5px] font-mono text-ink bg-surface focus:outline-none focus:border-accent transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-semibold text-ink mb-1.5">
                  Scope &amp; Deliverables <span className="text-inksoft font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={projectForm.description}
                  onChange={(e) => setProjectForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Summarize deliverables, required software, revision limits, etc."
                  className="w-full p-3 rounded-[8px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent transition-colors resize-none"
                />
              </div>

              {/* Financial Breakdown Preview */}
              {(() => {
                const amt = parseInt(projectForm.amount, 10) || 0;
                const isFirstDealFree = otherId ? (priorDealsByUserId[otherId] || 0) === 0 : false;
                const fee = isFirstDealFree ? 0 : Math.round(amt * 0.07);
                const net = amt - fee;
                return (
                  <div className="rounded-[10px] border border-line bg-paperdim/50 p-3.5 space-y-2">
                    <div className="text-[11px] font-semibold text-inksoft uppercase tracking-wide">Offer Breakdown</div>
                    <div className="flex justify-between text-[12.5px] text-ink">
                      <span>Total Client Price:</span>
                      <span className="font-mono font-semibold">{money(amt)}</span>
                    </div>
                    <div className="flex justify-between text-[12px] text-inksoft">
                      <span>
                        Platform Fee{" "}
                        {isFirstDealFree ? (
                          <>
                            (<span className="line-through opacity-60">7%</span>{" "}
                            <span className="text-emerald-500 font-semibold">0% · First deal free</span>)
                          </>
                        ) : (
                          "(7%)"
                        )}:
                      </span>
                      <span className={`font-mono ${isFirstDealFree ? "text-emerald-500 font-semibold" : "text-red-500"}`}>
                        {isFirstDealFree ? "৳0 (Free)" : `−${money(fee)}`}
                      </span>
                    </div>
                    <div className="flex justify-between text-[13px] font-bold text-ink pt-1.5 border-t border-line">
                      <span>Expert Receives:</span>
                      <span className="font-mono text-emerald-500">{money(net)}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
                <button
                  type="button"
                  disabled={creatingProject}
                  onClick={() => setShowCreateProjectModal(false)}
                  className="btn-press px-4 py-2 rounded-[8px] border border-line text-[13px] text-inksoft hover:text-ink transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingProject || isCreateProjectBlocked}
                  className="btn-press inline-flex items-center justify-center gap-2 px-5 py-2 rounded-[8px] bg-accent text-white hover:opacity-95 text-[13px] font-semibold transition-all disabled:opacity-50 shadow-sm"
                >
                  {creatingProject ? (
                    <>
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                      </svg>
                      <span>Creating Offer…</span>
                    </>
                  ) : (
                    <>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      <span>Send Project Offer</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function ProjectCardMessage({ card, currentUserId, thread, deal, priorDealsByUserId = {}, cancelledProjectIds, messages = [], otherName, onClick, onAccept, onDecline, onCustomOffer }) {
  const [mode, setMode] = useState("idle"); // "idle" | "edit" | "counter"
  const [draftAmount, setDraftAmount] = useState("");
  const [draftDays, setDraftDays] = useState("");
  const [draftPitch, setDraftPitch] = useState("");
  const [saving, setSaving] = useState(false);
  const [offerError, setOfferError] = useState("");
  const [showDetails, setShowDetails] = useState(false);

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

  // Find who proposed or last updated this offer in the chat for THIS card
  const proposerId = getOfferProposerId(card, messages);
  const isProposer = currentUserId === proposerId;
  const isRecipient = !isProposer;

  const isDirect = card.status === "direct";
  const dealIsForThisCard = deal && deal.project_id === card.id && ["awaiting_payment", "accepted", "in_progress", "completed"].includes(deal.status);
  const hasOffer = !!card.offer || !!card.budget;
  const offerAmount = card.offer ? card.offer.amount : (card.budget || 0);
  const offerDays = card.offer ? card.offer.delivery_days : (card.deadline || 7);
  const offerPitch = card.offer ? card.offer.pitch : (card.description || "");
  const offerStatus = card.offer?.status || "pending";

  const cardHelperId = thread
    ? (thread.owner_id === card.owner_id ? thread.helper_id : thread.owner_id)
    : card.offer?.agent_id;
  const isFirstDealFree = cardHelperId ? (priorDealsByUserId[cardHelperId] || 0) === 0 : false;
  const fee = isFirstDealFree ? 0 : Math.round(offerAmount * 0.07);
  const clientPays = offerAmount;
  const agentGets = clientPays - fee;

  const isOfferCancelled = cancelledProjectIds?.has(card.id) || (deal && deal.project_id === card.id && deal.status === "cancelled");
  const canAccept = !isOfferCancelled && isRecipient && ["pending", "shortlisted"].includes(offerStatus) && (!deal || deal.project_id !== card.id || deal.status === "completed");
  const canModify = !isOfferCancelled && isProposer && offerStatus !== "declined" && (!deal || deal.project_id !== card.id || deal.status === "completed");

  async function handleSaveCustomOffer() {
    const amt = parseInt(draftAmount, 10);
    const days = parseInt(draftDays, 10);
    if (!amt || amt <= 0 || !days || days <= 0) return;
    const pitchCheck = detectBlockedContact(draftPitch);
    if (pitchCheck.blocked) {
      setOfferError(pitchCheck.message);
      return;
    }
    setOfferError("");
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
          <span className="text-[10.5px] font-mono font-semibold uppercase tracking-widest text-inksoft">
            {isDirect ? "In-Chat Direct Offer" : "Project Offer"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {offerStatus && (
            <span className={`text-[9.5px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full border ${
              offerStatus === "shortlisted" ? "border-amber-400/50 text-amber-500 bg-amber-400/10" :
              offerStatus === "accepted" ? "border-emerald-400/50 text-emerald-500 bg-emerald-400/10" :
              offerStatus === "declined" ? "border-red-400/50 text-red-500 bg-red-400/10" :
              "border-line text-inksoft bg-paperdim"
            }`}>{offerStatus}</span>
          )}
        </div>
      </div>

      {/* Project info (clickable or expandable inside chat) */}
      <button
        type="button"
        onClick={() => {
          if (isDirect) {
            setShowDetails((v) => !v);
          } else if (onClick) {
            onClick();
          }
        }}
        className="text-left w-full block px-4 pt-3 pb-2 hover:bg-paperdim/50 transition-colors"
      >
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
          {isDirect ? (
            <span className="text-[10px] font-medium text-accent">
              {showDetails ? "Hide scope ▲" : "View scope ▼"}
            </span>
          ) : card.location ? (
            <span className="flex items-center gap-1 truncate">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0z" /><circle cx="12" cy="10" r="3" />
              </svg>
              <span className="truncate">{card.location}</span>
            </span>
          ) : null}
        </div>
        {card.description && isDirect && showDetails && (
          <div className="mt-2 text-[11.5px] text-inksoft leading-relaxed border-t border-line/60 pt-2 whitespace-pre-wrap">
            {card.description}
          </div>
        )}
        {negotiableLabel(card) && (
          <span className="inline-block mt-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full border border-line text-inksoft">{negotiableLabel(card)}</span>
        )}
      </button>

      {/* Offer summary box */}
      {hasOffer && mode === "idle" && (
        <div className="mx-4 mb-3 rounded-[10px] border border-line bg-paperdim/60 p-3 space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[10.5px] uppercase tracking-wide text-inksoft font-medium">Agreed Offer</span>
            {offerDays && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-accent">
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                </svg>
                {offerDays}d delivery
              </span>
            )}
          </div>
          <div className="text-[18px] font-display font-bold text-ink">{money(clientPays)}</div>
          <div className="space-y-0.5 pt-1 border-t border-line/60">
            <div className="flex justify-between text-[10.5px] text-inksoft">
              <span>
                Platform fee{" "}
                {isFirstDealFree ? (
                  <>
                    (<span className="line-through opacity-60">7%</span>{" "}
                    <span className="text-emerald-500 font-semibold">0% · 1st deal free</span>)
                  </>
                ) : (
                  "(7%)"
                )}
              </span>
              <span className={`font-mono ${isFirstDealFree ? "text-emerald-500 font-semibold" : "text-red-400"}`}>
                {isFirstDealFree ? "৳0" : `−${money(fee)}`}
              </span>
            </div>
            <div className="flex justify-between text-[10.5px] font-semibold text-ink">
              <span>Agent receives</span>
              <span className="font-mono text-emerald-500">{money(agentGets)}</span>
            </div>
          </div>
          {offerPitch?.trim() ? (
            <p className="text-[11px] text-inksoft italic border-t border-line/60 pt-1.5 leading-relaxed">"{offerPitch.trim()}"</p>
          ) : null}
          {isProposer && offerStatus === "pending" && (
            <div className="mt-2 py-1.5 px-2.5 rounded-[6px] bg-paperdim/90 border border-line text-[11px] text-inksoft text-center font-medium">
              Offer sent · Waiting for {otherName || "recipient"} to confirm
            </div>
          )}
          {isRecipient && offerStatus === "pending" && (
            <div className="mt-2 py-1.5 px-2.5 rounded-[6px] bg-accent/10 border border-accent/20 text-[11px] text-accent text-center font-medium">
              {otherName || "Partner"} sent you this offer · Review &amp; accept below
            </div>
          )}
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
            <textarea rows={2} value={draftPitch} onChange={e => { setDraftPitch(e.target.value); setOfferError(""); }}
              className="w-full px-2.5 py-1.5 rounded-[6px] border border-line text-[12px] text-ink bg-surface resize-none leading-relaxed"
              placeholder="e.g. Includes 3 renders + 2 revisions…" />
          </div>
          {offerError && (
            <div className="p-2 rounded-[6px] bg-red-500/10 border border-red-500/30 text-[11px] text-red-500 leading-snug">
              {offerError}
            </div>
          )}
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
          {isOfferCancelled ? (
            <div className="p-2 rounded-[8px] bg-red-500/10 border border-red-500/30 text-[11.5px] text-red-500 font-medium text-center">
              This offer was cancelled and cannot be accepted again.
            </div>
          ) : (
            <>
              {canAccept && (
                <div className="flex gap-2">
                  <button
                    onClick={() => onAccept(card)}
                    className="btn-press flex-1 rounded-[10px] bg-ink text-paper font-semibold text-[13px] py-2.5 hover:bg-accent transition-colors border border-transparent"
                  >
                    Accept Offer — {money(clientPays)}
                  </button>
                  <button
                    onClick={() => onDecline && onDecline(card)}
                    className="btn-press px-3.5 rounded-[10px] border border-line text-inksoft hover:text-red-500 hover:border-red-400 font-medium text-[12px] transition-colors"
                    title="Decline this offer"
                  >
                    Decline
                  </button>
                </div>
              )}
              {canAccept && (
                <button onClick={openCounter}
                  className="btn-press w-full rounded-[10px] border border-line text-inksoft font-medium text-[12px] py-2 hover:border-accent hover:text-accent transition-colors flex items-center justify-center gap-1.5">
                  <IconEdit /> Propose Custom Terms
                </button>
              )}
              {offerStatus === "declined" && (
                <div className="space-y-2">
                  <div className="p-2 rounded-[8px] bg-red-500/10 border border-red-500/30 text-[11.5px] text-red-500 font-medium text-center">
                    This offer was declined.
                  </div>
                  <button
                    onClick={openCounter}
                    className="btn-press w-full rounded-[10px] border border-accent text-accent font-semibold text-[12px] py-2 hover:bg-accent hover:text-white transition-colors flex items-center justify-center gap-1.5"
                  >
                    <IconEdit /> Propose Revised Terms
                  </button>
                </div>
              )}
              {canModify && (
                <button onClick={openEdit}
                  className="btn-press w-full rounded-[10px] border border-line text-inksoft font-medium text-[12px] py-2 hover:border-accent hover:text-accent transition-colors flex items-center justify-center gap-1.5">
                  <IconEdit /> Modify / Update Offer
                </button>
              )}
            </>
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