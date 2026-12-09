"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SKILL_OPTIONS, makeAgentCode } from "../../components/ui";
import { BD_DISTRICTS } from "../../lib/districts";
import PasswordStrengthMeter, { checkPasswordStrength } from "../../components/PasswordStrengthMeter";
import { checkIsAdmin } from "../../lib/admin";
import { trackSignUp } from "../../lib/analytics";

const COMPANY_TYPES = [
  "Architecture studio", "Interior design", "Urban planning",
  "Visualisation studio", "Construction/engineering", "Other",
];

const BD_UNIVERSITIES = [
  "BUET", "RUET", "CUET", "KUET", "AUST", "BRAC University", "NSU",
  "AIUB", "DIU", "EWU", "ULAB", "BAUST", "Leading University",
  "Khulna University", "Shahjalal University", "Rajshahi University",
  "MIST", "IUBAT", "Stamford University", "Green University",
  "Manarat International University", "World University of Bangladesh",
  "City University", "Southeast University", "Other",
];

const CLIENT_LOOKING_FOR = [
  "3D Rendering / Visualization",
  "CAD Drafting / Working Drawings",
  "3D Modeling",
  "Architectural Presentation",
  "Site Analysis & Research",
  "Interior Design",
  "Landscape Design",
  "Urban Planning",
  "Model Making",
  "BIM / Revit Work",
  "Other",
];

const CLIENT_TYPES = [
  "Individual homeowner",
  "Real estate developer",
  "Construction company",
  "Corporate client",
  "NGO / Government",
  "Architecture / Design firm",
  "Student project",
  "Other",
];

// ── SVG ICONS (Professional UI) ──────────────────────────────
function CompassIcon({ className = "w-5 h-5" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v3" />
      <path d="m19 21-7-15-7 15" />
      <path d="M8.5 15h7" />
      <circle cx="12" cy="6" r="2" />
    </svg>
  );
}

function BriefcaseIcon({ className = "w-5 h-5" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="14" x="2" y="7" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </svg>
  );
}

function BuildingIcon({ className = "w-5 h-5" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect width="16" height="20" x="4" y="2" rx="2" />
      <path d="M9 22v-4h6v4" />
      <path d="M8 6h.01M16 6h.01M8 10h.01M16 10h.01M8 14h.01M16 14h.01" />
    </svg>
  );
}

function PenToolIcon({ className = "w-5 h-5" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 19 7-7 3 3-7 7-3-3z" />
      <path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      <path d="m2 2 7.586 7.586" />
      <circle cx="11" cy="11" r="2" />
    </svg>
  );
}

function GraduationCapIcon({ className = "w-5 h-5" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5" />
    </svg>
  );
}

function ShieldCheckIcon({ className = "w-4 h-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function WalletIcon({ className = "w-4 h-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </svg>
  );
}

function UsersIcon({ className = "w-4 h-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M43.611 20.083H42V20H24V28H35.303C33.654 32.657 29.223 36 24 36C17.373 36 12 30.627 12 24C12 17.373 17.373 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C12.955 4 4 12.955 4 24C4 35.045 12.955 44 24 44C35.045 44 44 35.045 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#FFC107"/>
      <path d="M6.306 14.691L12.877 19.51C14.655 15.108 18.961 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C16.318 4 9.656 8.337 6.306 14.691Z" fill="#FF3D00"/>
      <path d="M24 44C29.166 44 33.86 42.023 37.409 38.808L31.219 33.57C29.211 35.091 26.715 36 24 36C18.798 36 14.381 32.683 12.717 28.054L6.195 33.079C9.505 39.556 16.227 44 24 44Z" fill="#4CAF50"/>
      <path d="M43.611 20.083H42V20H24V28H35.303C34.511 30.237 33.072 32.166 31.216 33.571L31.219 33.569L37.409 38.807C36.971 39.205 44 34 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#1976D2"/>
    </svg>
  );
}

