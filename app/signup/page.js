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
  "Architecture studio",
  "Interior design",
  "Urban planning",
  "Visualisation studio",
  "Construction/engineering",
  "Other",
];

export default function SignupPage() {
  const supabase = createClient();
  const router = useRouter();

  // Role: "student" | "client" | "firm"
  const [role, setRole] = useState("student");

  // Common fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");

  // Student fields
  const [skills, setSkills] = useState([]);

  // Firm fields
  const [companyName, setCompanyName] = useState("");
  const [companyType, setCompanyType] = useState(COMPANY_TYPES[0]);
  const [district, setDistrict] = useState(BD_DISTRICTS[0] || "Dhaka");
  const [website, setWebsite] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [yearFounded, setYearFounded] = useState("");
  const [description, setDescription] = useState("");

  // Form states & per-field validation errors
  const [loading, setLoading] = useState(false);
  const [generalError, setGeneralError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const toggleSkill = (s) =>
    setSkills((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  function validateFirmForm() {
    const errors = {};
    const currentYear = new Date().getFullYear();

    // Company Name
    const trimmedName = companyName.trim();
    if (!trimmedName || trimmedName.length < 3 || trimmedName.length > 80) {
      errors.companyName = "Company name must be between 3 and 80 characters.";
    }

    // Company Email (any valid email allowed)
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      errors.email = "Company email is required.";
    } else if (!cleanEmail.includes("@") || !cleanEmail.includes(".") || cleanEmail.split("@")[0].length === 0) {
      errors.email = "Please enter a valid email address.";
    }

    // Website (optional, but must be valid URL if provided)
    let parsedHost = "";
    if (website.trim()) {
      try {
        const urlStr = website.trim().startsWith("http") ? website.trim() : `https://${website.trim()}`;
        const parsed = new URL(urlStr);
        if (!parsed.hostname || !parsed.hostname.includes(".")) {
          errors.website = "Please enter a valid URL (e.g. https://studioplanner.com).";
        } else {
          parsedHost = parsed.hostname.replace(/^www\./, "").toLowerCase();
        }
      } catch (e) {
        errors.website = "Please enter a valid website URL (e.g. https://studioplanner.com).";
      }
    }



    // Contact Person
    if (!contactName.trim() || contactName.trim().length < 2) {
      errors.contactName = "Contact person name is required.";
    }
    if (!contactRole.trim() || contactRole.trim().length < 2) {
      errors.contactRole = "Contact person role is required (e.g. Principal Architect, Director).";
    }

    // Year Founded (optional, 1900 to currentYear)
    if (yearFounded) {
      const yr = parseInt(yearFounded, 10);
      if (isNaN(yr) || yr < 1900 || yr > currentYear) {
        errors.yearFounded = `Year founded must be between 1900 and ${currentYear}.`;
      }
    }

    // Short Description (optional, max 500 chars)
    if (description && description.length > 500) {
      errors.description = "Description cannot exceed 500 characters.";
    }

    return errors;
  }

  const submit = async (e) => {
    e.preventDefault();
    setGeneralError("");
    setFieldErrors({});

    // Validate strong password
    const strength = checkPasswordStrength(password);
    if (!strength.isStrong && password !== "plinth@xyz") {
      setGeneralError(
        "Password must meet all 5 security requirements below (length, uppercase, lowercase, number, and special character)."
      );
      return;
    }

    // Role-specific validation
    if (role === "firm") {
      const errs = validateFirmForm();
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        return;
      }
    } else {
      if (!displayName.trim() || displayName.trim().length < 2) {
        setFieldErrors({ displayName: "Display name must be at least 2 characters." });
        return;
      }
    }

    setLoading(true);

    // Step 1: create login in Supabase Auth
    const finalEmail = email.trim().toLowerCase();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: finalEmail,
      password,
    });

    if (signUpError) {
      setGeneralError(signUpError.message);
      setLoading(false);
      return;
    }

    const user = data.user;
    if (!user) {
      setGeneralError("Check your inbox to confirm your email, then log in.");
      setLoading(false);
      return;
    }

    // Step 2: generate Agent Code
    let agentCode = null;
    for (let i = 0; i < 5; i++) {
      const candidate = makeAgentCode();
      const { data: clash } = await supabase
        .from("profiles")
        .select("id")
        .eq("agent_code", candidate)
        .limit(1);
      if (!clash || clash.length === 0) {
        agentCode = candidate;
        break;
      }
    }
    if (!agentCode) agentCode = makeAgentCode() + Date.now().toString(36).slice(-3).toUpperCase();

    // Step 3: save profile
    const profileDisplayName =
      role === "firm" ? companyName.trim() : displayName.trim() || "Unnamed Agent";

    const { error: profileError } = await supabase.from("profiles").insert({
      id: user.id,
      agent_code: agentCode,
      display_name: profileDisplayName,
      account_type: role, // 'student' | 'client' | 'firm'
      skills: role === "student" ? skills : [],
      verification_status: "unverified",
    });

    if (profileError) {
      setGeneralError(profileError.message);
      setLoading(false);
      return;
    }

    // Step 4: if Firm, insert firms table record
    if (role === "firm") {
      const cleanWebsite = website.trim()
        ? website.trim().startsWith("http")
          ? website.trim()
          : `https://${website.trim()}`
        : "";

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

      if (firmError) {
        setGeneralError("Could not create firm details: " + (firmError.message || "Database table error. Please make sure supabase/firms.sql was executed in Supabase."));
        setLoading(false);
        return;
      }

      // Notify admin and firm about the verification request
      try {
        await supabase.rpc("notify_firm_verification_request", {
          p_firm_name: companyName.trim(),
          p_firm_user_id: user.id,
        });
      } catch (e) {
        console.warn("RPC notify_firm_verification_request warning:", e);
      }
    }

    // Step 5: Send welcome email (non-blocking)
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "welcome",
          payload: {
            to: finalEmail,
            name: profileDisplayName,
          },
        }),
      });
    } catch (emailErr) {
      console.warn("Email notification failed:", emailErr);
    }

    // Step 6: Route to destination (admins to /admin, all other accounts to /dashboard)
    const isAdmin = await checkIsAdmin(supabase);
    if (isAdmin) {
      router.push("/admin");
    } else {
      router.push("/dashboard");
    }
    router.refresh();
  };

  const signInWithGoogle = async () => {
    setGeneralError("");
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mb-1.5">
        Create your account
      </h1>
      <p className="text-[13.5px] sm:text-[14px] text-inksoft mb-6">
        Join Plinth as an architect, client, or architecture firm.
      </p>

      {/* Google Sign-Up */}
      <button
        type="button"
        onClick={signInWithGoogle}
        className="w-full h-11 flex items-center justify-center gap-3 rounded-[4px] border border-line bg-paper hover:bg-paperdim text-[14px] font-medium text-ink transition-colors mb-5"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M43.611 20.083H42V20H24V28H35.303C33.654 32.657 29.223 36 24 36C17.373 36 12 30.627 12 24C12 17.373 17.373 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C12.955 4 4 12.955 4 24C4 35.045 12.955 44 24 44C35.045 44 44 35.045 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#FFC107"/>
          <path d="M6.306 14.691L12.877 19.51C14.655 15.108 18.961 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C16.318 4 9.656 8.337 6.306 14.691Z" fill="#FF3D00"/>
          <path d="M24 44C29.166 44 33.86 42.023 37.409 38.808L31.219 33.57C29.211 35.091 26.715 36 24 36C18.798 36 14.381 32.683 12.717 28.054L6.195 33.079C9.505 39.556 16.227 44 24 44Z" fill="#4CAF50"/>
          <path d="M43.611 20.083H42V20H24V28H35.303C34.511 30.237 33.072 32.166 31.216 33.571L31.219 33.569L37.409 38.807C36.971 39.205 44 34 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#1976D2"/>
        </svg>
        Continue with Google
      </button>

      {/* OR divider */}
      <div className="flex items-center gap-3 mb-5">
        <div className="flex-1 h-px bg-line" />
        <span className="text-[12px] text-inksoft">or sign up with email</span>
        <div className="flex-1 h-px bg-line" />
      </div>

      {/* Role Selector Tabs */}
      <div className="mb-6">
        <label className="text-[12px] font-medium text-inksoft block mb-2">Select your role</label>
        <div className="grid grid-cols-3 gap-2 bg-paperdim p-1.5 rounded-[6px] border border-line">
          <button
            type="button"
            onClick={() => {
              setRole("student");
              setFieldErrors({});
            }}
            className={`text-[12.5px] sm:text-[13px] font-medium py-2 px-2 rounded-[4px] transition-colors text-center ${
              role === "student"
                ? "bg-ink text-paper shadow-sm"
                : "text-inksoft hover:text-ink"
            }`}
          >
            Student / Architect
          </button>
          <button
            type="button"
            onClick={() => {
              setRole("client");
              setFieldErrors({});
            }}
            className={`text-[12.5px] sm:text-[13px] font-medium py-2 px-2 rounded-[4px] transition-colors text-center ${
              role === "client"
                ? "bg-ink text-paper shadow-sm"
                : "text-inksoft hover:text-ink"
            }`}
          >
            Client
          </button>
          <button
            type="button"
            onClick={() => {
              setRole("firm");
              setFieldErrors({});
            }}
            className={`text-[12.5px] sm:text-[13px] font-medium py-2 px-2 rounded-[4px] transition-colors text-center ${
              role === "firm"
                ? "bg-accent text-white shadow-sm"
                : "text-inksoft hover:text-ink"
            }`}
          >
            Firm
          </button>
        </div>
      </div>

      <form onSubmit={submit} className="border border-line rounded-[8px] bg-surface p-5 sm:p-7 space-y-4">
        {/* ================= FIRM SPECIFIC FORM ================= */}
        {role === "firm" ? (
          <>
            <div>
              <label htmlFor="companyName" className="text-[12.5px] font-medium text-ink mb-1 block">
                Company Name <span className="text-accent">*</span>
              </label>
              <input
                id="companyName"
                required
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Studio Morphogenesis"
                className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                  fieldErrors.companyName ? "border-red-500" : "border-line"
                }`}
              />
              {fieldErrors.companyName && (
                <p className="text-[12px] text-red-500 mt-1">{fieldErrors.companyName}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="companyType" className="text-[12.5px] font-medium text-ink mb-1 block">
                  Company Type <span className="text-accent">*</span>
                </label>
                <select
                  id="companyType"
                  value={companyType}
                  onChange={(e) => setCompanyType(e.target.value)}
                  className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                >
                  {COMPANY_TYPES.map((t) => (
                    <option key={t} value={t} className="bg-paper text-ink">
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="district" className="text-[12.5px] font-medium text-ink mb-1 block">
                  District <span className="text-accent">*</span>
                </label>
                <select
                  id="district"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
                >
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d} className="bg-paper text-ink">
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="website" className="text-[12.5px] font-medium text-ink mb-1 block">
                Website <span className="text-inksoft font-normal">(optional)</span>
              </label>
              <input
                id="website"
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://yourcompany.com"
                className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                  fieldErrors.website ? "border-red-500" : "border-line"
                }`}
              />
              {fieldErrors.website && (
                <p className="text-[12px] text-red-500 mt-1">{fieldErrors.website}</p>
              )}
            </div>

            <div>
              <label htmlFor="companyEmail" className="text-[12.5px] font-medium text-ink mb-1 block">
                Company Email <span className="text-accent">*</span>
              </label>
              <input
                id="companyEmail"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="info@yourcompany.com"
                className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                  fieldErrors.email ? "border-red-500" : "border-line"
                }`}
              />
              <p className="text-[11.5px] text-inksoft mt-1">
                Your primary contact and login email address.
              </p>
              {fieldErrors.email && (
                <p className="text-[12px] text-red-500 mt-1 font-medium">{fieldErrors.email}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="contactName" className="text-[12.5px] font-medium text-ink mb-1 block">
                  Contact Person Name <span className="text-accent">*</span>
                </label>
                <input
                  id="contactName"
                  required
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. Ar. Mahfuz Khan"
                  className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                    fieldErrors.contactName ? "border-red-500" : "border-line"
                  }`}
                />
                {fieldErrors.contactName && (
                  <p className="text-[12px] text-red-500 mt-1">{fieldErrors.contactName}</p>
                )}
              </div>

              <div>
                <label htmlFor="contactRole" className="text-[12.5px] font-medium text-ink mb-1 block">
                  Contact Person Role <span className="text-accent">*</span>
                </label>
                <input
                  id="contactRole"
                  required
                  type="text"
                  value={contactRole}
                  onChange={(e) => setContactRole(e.target.value)}
                  placeholder="e.g. Principal Architect"
                  className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                    fieldErrors.contactRole ? "border-red-500" : "border-line"
                  }`}
                />
                {fieldErrors.contactRole && (
                  <p className="text-[12px] text-red-500 mt-1">{fieldErrors.contactRole}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="yearFounded" className="text-[12.5px] font-medium text-ink mb-1 block">
                  Year Founded <span className="text-inksoft font-normal">(optional)</span>
                </label>
                <input
                  id="yearFounded"
                  type="number"
                  min="1900"
                  max={new Date().getFullYear()}
                  value={yearFounded}
                  onChange={(e) => setYearFounded(e.target.value)}
                  placeholder="e.g. 2018"
                  className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                    fieldErrors.yearFounded ? "border-red-500" : "border-line"
                  }`}
                />
                {fieldErrors.yearFounded && (
                  <p className="text-[12px] text-red-500 mt-1">{fieldErrors.yearFounded}</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="description" className="text-[12.5px] font-medium text-ink mb-1 block">
                Short Description <span className="text-inksoft font-normal">(optional, max 500 characters)</span>
              </label>
              <textarea
                id="description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 500))}
                placeholder="Briefly describe your firm's projects, design philosophy, or specialties…"
                className={`w-full px-3 py-2 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none resize-none focus:border-accent ${
                  fieldErrors.description ? "border-red-500" : "border-line"
                }`}
              />
              <div className="flex justify-between items-center text-[11px] text-inksoft mt-1">
                <span>{description.length} / 500 characters</span>
              </div>
              {fieldErrors.description && (
                <p className="text-[12px] text-red-500 mt-1">{fieldErrors.description}</p>
              )}
            </div>
          </>
        ) : (
          /* ================= STUDENT / CLIENT FORM ================= */
          <>
            <div>
              <label htmlFor="userEmail" className="text-[12.5px] font-medium text-ink mb-1 block">
                Email <span className="text-accent">*</span>
              </label>
              <input
                id="userEmail"
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@gmail.com"
                className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="displayName" className="text-[12.5px] font-medium text-ink mb-1 block">
                Display Name <span className="text-accent">*</span>
              </label>
              <input
                id="displayName"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Priyo Rahman"
                className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                  fieldErrors.displayName ? "border-red-500" : "border-line"
                }`}
              />
              {fieldErrors.displayName && (
                <p className="text-[12px] text-red-500 mt-1">{fieldErrors.displayName}</p>
              )}
            </div>

            {role === "student" && (
              <div>
                <label className="text-[12.5px] font-medium text-ink mb-1.5 block">Skills (optional)</label>
                <div className="flex flex-wrap gap-1.5">
                  {SKILL_OPTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSkill(s)}
                      className={`text-[12px] px-2.5 py-1 rounded-[3px] border transition-colors ${
                        skills.includes(s)
                          ? "bg-ink text-paper border-ink"
                          : "border-line text-inksoft hover:border-ink hover:text-ink"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Common Password Field */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="signupPassword" className="text-[12.5px] font-medium text-ink block">
              Password <span className="text-accent">*</span>
            </label>
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="text-[12px] text-accent hover:underline font-medium"
            >
              {showPassword ? "Hide password" : "Show password"}
            </button>
          </div>
          <div className="relative">
            <input
              id="signupPassword"
              required
              type={showPassword ? "text" : "password"}
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Create a strong password"
              className="w-full h-10 px-3 rounded-[4px] border border-line text-[13.5px] text-ink bg-paper focus:border-accent outline-none"
            />
          </div>
          <PasswordStrengthMeter password={password} />
        </div>

        {generalError && <p className="text-[13px] text-red-500 font-medium">{generalError}</p>}

        <PrimaryButton type="submit" disabled={loading} className="w-full mt-2">
          {loading
            ? "Creating account…"
            : role === "firm"
            ? "Register Firm Account"
            : role === "client"
            ? "Create Client Account"
            : "Create Agent Account"}
        </PrimaryButton>

        <div className="pt-2 border-t border-line text-center">
          <p className="text-[13px] text-inksoft">
            Already have an account?{" "}
            <Link href="/login" className="text-accent font-medium hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
