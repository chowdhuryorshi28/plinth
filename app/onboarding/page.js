"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SKILL_OPTIONS } from "../../components/ui";
import { BD_DISTRICTS } from "../../lib/districts";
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

// ── SVG ICONS ──────────────────────────────────────────────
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

export default function OnboardingPage() {
  const supabase = createClient();
  const router = useRouter();

  const [checking, setChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);

  // ── STEP STATE ───────────────────────────────────────────────
  const [step, setStep] = useState(0);
  const [role, setRole] = useState("");

  // ── ARCHITECT / STUDENT FIELDS ───────────────────────────────
  const [profType, setProfType] = useState("");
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
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }
      setCurrentUser(user);

      // Fetch profile to verify if onboarding is needed
      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (prof) {
        if (prof.account_type && prof.account_type !== "pending_onboarding") {
          // Already completed onboarding!
          router.push("/dashboard");
          return;
        }
        if (prof.display_name && prof.display_name !== "User") {
          setDisplayName(prof.display_name);
        } else if (user.user_metadata?.full_name) {
          setDisplayName(user.user_metadata.full_name);
        }
      } else {
        if (user.user_metadata?.full_name) {
          setDisplayName(user.user_metadata.full_name);
        }
      }
      setChecking(false);
    }
    init();
  }, [router, supabase]);

  const toggleSkill = (s) =>
    setSkills((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const toggleClientLooking = (s) =>
    setClientLooking((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  function getTotalSteps() {
    if (!role) return 1;
    if (role === "student") return 4;
    if (role === "client") return 4;
    if (role === "firm") return 2;
    return 1;
  }

  function canProceed() {
    if (step === 0) return !!role;
    if (role === "student") {
      if (step === 1) return !!profType;
      if (step === 2) return true;
      if (step === 3) return displayName.trim().length >= 2;
    }
    if (role === "client") {
      if (step === 1) return !!clientType;
      if (step === 2) return clientLooking.length > 0;
      if (step === 3) return displayName.trim().length >= 2;
    }
    if (role === "firm") {
      if (step === 1) return companyName.trim().length >= 3 && contactName.trim().length >= 2 && contactRole.trim().length >= 2;
    }
    return false;
  }

  const next = () => { setError(""); setStep((s) => s + 1); };
  const back = () => { setError(""); setStep((s) => s - 1); };

  const submit = async () => {
    if (!currentUser) return;
    setError("");
    setLoading(true);

    const allSkills = [...skills];
    if (customSkill.trim() && !allSkills.includes(customSkill.trim())) {
      allSkills.push(customSkill.trim());
    }

    let autoBio = "";
    if (role === "student" && profType === "architect" && workplace.trim()) {
      autoBio = `${workRole.trim() || "Architect"} at ${workplace.trim()}.`;
    } else if (role === "student" && profType === "student" && university.trim()) {
      autoBio = `Architecture student${studyYear ? ` (${studyYear})` : ""} at ${university.trim()}.`;
    } else if (role === "client" && clientType) {
      autoBio = `${clientType}${clientOrgName.trim() ? ` — ${clientOrgName.trim()}` : ""}.`;
    }

    const finalDisplayName = role === "firm" ? companyName.trim() : displayName.trim() || "User";

    // Update profile
    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        display_name: finalDisplayName,
        account_type: role,
        skills: allSkills,
        bio: autoBio,
      })
      .eq("id", currentUser.id);

    if (profileError) {
      setError(profileError.message || "Failed to update profile.");
      setLoading(false);
      return;
    }

    // If firm, insert firm record
    if (role === "firm") {
      const cleanWebsite = website.trim() ? (website.trim().startsWith("http") ? website.trim() : `https://${website.trim()}`) : "";
      const { error: firmError } = await supabase.from("firms").insert({
        profile_id: currentUser.id,
        company_name: companyName.trim(),
        company_type: companyType,
        district,
        website: cleanWebsite,
        company_email: currentUser.email,
        contact_person_name: contactName.trim(),
        contact_person_role: contactRole.trim(),
        year_founded: yearFounded ? parseInt(yearFounded, 10) : null,
        description: description.trim(),
        verification_status: "pending",
      });
      if (firmError) {
        console.warn("Firm insert error:", firmError);
      }
      try {
        await supabase.rpc("notify_firm_verification_request", {
          p_firm_name: companyName.trim(),
          p_firm_user_id: currentUser.id,
        });
      } catch {}
    }

    const isAdmin = await checkIsAdmin(supabase);
    router.push(isAdmin ? "/admin" : "/dashboard");
    router.refresh();
  };

  if (checking) {
    return (
      <div className="w-full max-w-lg mx-auto px-4 py-20 text-center text-inksoft">
        Setting up your profile&hellip;
      </div>
    );
  }

  const totalSteps = getTotalSteps();

  return (
    <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="text-center mb-6">
        <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mb-1.5">
          Welcome to Plinth!
        </h1>
        <p className="text-[13.5px] text-inksoft">
          You're signed in via Google. Let's configure your profile so you get matched with the right projects.
        </p>
      </div>

      {/* Step dots */}
      {role && <StepDots total={totalSteps} current={step} />}

      <div className="border border-line rounded-[8px] bg-surface p-5 sm:p-7 space-y-5 shadow-sm">

        {/* ═══ STEP 0: Choose Role ═══ */}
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

        {/* ═══ STUDENT/ARCHITECT — Step 3: Confirm Profile Details ═══ */}
        {role === "student" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Confirm your public profile name</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Display Name *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Priyo Rahman"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
              />
              <p className="text-[11.5px] text-inksoft mt-1">This is how your name will appear to clients and on your portfolio showcase.</p>
            </div>

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !displayName.trim()} onClick={submit}>
                {loading ? "Saving&hellip;" : "Complete Setup & Enter Dashboard"}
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

        {/* ═══ CLIENT — Step 3: Confirm Name ═══ */}
        {role === "client" && step === 3 && (
          <>
            <p className="text-[13.5px] font-semibold text-ink">Confirm your public client name</p>
            <div>
              <label className="text-[12.5px] font-medium text-ink mb-1 block">Full Name *</label>
              <input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Sajid Hasan" className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent" />
            </div>

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !displayName.trim()} onClick={submit}>
                {loading ? "Saving&hellip;" : "Complete Setup & Enter Dashboard"}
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

            {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={back} className="flex-1 h-10 border border-line rounded-[4px] text-[13.5px] text-inksoft hover:text-ink transition-colors">&larr; Back</button>
              <PrimaryButton className="flex-1" disabled={loading || !canProceed()} onClick={submit}>
                {loading ? "Registering&hellip;" : "Register Firm & Enter Dashboard"}
              </PrimaryButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