// ── IN-BETWEEN EDUCATIONAL TIP COMPONENT ──────────────────────
function PlinthTip({ title, children }) {
  return (
    <div className="flex items-start gap-2.5 p-3 rounded-[6px] bg-accent/5 border border-accent/20 text-left">
      <div className="w-5 h-5 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0 mt-0.5">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      </div>
      <div className="text-[12px] leading-relaxed">
        {title && <span className="font-semibold text-ink block mb-0.5">{title}</span>}
        <span className="text-inksoft">{children}</span>
      </div>
    </div>
  );
}

// ── STEP INDICATOR ───────────────────────────────────────────
function StepDots({ total, current }) {
  return (
    <div className="flex items-center gap-2 justify-center mb-6">
      {Array.from({ length: total }).map((_, i) => (
        <div
          key={i}
          className={`rounded-full transition-all duration-300 ${
            i === current
              ? "w-6 h-2 bg-accent"
              : i < current
              ? "w-2 h-2 bg-accent/40"
              : "w-2 h-2 bg-line"
          }`}
        />
      ))}
    </div>
  );
}

export default function SignupPage() {
  const supabase = createClient();
  const router = useRouter();

  // ── STEP STATE ───────────────────────────────────────────────
  const [step, setStep] = useState(0);
  const [role, setRole] = useState(""); // "student" | "client" | "firm"

  // ── ARCHITECT / STUDENT FIELDS ───────────────────────────────
  const [profType, setProfType] = useState(""); // "architect" | "student"
  const [workplace, setWorkplace] = useState("");
  const [workRole, setWorkRole] = useState("");
  const [university, setUniversity] = useState("");
  const [studyYear, setStudyYear] = useState("");
  const [skills, setSkills] = useState([]);
  const [customSkill, setCustomSkill] = useState("");

  // ── CLIENT FIELDS ────────────────────────────────────────────
  const [clientType, setClientType] = useState("");
  const [clientLooking, setClientLooking] = useState([]);
  const [clientBudgetRange, setClientBudgetRange] = useState("");
  const [clientOrgName, setClientOrgName] = useState("");

  // ── FIRM FIELDS ──────────────────────────────────────────────
  const [companyName, setCompanyName] = useState("");
  const [companyType, setCompanyType] = useState(COMPANY_TYPES[0]);
  const [district, setDistrict] = useState(BD_DISTRICTS[0] || "Dhaka");
  const [website, setWebsite] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [yearFounded, setYearFounded] = useState("");
  const [description, setDescription] = useState("");

  // ── COMMON FIELDS ─────────────────────────────────────────────
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");

  // ── UI STATE ─────────────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const toggleSkill = (s) =>
    setSkills((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const toggleClientLooking = (s) =>
    setClientLooking((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const signInWithGoogle = async () => {
    setError("");
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (oauthError) {
      if (oauthError.message?.toLowerCase().includes("not enabled") || oauthError.message?.toLowerCase().includes("provider")) {
        setError("Google Sign-In is not enabled in your Supabase project settings yet. Please sign up with email below or enable Google Provider in the Supabase Dashboard.");
      } else {
        setError(oauthError.message || "Failed to initialize Google Sign-In.");
      }
    }
  };

  function getTotalSteps() {
    if (!role) return 1;
    if (role === "student") return 4;
    if (role === "client") return 4;
    if (role === "firm") return 3;
    return 1;
  }

  function canProceed() {
    if (step === 0) return !!role;
    if (role === "student") {
      if (step === 1) return !!profType;
      if (step === 2) return true;
      if (step === 3) return displayName.trim().length >= 2 && email.includes("@") && checkPasswordStrength(password).isStrong;
    }
    if (role === "client") {
      if (step === 1) return !!clientType;
      if (step === 2) return clientLooking.length > 0;
      if (step === 3) return displayName.trim().length >= 2 && email.includes("@") && checkPasswordStrength(password).isStrong;
    }
    if (role === "firm") {
      if (step === 1) return companyName.trim().length >= 3 && contactName.trim().length >= 2 && contactRole.trim().length >= 2 && email.includes("@");
      if (step === 2) return checkPasswordStrength(password).isStrong;
    }
    return false;
  }

  const next = () => { setError(""); setStep((s) => s + 1); };
  const back = () => { setError(""); setStep((s) => s - 1); };

  const submit = async () => {
    setError("");
    setLoading(true);

    const finalEmail = email.trim().toLowerCase();
    const { data, error: signUpError } = await supabase.auth.signUp({ email: finalEmail, password });
    if (signUpError) { setError(signUpError.message); setLoading(false); return; }

    const user = data.user;
    if (!user) { setError("Check your inbox to confirm your email, then log in."); setLoading(false); return; }

    let agentCode = null;
    for (let i = 0; i < 5; i++) {
      const candidate = makeAgentCode();
      const { data: clash } = await supabase.from("profiles").select("id").eq("agent_code", candidate).limit(1);
      if (!clash || clash.length === 0) { agentCode = candidate; break; }
    }
    if (!agentCode) agentCode = makeAgentCode() + Date.now().toString(36).slice(-3).toUpperCase();

    const profileDisplayName = role === "firm" ? companyName.trim() : displayName.trim() || "Unnamed";

    const allSkills = [...skills];
    if (customSkill.trim() && !allSkills.includes(customSkill.trim())) allSkills.push(customSkill.trim());

    let autoBio = "";
    if (role === "student" && profType === "architect" && workplace.trim()) {
      autoBio = `${workRole.trim() || "Architect"} at ${workplace.trim()}.`;
    } else if (role === "student" && profType === "student" && university.trim()) {
      autoBio = `Architecture student${studyYear ? ` (${studyYear})` : ""} at ${university.trim()}.`;
    } else if (role === "client" && clientType) {
      autoBio = `${clientType}${clientOrgName.trim() ? ` — ${clientOrgName.trim()}` : ""}.`;
    }

    const { error: profileError } = await supabase.from("profiles").insert({
      id: user.id,
      agent_code: agentCode,
      display_name: profileDisplayName,
      account_type: role,
      skills: allSkills,
      bio: autoBio,
      verification_status: "unverified",
    });

    if (profileError) { setError(profileError.message); setLoading(false); return; }

    trackSignUp("email", role);

    if (role === "firm") {
      const cleanWebsite = website.trim() ? (website.trim().startsWith("http") ? website.trim() : `https://${website.trim()}`) : "";
      const { error: firmError } = await supabase.from("firms").insert({
        profile_id: user.id,
        company_name: companyName.trim(),
        company_type: companyType,
        district,
        website: cleanWebsite,
        company_email: finalEmail,
        contact_person_name: contactName.trim(),
        contact_person_role: contactRole.trim(),
        year_founded: yearFounded ? parseInt(yearFounded, 10) : null,
        description: description.trim(),
        verification_status: "pending",
      });
      if (firmError) { setError("Could not create firm: " + firmError.message); setLoading(false); return; }
      try { await supabase.rpc("notify_firm_verification_request", { p_firm_name: companyName.trim(), p_firm_user_id: user.id }); } catch {}
    }

    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "welcome", payload: { to: finalEmail, name: profileDisplayName } }),
      });
    } catch {}

    const isAdmin = await checkIsAdmin(supabase);
    router.push(isAdmin ? "/admin" : "/dashboard");
    router.refresh();
    setLoading(false);
  };

  const totalSteps = getTotalSteps();

  return (
    <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mb-1.5">
        Create your account
      </h1>
      <p className="text-[13.5px] text-inksoft mb-5">
        Join Plinth &mdash; Bangladesh's dedicated architecture &amp; design marketplace.
      </p>

      {/* Google Sign-Up */}
      <button
        type="button"
        onClick={signInWithGoogle}
        className="w-full h-11 flex items-center justify-center gap-3 rounded-[4px] border border-line bg-paper hover:bg-paperdim text-[14px] font-medium text-ink transition-colors mb-2 shadow-sm"
      >
        <GoogleIcon /> Continue with Google
      </button>

      {error && (
        <div className="mb-4 p-3 rounded-[6px] bg-red-500/10 border border-red-500/25 text-red-500 text-[12.5px] leading-relaxed">
          {error}
        </div>
      )}

      <div className="flex items-center gap-3 mb-5">
        <div className="flex-1 h-px bg-line" />
        <span className="text-[12px] text-inksoft">or sign up with email</span>
        <div className="flex-1 h-px bg-line" />
      </div>

      {/* Step dots */}
      {role && <StepDots total={totalSteps} current={step} />}

      <div className="border border-line rounded-[8px] bg-surface p-5 sm:p-7 space-y-5 shadow-sm">

        {/* ═══ STEP 0: Choose Role + Site Intro ═══ */}
        {step === 0 && (
          <>
            {/* Quick 3-point site highlights */}
            <div className="p-3.5 rounded-[6px] bg-paperdim/70 border border-line grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-accent/15 text-accent flex items-center justify-center shrink-0">
                  <ShieldCheckIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11.5px] font-bold text-ink leading-tight">Escrow Safety</div>
                  <div className="text-[10px] text-inksoft leading-tight">Funds held before work starts</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-accent/15 text-accent flex items-center justify-center shrink-0">
                  <WalletIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11.5px] font-bold text-ink leading-tight">Instant Wallet</div>
                  <div className="text-[10px] text-inksoft leading-tight">Direct bKash wallet payouts</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-accent/15 text-accent flex items-center justify-center shrink-0">
                  <UsersIcon className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-[11.5px] font-bold text-ink leading-tight">Direct Network</div>
                  <div className="text-[10px] text-inksoft leading-tight">Built for BD architecture</div>
                </div>
              </div>
            </div>

            <p className="text-[13.5px] font-semibold text-ink pt-1">Select your account type:</p>
            <div className="grid grid-cols-1 gap-2.5">
              {[
                {
                  value: "student",
                  title: "Architect / Student",
                  desc: "Offer drafting, 3D visualisations, modeling, or physical model services.",
                  icon: <CompassIcon className="w-5 h-5" />,
                },
                {
                  value: "client",
                  title: "Client",
                  desc: "Hire verified architects or students with 100% escrow protection.",
                  icon: <BriefcaseIcon className="w-5 h-5" />,
                },
                {
                  value: "firm",
                  title: "Architecture Firm",
                  desc: "Register your studio to hire talent or delegate project deadlines.",
                  icon: <BuildingIcon className="w-5 h-5" />,
                },
              ].map(({ value, title, desc, icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRole(value)}
                  className={`w-full text-left p-3.5 rounded-[6px] border-2 transition-all flex items-start gap-3.5 ${
                    role === value
                      ? "border-accent bg-accent/5 shadow-sm"
                      : "border-line hover:border-accent/40 bg-paper"
                  }`}
                >
                  <div className={`w-9 h-9 rounded-[6px] flex items-center justify-center shrink-0 mt-0.5 ${
                    role === value ? "bg-accent text-white" : "bg-paperdim text-ink"
                  }`}>
                    {icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink leading-snug">{title}</p>
                    <p className="text-[12px] text-inksoft mt-0.5 leading-snug">{desc}</p>
                  </div>
                </button>
              ))}
            </div>

            <PrimaryButton
              className="w-full mt-2"
              disabled={!role}
              onClick={next}
            >
              Continue &rarr;
            </PrimaryButton>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 1: Architect or Student? ═══ */}
        {role === "student" && step === 1 && (
          <>
            <PlinthTip title="Guaranteed payments on every project">
              Clients fund milestone escrow before you start drafting. When your work is approved, earnings release directly to your Plinth wallet with zero payment disputes.
            </PlinthTip>

            <p className="text-[13.5px] font-semibold text-ink">Are you a practicing architect or a student?</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                {
                  value: "architect",
                  title: "Practicing Architect",
                  desc: "Working at a firm, studio, or as an independent consultant.",
                  icon: <PenToolIcon className="w-5 h-5" />,
                },
                {
                  value: "student",
                  title: "Architecture Student",
                  desc: "Enrolled in an undergraduate or master's architecture program.",
                  icon: <GraduationCapIcon className="w-5 h-5" />,
                },
              ].map(({ value, title, desc, icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setProfType(value)}
                  className={`w-full text-left p-3.5 rounded-[6px] border-2 transition-all flex items-start gap-3 ${
                    profType === value ? "border-accent bg-accent/5 shadow-sm" : "border-line hover:border-accent/40 bg-paper"
                  }`}
                >
                  <div className={`w-8 h-8 rounded-[6px] flex items-center justify-center shrink-0 mt-0.5 ${
                    profType === value ? "bg-accent text-white" : "bg-paperdim text-ink"
                  }`}>
                    {icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold text-ink leading-snug">{title}</p>
                    <p className="text-[11.5px] text-inksoft mt-0.5 leading-snug">{desc}</p>
                  </div>
                </button>
              ))}
            </div>

            {/* Architect: workplace */}
            {profType === "architect" && (
              <div className="space-y-3 mt-2">
                <div>
                  <label className="text-[12.5px] font-medium text-ink mb-1 block">Where do you work? <span className="text-inksoft font-normal">(optional)</span></label>
                  <input
                    type="text"
                    value={workplace}
                    onChange={(e) => setWorkplace(e.target.value)}
                    placeholder="e.g. Sthapati Associates, Freelance"
                    className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="text-[12.5px] font-medium text-ink mb-1 block">Your role there <span className="text-inksoft font-normal">(optional)</span></label>
                  <input
                    type="text"
                    value={workRole}
                    onChange={(e) => setWorkRole(e.target.value)}
                    placeholder="e.g. Junior Architect, Visualizer, Project Lead"
                    className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}

            {/* Student: university */}
            {profType === "student" && (
              <div className="space-y-3 mt-2">
                <div>
                  <label className="text-[12.5px] font-medium text-ink mb-1 block">Which university? <span className="text-inksoft font-normal">(optional)</span></label>
                  <select
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                  >
                    <option value="">Select university&hellip;</option>
                    {BD_UNIVERSITIES.map((u) => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[12.5px] font-medium text-ink mb-1 block">Year of study <span className="text-inksoft font-normal">(optional)</span></label>
                  <select
                    value={studyYear}
                    onChange={(e) => setStudyYear(e.target.value)}
                    className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                  >
                    <option value="">Select year&hellip;</option>
                    {["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Post-graduate"].map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={!profType} onClick={next}>Continue &rarr;</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 2: Skills ═══ */}
        {role === "student" && step === 2 && (
          <>
            <PlinthTip title="How studios discover your profile">
              Clients and studios filter experts by exact software capabilities (AutoCAD, Revit, Lumion, Rhino, ArchiCAD, 3D Printing). Adding your exact skills boosts your match score for project invitations.
            </PlinthTip>

            <p className="text-[13.5px] font-semibold text-ink">What are your skills? <span className="text-inksoft font-normal">(pick all that apply)</span></p>
            <div className="flex flex-wrap gap-1.5 max-h-60 overflow-y-auto pr-1">
              {SKILL_OPTIONS.filter(s => s !== "Other").map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSkill(s)}
                  className={`text-[12px] px-2.5 py-1 rounded-[3px] border transition-colors ${
                    skills.includes(s) ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:border-ink hover:text-ink bg-paper"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {/* Custom / Other skill */}
            <div>
              <label className="text-[12px] font-medium text-inksoft mb-1 block">Have a unique software or specialized skill not listed? Add it:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customSkill}
                  onChange={(e) => setCustomSkill(e.target.value)}
                  placeholder="e.g. Karamba3D, Houdini, Clay Modeling, CNC Milling&hellip;"
                  className="flex-1 h-9 px-3 rounded-[4px] border border-line text-[13px] text-ink bg-paper outline-none focus:border-accent"
                />
                {customSkill.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      if (customSkill.trim() && !skills.includes(customSkill.trim())) {
                        setSkills(s => [...s, customSkill.trim()]);
                      }
                      setCustomSkill("");
                    }}
                    className="h-9 px-3 rounded-[4px] border border-accent text-accent text-[12.5px] font-medium hover:bg-accent/10 transition-colors"
                  >
                    + Add
                  </button>
                )}
              </div>
              {/* Show added custom skills */}
              {skills.filter(s => !SKILL_OPTIONS.includes(s)).length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {skills.filter(s => !SKILL_OPTIONS.includes(s)).map(s => (
                    <span key={s} className="text-[12px] px-2.5 py-1 rounded-[3px] border bg-accent/10 text-accent border-accent/30 flex items-center gap-1.5">
                      {s}
                      <button type="button" onClick={() => setSkills(cur => cur.filter(x => x !== s))} className="text-accent/60 hover:text-red-500">&times;</button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" onClick={next}>Continue &rarr;</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 3: Account credentials ═══ */}
        {role === "student" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Almost done &mdash; create your login</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Full Name *</label>
              <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Priyo Rahman" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Email *</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="yourname@gmail.com" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12.5px] font-medium text-ink block">Password *</label>
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-[12px] text-accent hover:underline">{showPassword ? "Hide" : "Show"}</button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Min. 8 characters with a number"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper focus:border-accent outline-none"
              />
              <PasswordStrengthMeter password={password} />
            </div>

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !canProceed()} onClick={submit}>
                {loading ? "Creating account&hellip;" : "Complete Registration"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 1: Who are you? ═══ */}
        {role === "client" && step === 1 && (
          <>
            <PlinthTip title="Hire vetted architectural talent">
              Plinth connects you directly with talented architecture students and licensed architects across Bangladesh. Every project deal is protected by milestone escrow.
            </PlinthTip>

            <p className="text-[13.5px] font-semibold text-ink">What best describes you?</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CLIENT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setClientType(t)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-[6px] border-2 text-[13px] font-medium transition-all ${
                    clientType === t ? "border-accent bg-accent/5 text-accent shadow-sm" : "border-line text-inksoft hover:border-accent/40 hover:text-ink bg-paper"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Organization or project name <span className="text-inksoft font-normal">(optional)</span></label>
              <input type="text" value={clientOrgName} onChange={(e) => setClientOrgName(e.target.value)} placeholder="e.g. Dhaka Properties, Personal Residence" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={!clientType} onClick={next}>Continue &rarr;</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 2: What are you looking for? ═══ */}
        {role === "client" && step === 2 && (
          <>
            <PlinthTip title="Complete escrow control">
              You only release funds when drawings or 3D models meet your requirements. If deliverables don't match agreed milestones, Plinth escrow support steps in.
            </PlinthTip>

            <p className="text-[13.5px] font-semibold text-ink">What services are you looking for? <span className="text-inksoft font-normal">(select all that apply)</span></p>
            <div className="flex flex-wrap gap-1.5">
              {CLIENT_LOOKING_FOR.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleClientLooking(t)}
                  className={`text-[12px] px-3 py-1.5 rounded-[4px] border-2 transition-all ${
                    clientLooking.includes(t) ? "border-accent bg-accent/5 text-accent font-medium shadow-sm" : "border-line text-inksoft hover:border-accent/40 hover:text-ink bg-paper"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Expected budget range <span className="text-inksoft font-normal">(optional)</span></label>
              <select value={clientBudgetRange} onChange={(e) => setClientBudgetRange(e.target.value)} className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent">
                <option value="">Select range&hellip;</option>
                {["Under ৳5,000", "৳5,000 – ৳15,000", "৳15,000 – ৳30,000", "৳30,000 – ৳60,000", "৳60,000 – ৳1,00,000", "Above ৳1,00,000", "Negotiable"].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={clientLooking.length === 0} onClick={next}>Continue &rarr;</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 3: Account credentials ═══ */}
        {role === "client" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Almost done &mdash; create your client account</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Full Name *</label>
              <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Sajid Hasan" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Email *</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="yourname@gmail.com" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12.5px] font-medium text-ink block">Password *</label>
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-[12px] text-accent hover:underline">{showPassword ? "Hide" : "Show"}</button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Min. 8 characters with a number"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper focus:border-accent outline-none"
              />
              <PasswordStrengthMeter password={password} />
            </div>

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !canProceed()} onClick={submit}>
                {loading ? "Creating account&hellip;" : "Complete Registration"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ FIRM — Step 1: Firm Details ═══ */}
        {role === "firm" && step === 1 && (
          <>
            <PlinthTip title="Scale your studio on demand">
              Meet peak deadlines by outsourcing visualization, BIM models, and drafting to verified Bangladeshi architecture talent. Verified firms receive priority talent radar matching and an official verified studio badge.
            </PlinthTip>

            <p className="text-[13.5px] font-semibold text-ink">Tell us about your firm</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Company Name *</label>
              <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Studio Morphogenesis" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">Company Type *</label>
                <select value={companyType} onChange={(e) => setCompanyType(e.target.value)} className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent">
                  {COMPANY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">District *</label>
                <select value={district} onChange={(e) => setDistrict(e.target.value)} className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent">
                  {BD_DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Company Email *</label>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="info@yourfirm.com" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">Contact Person *</label>
                <input type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="e.g. Ar. Mahfuz Khan" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
              </div>
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">Their Role *</label>
                <input type="text" value={contactRole} onChange={(e) => setContactRole(e.target.value)} placeholder="e.g. Principal Architect" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">Website <span className="text-inksoft font-normal">(optional)</span></label>
                <input type="text" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://yourfirm.com" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
              </div>
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1 block">Year Founded <span className="text-inksoft font-normal">(optional)</span></label>
                <input type="number" min="1900" max={new Date().getFullYear()} value={yearFounded} onChange={(e) => setYearFounded(e.target.value)} placeholder="e.g. 2015" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
              </div>
            </div>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Short Description <span className="text-inksoft font-normal">(optional)</span></label>
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value.slice(0, 500))} placeholder="Briefly describe your firm's projects or specializations&hellip;" className="w-full px-3 py-2 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none resize-none focus:border-accent" />
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={companyName.trim().length < 3 || contactName.trim().length < 2 || contactRole.trim().length < 2 || !email.includes("@")} onClick={next}>Continue &rarr;</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ FIRM — Step 2: Password ═══ */}
        {role === "firm" && step === 2 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Set a password for your firm account</p>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[12.5px] font-medium text-ink block">Password *</label>
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-[12px] text-accent hover:underline">{showPassword ? "Hide" : "Show"}</button>
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Min. 8 characters with a number"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper focus:border-accent outline-none"
              />
              <PasswordStrengthMeter password={password} />
            </div>

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !checkPasswordStrength(password).isStrong} onClick={submit}>
                {loading ? "Creating account&hellip;" : "Register Firm Account"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* Always show login link at bottom */}
        <div className="pt-2 border-t border-line text-center space-y-2">
          <p className="text-[11.5px] text-inksoft">
            By creating an account, you agree to Plinth&apos;s{" "}
            <Link href="/terms" className="text-accent hover:underline">Terms &amp; Conditions</Link>.
          </p>
          <p className="text-[13px] text-inksoft">
            Already have an account?{" "}
            <Link href="/login" className="text-accent font-medium hover:underline">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
