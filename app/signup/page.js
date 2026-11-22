"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SKILL_OPTIONS, makeAgentCode } from "../../components/ui";
import { BD_DISTRICTS } from "../../lib/districts";
import PasswordStrengthMeter, { checkPasswordStrength } from "../../components/PasswordStrengthMeter";
import { checkIsAdmin } from "../../lib/admin";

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

// Step indicator component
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

// Google SVG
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

export default function SignupPage() {
  const supabase = createClient();
  const router = useRouter();

  // ── STEP STATE ───────────────────────────────────────────────
  const [step, setStep] = useState(0);
  const [role, setRole] = useState(""); // "student" | "client" | "firm"

  // ── ARCHITECT / STUDENT FIELDS ───────────────────────────────
  const [profType, setProfType] = useState(""); // "architect" | "student"
  const [workplace, setWorkplace] = useState(""); // firm/studio name (architect)
  const [workRole, setWorkRole] = useState(""); // role at workplace
  const [university, setUniversity] = useState(""); // student
  const [studyYear, setStudyYear] = useState(""); // "1st Year" etc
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
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  // ── STEP CONFIG ───────────────────────────────────────────────
  // Steps differ by role. We compute them dynamically.
  function getTotalSteps() {
    if (!role) return 1;
    if (role === "student") return 4; // role pick → prof type → skills → account
    if (role === "client") return 4;  // role pick → who are you → what need → account
    if (role === "firm") return 3;    // role pick → firm details → account
    return 1;
  }

  function canProceed() {
    if (step === 0) return !!role;
    if (role === "student") {
      if (step === 1) return !!profType;
      if (step === 2) return true; // skills optional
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

  // ── SUBMIT ────────────────────────────────────────────────────
  const submit = async () => {
    setError("");
    setLoading(true);

    const finalEmail = email.trim().toLowerCase();
    const { data, error: signUpError } = await supabase.auth.signUp({ email: finalEmail, password });
    if (signUpError) { setError(signUpError.message); setLoading(false); return; }

    const user = data.user;
    if (!user) { setError("Check your inbox to confirm your email, then log in."); setLoading(false); return; }

    // Generate Agent Code
    let agentCode = null;
    for (let i = 0; i < 5; i++) {
      const candidate = makeAgentCode();
      const { data: clash } = await supabase.from("profiles").select("id").eq("agent_code", candidate).limit(1);
      if (!clash || clash.length === 0) { agentCode = candidate; break; }
    }
    if (!agentCode) agentCode = makeAgentCode() + Date.now().toString(36).slice(-3).toUpperCase();

    const profileDisplayName = role === "firm" ? companyName.trim() : displayName.trim() || "Unnamed";

    // Build extra profile metadata
    const allSkills = [...skills];
    if (customSkill.trim() && !allSkills.includes(customSkill.trim())) allSkills.push(customSkill.trim());

    // Build bio automatically from signup answers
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

    // Firm: insert firms table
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

    // Welcome email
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

  // ── RENDER ────────────────────────────────────────────────────
  return (
    <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mb-1.5">
        Create your account
      </h1>
      <p className="text-[13.5px] text-inksoft mb-6">Join Plinth — Bangladesh's architecture marketplace.</p>

      {/* Google Sign-Up (always visible) */}
      <button
        type="button"
        onClick={signInWithGoogle}
        className="w-full h-11 flex items-center justify-center gap-3 rounded-[4px] border border-line bg-paper hover:bg-paperdim text-[14px] font-medium text-ink transition-colors mb-4"
      >
        <GoogleIcon /> Continue with Google
      </button>
      <div className="flex items-center gap-3 mb-6">
        <div className="flex-1 h-px bg-line" />
        <span className="text-[12px] text-inksoft">or sign up with email</span>
        <div className="flex-1 h-px bg-line" />
      </div>

      {/* Step dots */}
      {role && <StepDots total={totalSteps} current={step} />}

      <div className="border border-line rounded-[8px] bg-surface p-5 sm:p-7 space-y-5">

        {/* ═══ STEP 0: Choose Role ═══ */}
        {step === 0 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Who are you joining as?</p>
            <div className="grid grid-cols-1 gap-3">
              {[
                { value: "student", label: "🏛️ Architect / Student", desc: "I offer design services, drafting, rendering, or modeling." },
                { value: "client", label: "🏗️ Client", desc: "I want to hire someone for my architecture or design project." },
                { value: "firm", label: "🏢 Architecture Firm", desc: "I'm registering a studio, firm, or design company." },
              ].map(({ value, label, desc }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRole(value)}
                  className={`w-full text-left p-4 rounded-[6px] border-2 transition-all ${
                    role === value ? "border-accent bg-accent/5" : "border-line hover:border-accent/40"
                  }`}
                >
                  <p className="text-[14px] font-semibold text-ink">{label}</p>
                  <p className="text-[12.5px] text-inksoft mt-0.5">{desc}</p>
                </button>
              ))}
            </div>
            <PrimaryButton
              className="w-full mt-2"
              disabled={!role}
              onClick={next}
            >
              Continue →
            </PrimaryButton>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 1: Architect or Student? ═══ */}
        {role === "student" && step === 1 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Are you a practicing architect or a student?</p>
            <div className="grid grid-cols-1 gap-3">
              {[
                { value: "architect", label: "🧑‍💼 Practicing Architect", desc: "I work at a firm, studio, or as a freelancer." },
                { value: "student", label: "🎓 Architecture Student", desc: "I'm currently enrolled in an architecture programme." },
              ].map(({ value, label, desc }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setProfType(value)}
                  className={`w-full text-left p-4 rounded-[6px] border-2 transition-all ${
                    profType === value ? "border-accent bg-accent/5" : "border-line hover:border-accent/40"
                  }`}
                >
                  <p className="text-[14px] font-semibold text-ink">{label}</p>
                  <p className="text-[12.5px] text-inksoft mt-0.5">{desc}</p>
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
                    placeholder="e.g. Junior Architect, Senior Designer"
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
                    <option value="">Select university…</option>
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
                    <option value="">Select year…</option>
                    {["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Post-graduate"].map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={!profType} onClick={next}>Continue →</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 2: Skills ═══ */}
        {role === "student" && step === 2 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">What are your skills? <span className="text-inksoft font-normal">(pick all that apply)</span></p>
            <div className="flex flex-wrap gap-1.5 max-h-64 overflow-y-auto pr-1">
              {SKILL_OPTIONS.filter(s => s !== "Other").map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleSkill(s)}
                  className={`text-[12px] px-2.5 py-1 rounded-[3px] border transition-colors ${
                    skills.includes(s) ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:border-ink hover:text-ink"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            {/* Custom / Other skill */}
            <div>
              <label className="text-[12px] font-medium text-inksoft mb-1 block">Have a unique software or skill not listed? Add it:</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customSkill}
                  onChange={(e) => setCustomSkill(e.target.value)}
                  placeholder="e.g. Karamba3D, Houdini, Adobe XD…"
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
                      <button type="button" onClick={() => setSkills(cur => cur.filter(x => x !== s))} className="text-accent/60 hover:text-red-500">×</button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" onClick={next}>Continue →</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ STUDENT/ARCHITECT — Step 3: Account credentials ═══ */}
        {role === "student" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Almost done — create your account</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Your Name *</label>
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
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !canProceed()} onClick={submit}>
                {loading ? "Creating…" : "Create Account"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 1: Who are you? ═══ */}
        {role === "client" && step === 1 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">What best describes you?</p>
            <div className="grid grid-cols-1 gap-2">
              {CLIENT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setClientType(t)}
                  className={`w-full text-left px-4 py-3 rounded-[6px] border-2 text-[13.5px] font-medium transition-all ${
                    clientType === t ? "border-accent bg-accent/5 text-accent" : "border-line text-inksoft hover:border-accent/40 hover:text-ink"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {/* Optional org name */}
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Organisation or project name <span className="text-inksoft font-normal">(optional)</span></label>
              <input type="text" value={clientOrgName} onChange={(e) => setClientOrgName(e.target.value)} placeholder="e.g. Dhaka Properties Ltd, Personal Home" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={!clientType} onClick={next}>Continue →</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 2: What are you looking for? ═══ */}
        {role === "client" && step === 2 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">What are you looking for? <span className="text-inksoft font-normal">(select all that apply)</span></p>
            <div className="flex flex-wrap gap-2">
              {CLIENT_LOOKING_FOR.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleClientLooking(t)}
                  className={`text-[12.5px] px-3 py-1.5 rounded-[4px] border-2 transition-all ${
                    clientLooking.includes(t) ? "border-accent bg-accent/5 text-accent font-medium" : "border-line text-inksoft hover:border-accent/40 hover:text-ink"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {/* Budget range */}
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Approximate budget range <span className="text-inksoft font-normal">(optional)</span></label>
              <select value={clientBudgetRange} onChange={(e) => setClientBudgetRange(e.target.value)} className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent">
                <option value="">Select range…</option>
                {["Under ৳5,000", "৳5,000 – ৳15,000", "৳15,000 – ৳30,000", "৳30,000 – ৳60,000", "৳60,000 – ৳1,00,000", "Above ৳1,00,000", "Not sure yet"].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={clientLooking.length === 0} onClick={next}>Continue →</PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ CLIENT — Step 3: Account credentials ═══ */}
        {role === "client" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Almost done — create your account</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Your Name *</label>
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
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !canProceed()} onClick={submit}>
                {loading ? "Creating…" : "Create Client Account"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* ═══ FIRM — Step 1: Firm Details ═══ */}
        {role === "firm" && step === 1 && (
          <>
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
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value.slice(0, 500))} placeholder="Briefly describe your firm…" className="w-full px-3 py-2 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none resize-none focus:border-accent" />
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={companyName.trim().length < 3 || contactName.trim().length < 2 || contactRole.trim().length < 2 || !email.includes("@")} onClick={next}>Continue →</PrimaryButton>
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
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">← Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !checkPasswordStrength(password).isStrong} onClick={submit}>
                {loading ? "Creating…" : "Register Firm Account"}
              </PrimaryButton>
            </div>
          </>
        )}

        {/* Always show login link at bottom */}
        <div className="pt-2 border-t border-line text-center">
          <p className="text-[13px] text-inksoft">
            Already have an account?{" "}
            <Link href="/login" className="text-accent font-medium hover:underline">Log in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
