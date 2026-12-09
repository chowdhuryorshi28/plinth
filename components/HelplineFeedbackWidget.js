"use client";
import { useState, useEffect, useRef } from "react";
import { createClient } from "../lib/supabase/client";
import { usePathname } from "next/navigation";
import { trackLead } from "../lib/analytics";

const CATEGORIES = [
  { id: "General", label: "General Feedback" },
  { id: "Feature", label: "Feature Suggestion" },
  { id: "Bug", label: "Bug / Issue" },
  { id: "Payment", label: "Payment & Escrow" },
  { id: "Experience", label: "Marketplace Experience" },
];

const HELPLINE_ISSUES = [
  "Payment or Escrow issue",
  "NID Verification help",
  "Order or Delivery dispute",
  "Account login / access",
  "General inquiry / advice",
];

const FAQS = [
  {
    q: "How does Plinth escrow protect my payment?",
    a: "When a deal is accepted, funds are securely held in Plinth's escrow system. Money is only released to the agent once you inspect and approve the completed architectural deliverables.",
  },
  {
    q: "Why is NID / Student ID verification required?",
    a: "Plinth requires identity verification to prevent fraud and ensure accountability between clients and architecture agents. Everyone gets 1 free post/deal before verification is mandatory.",
  },
  {
    q: "What should I do if my partner stops responding?",
    a: "You can click 'Under review / Report' inside the project deal panel or submit an urgent helpline ticket here. Our admin team will step in to mediate.",
  },
  {
    q: "How do I withdraw my earnings?",
    a: "Go to your Earnings page to request a withdrawal to your verified bKash number. Payouts are reviewed and dispatched within 24 hours.",
  },
];

