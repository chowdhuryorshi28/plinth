"use client";
import { useState, useEffect } from "react";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SecondaryButton } from "../../components/ui";
import { trackLead } from "../../lib/analytics";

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
    a: "When an offer is accepted, the client's payment is held securely in Plinth escrow. Funds are never released to the agent until the client approves the final deliverables.",
  },
  {
    q: "Why is National ID or Student ID verification required?",
    a: "Verification ensures accountability and trust between architects, students, and clients. Everyone gets 1 free project post and 1 free deal before ID verification is mandatory.",
  },
  {
    q: "How do I resolve a dispute with a client or agent?",
    a: "Inside any active deal, either party can click 'Dispute' to pause the escrow timer. Our admin mediation team steps in to review deliverables, chat logs, and ensure a fair resolution.",
  },
  {
    q: "How long do withdrawals take?",
    a: "Withdrawal requests to your verified bKash number are reviewed and processed within 24 hours.",
  },
  {
    q: "How can I contact Plinth administration directly?",
    a: "You can call our hotline at 01840150075, reach us on WhatsApp, or submit a request on this page. Our support desk operates everyday from 9:00 AM to 11:00 PM BST.",
  },
];

export default function HelplinePage() {
  const supabase = createClient();

  const [activeTab, setActiveTab] = useState("helpline"); // "helpline" | "feedback"
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  // Form states
  const [issue, setIssue] = useState(HELPLINE_ISSUES[0]);
  const [category, setCategory] = useState("General");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [rating, setRating] = useState(5);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState(0);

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

  async function handleSubmit(e) {
    e.preventDefault();
    if (activeTab === "helpline" && !phone.trim() && !email.trim()) {
      setErrorMsg("Please provide your phone number or email so we can contact you.");
      return;
    }
    if (activeTab === "feedback" && !message.trim()) {
      setErrorMsg("Please write your feedback message.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    const refCode = (activeTab === "helpline" ? "HL-" : "FB-") + Math.random().toString(36).substring(2, 8).toUpperCase();
    const payload = {
      user_id: user?.id || null,
      type: activeTab,
      category: activeTab === "helpline" ? issue : category,
      subject: subject.trim() || (activeTab === "helpline" ? `Helpline: ${issue}` : `${category} Feedback`),
      message: message.trim() || `Urgent helpline callback requested for: ${issue}`,
      rating: activeTab === "feedback" ? rating : null,
      contact_name: name.trim() || profile?.display_name || "User",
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

    trackLead(activeTab === "helpline" ? "helpline_submit" : "feedback_submit", {
      category: payload.category,
    });

    // 2. Dispatch Email alert to admin
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "helpline_feedback",
          payload: {
            type: activeTab,
            category: payload.category,
            subject: payload.subject,
            message: payload.message,
            rating: payload.rating,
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
    setSubmitted(true);
    setSubmitting(false);
  }

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-8 py-10 space-y-12">
      
      {/* ── Page Hero ── */}
      <div className="space-y-3 text-center sm:text-left">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent/25 bg-accent/10 text-accent text-[12px] font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          Support Active &middot; Everyday 9:00 AM – 11:00 PM BST
        </div>
        <h1 className="font-display font-extrabold text-[28px] sm:text-[34px] text-ink leading-tight">
          Helpline &amp; Community Feedback
        </h1>
        <p className="text-[15px] text-inksoft max-w-2xl leading-relaxed">
          Need assistance with a project order, payment escrow, or account verification? Have a suggestion or found a bug? We are here to support you.
        </p>
      </div>

      {/* ── Direct Support Channels ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* WhatsApp Channel */}
        <a
          href="https://wa.me/8801840150075?text=Hello%20Plinth%20Support%2C%20I%20need%20assistance"
          target="_blank"
          rel="noopener noreferrer"
          className="border border-line rounded-[14px] bg-surface p-5 hover:border-emerald-500/50 hover:shadow-md transition-all group block"
        >
          <div className="w-12 h-12 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            </svg>
          </div>
          <h3 className="font-display font-bold text-[15px] text-ink group-hover:text-emerald-500 transition-colors">
            WhatsApp Support
          </h3>
          <p className="text-[12.5px] text-inksoft mt-1 leading-snug">
            Instant chat with our architecture customer care team.
          </p>
          <div className="mt-3 text-[12px] font-semibold text-emerald-600 flex items-center gap-1">
            Open WhatsApp chat &rarr;
          </div>
        </a>

        {/* Direct Phone Call */}
        <a
          href="tel:+8801840150075"
          className="border border-line rounded-[14px] bg-surface p-5 hover:border-accent/50 hover:shadow-md transition-all group block"
        >
          <div className="w-12 h-12 rounded-xl bg-accent/15 text-accent flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
          </div>
          <h3 className="font-display font-bold text-[15px] text-ink group-hover:text-accent transition-colors">
            Official Hotline
          </h3>
          <p className="text-[12.5px] text-inksoft mt-1 leading-snug">
            Direct telephone assistance for urgent dispute &amp; escrow issues.
          </p>
          <div className="mt-3 text-[12px] font-semibold text-accent font-mono">
            01840150075
          </div>
        </a>

        {/* Admin Email */}
        <a
          href="mailto:screwedone7@gmail.com?subject=Plinth%20Support%20Inquiry"
          className="border border-line rounded-[14px] bg-surface p-5 hover:border-ink hover:shadow-md transition-all group block"
        >
          <div className="w-12 h-12 rounded-xl bg-ink/10 text-ink flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
          </div>
          <h3 className="font-display font-bold text-[15px] text-ink">
            Email Administration
          </h3>
          <p className="text-[12.5px] text-inksoft mt-1 leading-snug">
            Detailed reports, business inquiries, and partnership requests.
          </p>
          <div className="mt-3 text-[12px] font-semibold text-inksoft group-hover:text-ink">
            Send an email &rarr;
          </div>
        </a>
      </div>

      {/* ── Interactive Submission Section ── */}
      <div className="border border-line rounded-[16px] bg-surface p-6 sm:p-8 shadow-sm space-y-6">
        
        {/* Tab switcher */}
        <div className="flex border-b border-line gap-4">
          <button
            type="button"
            onClick={() => { setActiveTab("helpline"); setSubmitted(false); setErrorMsg(""); }}
            className={`pb-3 font-display font-bold text-[15px] border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "helpline" ? "border-accent text-accent" : "border-transparent text-inksoft hover:text-ink"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            Request Helpline Callback
          </button>
          <button
            type="button"
            onClick={() => { setActiveTab("feedback"); setSubmitted(false); setErrorMsg(""); }}
            className={`pb-3 font-display font-bold text-[15px] border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === "feedback" ? "border-accent text-accent" : "border-transparent text-inksoft hover:text-ink"
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            Submit Platform Feedback
          </button>
        </div>

        {submitted ? (
          <div className="py-10 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center text-[28px]">
              ✓
            </div>
            <h3 className="font-display font-extrabold text-[22px] text-ink">
              {activeTab === "helpline" ? "Helpline Request Sent!" : "Feedback Received!"}
            </h3>
            <p className="text-[14px] text-inksoft max-w-md mx-auto leading-relaxed">
              {activeTab === "helpline"
                ? "Our support administration has received your urgent request. A team member will reach out to you via your phone or email shortly."
                : "Thank you for sharing your thoughts! We read every suggestion and continuously refine Plinth for the entire architecture community."}
            </p>
            <div className="inline-block px-4 py-2 rounded-[6px] bg-paperdim border border-line text-[12.5px] font-mono text-ink">
              Ticket Reference: <strong className="text-accent">{ticketId}</strong>
            </div>
            <div className="pt-4">
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-5 py-2.5 rounded-[6px] bg-ink text-paper hover:bg-accent text-[13px] font-medium transition-colors"
              >
                Submit another request
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {activeTab === "helpline" ? (
              /* Helpline Form Fields */
              <>
                <div>
                  <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                    What area do you need assistance with? *
                  </label>
                  <select
                    value={issue}
                    onChange={(e) => setIssue(e.target.value)}
                    className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface focus:outline-none focus:border-accent"
                  >
                    {HELPLINE_ISSUES.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                      Your Full Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Tanvir Ahmed"
                      className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                      Phone Number (for immediate call) *
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      required
                      className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface focus:outline-none focus:border-accent font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                    Describe your issue / project details
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    placeholder="Provide any relevant deal IDs, project links, or a description of what you need help with..."
                    className="w-full p-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface resize-none focus:outline-none focus:border-accent"
                  />
                </div>
              </>
            ) : (
              /* Feedback Form Fields */
              <>
                <div>
                  <label className="text-[12.5px] text-inksoft block mb-2 font-medium">
                    How would you rate your overall experience with Plinth?
                  </label>
                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setRating(s)}
                        className="text-[28px] p-1 transition-transform hover:scale-125 focus:outline-none"
                      >
                        <span className={rating >= s ? "text-amber-400" : "text-line"}>★</span>
                      </button>
                    ))}
                    <span className="text-[13px] font-semibold text-ink ml-2">
                      {rating === 5 ? "Excellent (5/5)" : rating === 4 ? "Great (4/5)" : rating === 3 ? "Good (3/5)" : rating === 2 ? "Needs Work (2/5)" : "Poor (1/5)"}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="text-[12.5px] text-inksoft block mb-2 font-medium">
                    Feedback Category
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCategory(c.id)}
                        className={`text-[12.5px] px-3.5 py-1.5 rounded-full border transition-all ${
                          category === c.id
                            ? "bg-ink text-paper border-ink"
                            : "border-line text-inksoft hover:text-ink hover:border-ink/50 bg-paperdim/50"
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                    Title / Subject
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Add 3D model viewer to project attachments"
                    className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                    Your Feedback &amp; Suggestions *
                  </label>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    rows={4}
                    required
                    placeholder="Tell us what you love, what needs improvement, or what features you'd like to see next..."
                    className="w-full p-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface resize-none focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                      Your Name (optional)
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Name"
                      className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface"
                    />
                  </div>
                  <div>
                    <label className="text-[12.5px] text-inksoft block mb-1.5 font-medium">
                      Your Email (optional)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full h-11 px-4 rounded-[8px] border border-line text-[14px] text-ink bg-surface"
                    />
                  </div>
                </div>
              </>
            )}

            {errorMsg && (
              <p className="text-[13px] text-red-500 font-medium">{errorMsg}</p>
            )}

            <div className="pt-2">
              <PrimaryButton type="submit" disabled={submitting} className="w-full sm:w-auto px-8">
                {submitting
                  ? "Submitting..."
                  : activeTab === "helpline"
                  ? "Request Helpline Callback"
                  : "Submit Feedback"}
              </PrimaryButton>
            </div>
          </form>
        )}
      </div>

      {/* ── Frequently Asked Questions ── */}
      <div className="border border-line rounded-[16px] bg-surface p-6 sm:p-8 space-y-5 shadow-sm">
        <h2 className="font-display font-extrabold text-[20px] text-ink">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-line">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className="py-4 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full text-left flex items-center justify-between gap-4 font-semibold text-[14.5px] text-ink hover:text-accent transition-colors"
                >
                  <span>{faq.q}</span>
                  <span className="text-[18px] text-inksoft shrink-0">{isOpen ? "−" : "+"}</span>
                </button>
                {isOpen && (
                  <p className="mt-2.5 text-[13.5px] text-inksoft leading-relaxed pr-6">
                    {faq.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>

    </div>
  );
}
