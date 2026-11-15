"use client";
import { useState } from "react";
import { Icon } from "./ProfileIcons";

const ACTION_ICON = {
  photo: "camera",
  email: "mail",
  identity: "shield",
  headline: "bulb",
  bio: "doc",
  skills: "tag",
  portfolio: "image",
  education: "cap",
};

function Ring({ score }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - score / 100);
  return (
    <div className="relative w-16 h-16 shrink-0">
      <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="5" className="text-line" />
        <circle
          cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={offset}
          className={score === 100 ? "text-[var(--green,#46c48a)]" : "text-accent"}
          style={{ transition: "stroke-dashoffset 0.4s ease" }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[var(--amber)]">
        <Icon name="star" size={22} />
      </span>
    </div>
  );
}

export default function ProfileCompleteness({ profile, portfolioCount = 0, educationCount = 0, onAction }) {
  const [isOpen, setIsOpen] = useState(false);
  const skills = (profile?.skills || []).filter((s) => (s || "").trim()).length;
  const hasPhoto = !!(profile?.avatar_url || "").trim();
  const hasIdCard = Boolean(
    profile?.verification_status === "verified" ||
    profile?.verification_status === "pending" ||
    profile?.has_id_card
  );

  const items = [
    { key: "photo", label: "Profile photo", points: 10, done: hasPhoto, hint: "Add a profile photo" },
    { key: "email", label: "Email verified", points: 10, done: !!profile?.email_verified, hint: "Confirm your email address" },
    { key: "identity", label: "Identity card (NID or Student ID)", points: 20, done: hasIdCard, hint: "Upload NID or Student ID" },
    { key: "headline", label: "Headline", points: 10, done: !!(profile?.specialty || "").trim(), hint: "Say what you specialise in" },
    { key: "bio", label: "About you (30+ characters)", points: 10, done: (profile?.bio || "").trim().length >= 30, hint: "Write a short bio" },
    { key: "skills", label: "At least 2 skills", points: 15, done: skills >= 2, hint: skills === 1 ? "Add 1 more skill" : "Add 2 skills" },
    { key: "portfolio", label: "A portfolio with pages", points: 15, done: portfolioCount >= 1, hint: "Add your first portfolio" },
    { key: "education", label: "Education", points: 10, done: educationCount >= 1, hint: "Add your education" },
  ];
  const score = items.reduce((sum, it) => sum + (it.done ? it.points : 0), 0);
  const missing = items.filter((it) => !it.done);

  let nudge = "Your profile appears in search.";
  let listed = true;
  if (!hasPhoto && skills < 2) {
    nudge = "Add a photo and 2 skills to appear in search.";
    listed = false;
  } else if (!hasPhoto) {
    nudge = "Add a photo to appear in search.";
    listed = false;
  } else if (skills < 2) {
    nudge = skills === 1 ? "Add 1 more skill to appear in search." : "Add 2 skills to appear in search.";
    listed = false;
  }

  return (
    <section className="border border-line rounded-[14px] bg-surface p-5 md:p-6 transition-all">
      <div className="flex items-center gap-4 md:gap-5">
        <Ring score={score} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <h2 className="font-display font-bold text-[17px] md:text-[18px] text-ink">
              Profile completeness
            </h2>
            <div className="flex items-center gap-2.5">
              <span
                className={`font-mono text-[16px] font-semibold ${
                  score === 100 ? "text-[var(--green,#46c48a)]" : "text-accent"
                }`}
              >
                {score}%
              </span>
              <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-line bg-paperdim/50 hover:bg-paperdim text-ink text-[12px] font-medium transition-all min-h-[36px]"
                aria-expanded={isOpen}
                aria-controls="completeness-checklist"
              >
                <span>{isOpen ? "Hide details" : "Show details"}</span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </div>
          </div>
          <div
            className="h-2 rounded-full bg-paperdim mt-3 overflow-hidden"
            role="progressbar"
            aria-valuenow={score}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: score + "%" }}
            />
          </div>
          <p
            className={`text-[13px] mt-2.5 ${
              listed ? "text-inksoft" : "text-[var(--amber)] font-medium"
            }`}
          >
            {nudge}
          </p>
        </div>
      </div>

      {/* Collapsible Details Section */}
      {isOpen && (
        <div
          id="completeness-checklist"
          className="mt-6 pt-5 border-t border-line grid grid-cols-1 md:grid-cols-[1fr_auto] gap-6"
        >
          <ul className="space-y-3">
            {items.map((it) => (
              <li key={it.key} className="flex items-center gap-3 text-[14px]">
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    it.done ? "bg-accent text-white" : "border border-line"
                  }`}
                  aria-hidden="true"
                >
                  {it.done && <Icon name="check" size={12} />}
                </span>
                <span className={it.done ? "text-ink" : "text-inksoft"}>
                  {it.label}
                </span>
              </li>
            ))}
          </ul>

          <div className="md:border-l md:border-line md:pl-6 md:min-w-[260px] space-y-3.5 self-center">
            {missing.length === 0 ? (
              <p className="flex items-center gap-2 text-[13.5px] text-[var(--green,#46c48a)]">
                <Icon name="check" size={16} /> Your profile is complete.
              </p>
            ) : (
              missing.map((it) =>
                onAction ? (
                  <button
                    key={it.key}
                    type="button"
                    onClick={() => onAction(it.key)}
                    className="flex items-center gap-2.5 text-[13.5px] text-accent hover:text-ink transition-colors text-left min-h-[44px]"
                  >
                    <Icon name={ACTION_ICON[it.key]} size={16} />
                    <span>{it.hint}</span>
                  </button>
                ) : null
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}