export default function HelplineFeedbackWidget() {
  const supabase = createClient();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("helpline"); // "helpline" | "feedback" | "faq"
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  // Feedback form state
  const [feedbackCategory, setFeedbackCategory] = useState("General");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [subject, setSubject] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  // Helpline form state
  const [helplineIssue, setHelplineIssue] = useState(HELPLINE_ISSUES[0]);
  const [helplineMessage, setHelplineMessage] = useState("");

  // Submitting state
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedType, setSubmittedType] = useState("");
  const [ticketId, setTicketId] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // Expanded FAQ state
  const [openFaq, setOpenFaq] = useState(null);

  // Floating button collapse transition (becomes circular after page entrance so it doesn't hide text)
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setCollapsed(true);
    }, 2400);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data?.user || null;
      setUser(u);
      if (u) {
        setEmail(u.email || "");
        supabase
          .from("profiles")
          .select("display_name, agent_code, phone")
          .eq("id", u.id)
          .maybeSingle()
          .then(({ data: p }) => {
            if (p) {
              setProfile(p);
              if (p.display_name) setName(p.display_name);
              if (p.phone) setPhone(p.phone);
            }
          });
      }
    });
  }, []);

  // Listen to custom event so any link/button on the page can trigger the modal
  useEffect(() => {
    function handleOpenSupport(e) {
      if (e.detail?.tab) setTab(e.detail.tab);
      setOpen(true);
    }
    window.addEventListener("open-helpline-feedback", handleOpenSupport);
    return () => window.removeEventListener("open-helpline-feedback", handleOpenSupport);
  }, []);

  // Reset submitted state when closed
  const handleClose = () => {
    setOpen(false);
    setTimeout(() => {
      setSubmitted(false);
      setErrorMsg("");
    }, 300);
  };

  async function handleSubmitFeedback(e) {
    e.preventDefault();
    if (!feedbackMessage.trim()) {
      setErrorMsg("Please write a short message before submitting.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");

    const refCode = "FB-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    const payload = {
      user_id: user?.id || null,
      type: "feedback",
      category: feedbackCategory,
      subject: subject.trim() || `${feedbackCategory} Feedback`,
      message: feedbackMessage.trim(),
      rating,
      contact_name: name.trim() || profile?.display_name || "Anonymous",
      contact_email: email.trim() || user?.email || "",
      contact_phone: phone.trim() || "",
      status: "pending",
    };

    // 1. Try DB insert
    try {
      await supabase.from("helpline_feedback").insert(payload);
    } catch (err) {
      console.warn("DB insert fallback:", err);
    }

    trackLead("feedback_submit", { category: feedbackCategory });

    // 2. Dispatch Email alert to admin & user receipt via API
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "helpline_feedback",
          payload: {
            type: "feedback",
            category: feedbackCategory,
            subject: payload.subject,
            message: payload.message,
            rating,
            name: payload.contact_name,
            email: payload.contact_email,
            phone: payload.contact_phone,
          },
        }),
      });
    } catch (e) {
      console.warn("Email alert exception:", e);
    }

    setTicketId(refCode);
    setSubmittedType("feedback");
    setSubmitted(true);
    setSubmitting(false);
    setFeedbackMessage("");
    setSubject("");
  }

  async function handleSubmitHelpline(e) {
    e.preventDefault();
    if (!phone.trim() && !email.trim()) {
      setErrorMsg("Please provide at least a phone number or email so we can reach you.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");

    const refCode = "HL-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    const payload = {
      user_id: user?.id || null,
      type: "helpline",
      category: helplineIssue,
      subject: `Urgent Helpline: ${helplineIssue}`,
      message: helplineMessage.trim() || `Requested urgent callback regarding: ${helplineIssue}`,
      contact_name: name.trim() || profile?.display_name || "Plinth User",
      contact_email: email.trim() || user?.email || "",
      contact_phone: phone.trim() || "",
      status: "pending",
    };

    // 1. Try DB insert
    try {
      await supabase.from("helpline_feedback").insert(payload);
    } catch (err) {
      console.warn("DB insert fallback:", err);
    }

    trackLead("helpline_submit", { category: helplineIssue });

    // 2. Dispatch Email alert to admin
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "helpline_feedback",
          payload: {
            type: "helpline",
            category: helplineIssue,
            subject: payload.subject,
            message: payload.message,
            name: payload.contact_name,
            email: payload.contact_email,
            phone: payload.contact_phone,
          },
        }),
      });
    } catch (e) {
      console.warn("Email alert exception:", e);
    }

    setTicketId(refCode);
    setSubmittedType("helpline");
    setSubmitted(true);
    setSubmitting(false);
    setHelplineMessage("");
  }

  // Only show the floating Helpline & Feedback button on the front page
  if (pathname !== "/") {
    return null;
  }

  return (
    <>
      {/* Floating Action Button */}
      <div className="fixed bottom-20 md:bottom-5 right-4 md:right-5 z-40">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex items-center h-11 px-3 rounded-full bg-ink text-paper hover:bg-accent border border-line/30 shadow-xl hover:shadow-2xl transition-[background-color,box-shadow,transform] duration-200 ease-out hover:scale-[1.03] active:scale-95"
          aria-label="Open Helpline and Feedback"
          title="Plinth Helpline & Feedback"
        >
          <span
            className={`text-[13px] font-semibold tracking-wide whitespace-nowrap overflow-hidden transition-[max-width,opacity,margin] duration-300 ease-out ${
              collapsed
                ? "max-w-0 opacity-0 mr-0 group-hover:max-w-[180px] group-hover:opacity-100 group-hover:mr-2"
                : "max-w-[180px] opacity-100 mr-2"
            }`}
          >
            Helpline &amp; Feedback
          </span>
          {/* Headset / Support Icon (anchored on the right so it never shifts on hover) */}
          <span className="relative flex items-center justify-center shrink-0 w-5 h-5">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
              <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
            </svg>
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
          </span>
        </button>
      </div>

      {/* Modal Backdrop & Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
          {/* Click outside backdrop */}
          <div className="absolute inset-0" onClick={handleClose}></div>

          {/* Modal Panel */}
          <div className="relative w-full sm:max-w-xl max-h-[90vh] bg-surface border border-line rounded-t-[20px] sm:rounded-[18px] shadow-2xl flex flex-col overflow-hidden z-10 animate-slideUp">
            
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-line bg-paperdim/50 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-accent/15 text-accent flex items-center justify-center font-bold shrink-0">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-[16px] text-ink leading-tight">
                    Plinth Helpline &amp; Feedback
                  </h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span className="text-[11px] text-inksoft">
                      Support Active &middot; 9:00 AM – 11:00 PM BST
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="w-8 h-8 rounded-full border border-line/60 flex items-center justify-center text-inksoft hover:text-ink hover:bg-paperdim transition-colors text-[14px]"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-line px-6 bg-surface shrink-0">
              <button
                type="button"
                onClick={() => { setTab("helpline"); setSubmitted(false); }}
                className={`py-3 px-4 text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  tab === "helpline" ? "border-accent text-accent" : "border-transparent text-inksoft hover:text-ink"
                }`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>Helpline &amp; Support</span>
              </button>
              <button
                type="button"
                onClick={() => { setTab("feedback"); setSubmitted(false); }}
                className={`py-3 px-4 text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  tab === "feedback" ? "border-accent text-accent" : "border-transparent text-inksoft hover:text-ink"
                }`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span>Send Feedback</span>
              </button>
              <button
                type="button"
                onClick={() => { setTab("faq"); setSubmitted(false); }}
                className={`py-3 px-4 text-[13px] font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                  tab === "faq" ? "border-accent text-accent" : "border-transparent text-inksoft hover:text-ink"
                }`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span>Help FAQs</span>
              </button>
            </div>

            {/* Content Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">

              {submitted ? (
                /* Success Screen */
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center text-[28px]">
                    ✓
                  </div>
                  <h4 className="font-display font-extrabold text-[20px] text-ink">
                    {submittedType === "helpline" ? "Helpline Request Received!" : "Thank You for Your Feedback!"}
                  </h4>
                  <p className="text-[13.5px] text-inksoft max-w-sm mx-auto leading-relaxed">
                    {submittedType === "helpline"
                      ? "Our administration team has received your ticket and will contact you via phone or email as soon as possible."
                      : "We genuinely appreciate your feedback! It helps us continuously improve the Plinth platform for our architecture community."}
                  </p>
                  <div className="inline-block px-4 py-2 rounded-[6px] bg-paperdim border border-line text-[12px] font-mono text-ink">
                    Reference ID: <strong className="text-accent">{ticketId}</strong>
                  </div>
                  <div className="pt-4 flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSubmitted(false)}
                      className="px-4 py-2 rounded-[6px] border border-line text-ink text-[13px] hover:bg-paperdim transition-colors"
                    >
                      Submit another
                    </button>
                    <button
                      type="button"
                      onClick={handleClose}
                      className="px-5 py-2 rounded-[6px] bg-ink text-paper hover:bg-accent text-[13px] font-medium transition-colors"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : tab === "helpline" ? (
                /* ── TAB 1: HELPLINE ── */
                <div className="space-y-6">
                  {/* Direct Contact Cards */}
                  <div>
                    <div className="text-[11.5px] font-mono uppercase tracking-wider text-inksoft mb-2.5">
                      Direct Support Channels
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* WhatsApp / Live Hotline */}
                      <a
                        href="https://wa.me/8801840150075?text=Hello%20Plinth%20Support%2C%20I%20need%20help%20with%20my%20account%2Fproject"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3.5 rounded-[10px] border border-line bg-paperdim/50 hover:bg-emerald-500/10 hover:border-emerald-500/40 transition-all flex items-center gap-3 group"
                      >
                        <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold text-ink group-hover:text-emerald-500 transition-colors">
                            WhatsApp Helpline
                          </div>
                          <div className="text-[11.5px] text-inksoft">
                            Chat with support agent
                          </div>
                        </div>
                      </a>

                      {/* Direct Phone Call */}
                      <a
                        href="tel:+8801840150075"
                        className="p-3.5 rounded-[10px] border border-line bg-paperdim/50 hover:bg-accent/10 hover:border-accent/40 transition-all flex items-center gap-3 group"
                      >
                        <div className="w-10 h-10 rounded-full bg-accent/20 text-accent flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                          </svg>
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold text-ink group-hover:text-accent transition-colors">
                            Official Hotline
                          </div>
                          <div className="text-[11.5px] text-inksoft">
                            01840150075
                          </div>
                        </div>
                      </a>
                    </div>
                  </div>

                  {/* Request Emergency Callback Form */}
                  <form onSubmit={handleSubmitHelpline} className="border-t border-line pt-5 space-y-4">
                    <div className="text-[11.5px] font-mono uppercase tracking-wider text-inksoft">
                      Or Request an Immediate Callback
                    </div>

                    <div>
                      <label className="text-[12px] text-inksoft block mb-1">
                        What do you need help with?
                      </label>
                      <select
                        value={helplineIssue}
                        onChange={(e) => setHelplineIssue(e.target.value)}
                        className="w-full h-10 px-3 rounded-[6px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent"
                      >
                        {HELPLINE_ISSUES.map((issue) => (
                          <option key={issue} value={issue}>{issue}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[12px] text-inksoft block mb-1">
                          Your Name
                        </label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Your full name"
                          className="w-full h-10 px-3 rounded-[6px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label className="text-[12px] text-inksoft block mb-1">
                          Phone Number (bKash/WhatsApp) *
                        </label>
                        <input
                          type="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="017XXXXXXXX"
                          required
                          className="w-full h-10 px-3 rounded-[6px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[12px] text-inksoft block mb-1">
                        Brief details (optional)
                      </label>
                      <textarea
                        value={helplineMessage}
                        onChange={(e) => setHelplineMessage(e.target.value)}
                        rows={2}
                        placeholder="Briefly describe what happened..."
                        className="w-full px-3 py-2 rounded-[6px] border border-line text-[13px] text-ink bg-surface resize-none focus:outline-none focus:border-accent"
                      />
                    </div>

                    {errorMsg && (
                      <p className="text-[12.5px] text-red-500">{errorMsg}</p>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-10 rounded-[6px] bg-ink text-paper hover:bg-accent text-[13px] font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {submitting ? "Submitting request..." : "Request Emergency Callback"}
                    </button>
                  </form>
                </div>
              ) : tab === "feedback" ? (
                /* ── TAB 2: FEEDBACK & SUGGESTIONS ── */
                <form onSubmit={handleSubmitFeedback} className="space-y-4">
                  {/* Rating Selector */}
                  <div>
                    <label className="text-[12px] text-inksoft block mb-1.5">
                      How has your experience with Plinth been?
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const active = (hoverRating || rating) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRating(star)}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            className="p-1 text-[24px] transition-transform hover:scale-125 focus:outline-none"
                            aria-label={`${star} Stars`}
                          >
                            <span className={active ? "text-amber-400" : "text-line"}>★</span>
                          </button>
                        );
                      })}
                      <span className="text-[12px] font-semibold text-ink ml-2">
                        {rating === 5 ? "Excellent (5/5)" : rating === 4 ? "Great (4/5)" : rating === 3 ? "Good (3/5)" : rating === 2 ? "Needs Work (2/5)" : "Poor (1/5)"}
                      </span>
                    </div>
                  </div>

                  {/* Category Pills */}
                  <div>
                    <label className="text-[12px] text-inksoft block mb-1.5">
                      Feedback Type
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setFeedbackCategory(cat.id)}
                          className={`text-[12px] px-3 py-1.5 rounded-full border transition-all ${
                            feedbackCategory === cat.id
                              ? "bg-ink text-paper border-ink"
                              : "border-line text-inksoft hover:text-ink hover:border-ink/50 bg-paperdim/50"
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Subject */}
                  <div>
                    <label className="text-[12px] text-inksoft block mb-1">
                      Subject / Title
                    </label>
                    <input
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g. Suggestion for CAD file preview"
                      className="w-full h-10 px-3 rounded-[6px] border border-line text-[13px] text-ink bg-surface focus:outline-none focus:border-accent"
                    />
                  </div>

                  {/* Message */}
                  <div>
                    <label className="text-[12px] text-inksoft block mb-1">
                      Your Feedback or Suggestion *
                    </label>
                    <textarea
                      value={feedbackMessage}
                      onChange={(e) => setFeedbackMessage(e.target.value)}
                      rows={4}
                      required
                      placeholder="Tell us what you liked, what's broken, or what new feature you'd love to see on Plinth..."
                      className="w-full px-3 py-2.5 rounded-[6px] border border-line text-[13px] text-ink bg-surface resize-none focus:outline-none focus:border-accent"
                    />
                  </div>

                  {/* Optional Contact info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11.5px] text-inksoft block mb-1">
                        Your Name (optional)
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Name"
                        className="w-full h-9 px-3 rounded-[6px] border border-line text-[12.5px] text-ink bg-surface"
                      />
                    </div>
                    <div>
                      <label className="text-[11.5px] text-inksoft block mb-1">
                        Your Email (optional)
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Email for reply"
                        className="w-full h-9 px-3 rounded-[6px] border border-line text-[12.5px] text-ink bg-surface"
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <p className="text-[12.5px] text-red-500">{errorMsg}</p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-10 rounded-[6px] bg-ink text-paper hover:bg-accent text-[13px] font-semibold transition-colors disabled:opacity-50"
                  >
                    {submitting ? "Sending feedback..." : "Submit Feedback"}
                  </button>
                </form>
              ) : (
                /* ── TAB 3: HELP FAQs ── */
                <div className="space-y-3">
                  <div className="text-[11.5px] font-mono uppercase tracking-wider text-inksoft mb-2">
                    Frequently Asked Questions
                  </div>
                  {FAQS.map((faq, i) => {
                    const isExpanded = openFaq === i;
                    return (
                      <div key={i} className="border border-line rounded-[8px] bg-paperdim/40 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setOpenFaq(isExpanded ? null : i)}
                          className="w-full px-4 py-3 text-left flex items-center justify-between gap-3 text-[13px] font-semibold text-ink hover:text-accent transition-colors"
                        >
                          <span>{faq.q}</span>
                          <span className="text-[16px] text-inksoft shrink-0">{isExpanded ? "−" : "+"}</span>
                        </button>
                        {isExpanded && (
                          <div className="px-4 pb-3 text-[12.5px] text-inksoft leading-relaxed border-t border-line/40 pt-2 bg-surface">
                            {faq.a}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="pt-4 text-center">
                    <p className="text-[12.5px] text-inksoft mb-2">Still have questions?</p>
                    <button
                      type="button"
                      onClick={() => setTab("helpline")}
                      className="text-[12.5px] font-semibold text-accent underline hover:opacity-80"
                    >
                      Connect with our Helpline team &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 border-t border-line bg-paperdim/30 flex items-center justify-between text-[11px] text-inksoft shrink-0">
              <span>Plinth Support Bangladesh</span>
              <a href="/helpline" onClick={handleClose} className="hover:text-ink underline">
                Open Full Helpline Page &rarr;
              </a>
            </div>

          </div>
        </div>
      )}
    </>
  );
}
