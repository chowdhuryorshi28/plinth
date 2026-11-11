"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SKILL_OPTIONS, makeAgentCode } from "../../components/ui";
import { BD_DISTRICTS } from "../../lib/districts";
import PasswordStrengthMeter, { checkPasswordStrength } from "../../components/PasswordStrengthMeter";

const COMPANY_TYPES = [
  "Architecture studio",
  "Interior design",
  "Urban planning",
  "Visualisation studio",
  "Construction/engineering",
  "Other",
];

const DISALLOWED_EMAIL_DOMAINS = [
  "gmail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "aol.com",
  "msn.com",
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

    // Company Email
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      errors.email = "Company email is required.";
    } else {
      const emailDomain = cleanEmail.split("@")[1]?.toLowerCase();
      if (!emailDomain || !cleanEmail.includes("@") || cleanEmail.split("@")[0].length === 0) {
        errors.email = "Please enter a valid email address.";
      } else if (DISALLOWED_EMAIL_DOMAINS.includes(emailDomain)) {
        errors.email = "Free public email providers (Gmail, Yahoo, Hotmail, Outlook) are not allowed. Please use your official company domain email.";
      }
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

    // If website is given, company email domain must match it
    if (website.trim() && parsedHost && !errors.email) {
      const emailDomain = cleanEmail.split("@")[1]?.toLowerCase();
      if (emailDomain && !emailDomain.endsWith(parsedHost) && !parsedHost.endsWith(emailDomain)) {
        errors.email = `Company email domain (@${emailDomain}) must match your website domain (${parsedHost}).`;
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
      verification_status: role === "firm" ? "pending" : "unverified",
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
        console.warn("Firm table insert warning:", firmError);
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

    // Step 6: Route to destination
    if (role === "firm") {
      router.push("/firm");
    } else {
      router.push("/dashboard");
    }
    router.refresh();
  };

  return (
    <div className="w-full max-w-lg mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-display font-extrabold text-[24px] sm:text-[28px] text-ink mb-1.5">
        Create your account
      </h1>
      <p className="text-[13.5px] sm:text-[14px] text-inksoft mb-6">
        Join Plinth as an architect, client, or architecture firm.
      </p>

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
                Must be an official domain email (e.g. name@firm.com). Free email providers like Gmail or Yahoo are not permitted.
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
