"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../../lib/supabase/client";
import { BD_DISTRICTS } from "../../../lib/districts";
import { Icon, btnGhost, btnPrimary } from "../../../components/ProfileIcons";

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

export default function FirmEditPage() {
  const supabase = createClient();
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [firmId, setFirmId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // Form fields
  const [companyName, setCompanyName] = useState("");
  const [companyType, setCompanyType] = useState(COMPANY_TYPES[0]);
  const [district, setDistrict] = useState(BD_DISTRICTS[0] || "Dhaka");
  const [website, setWebsite] = useState("");
  const [companyEmail, setCompanyEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [yearFounded, setYearFounded] = useState("");
  const [description, setDescription] = useState("");

  const [fieldErrors, setFieldErrors] = useState({});
  const [generalError, setGeneralError] = useState("");

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      setUser(data.user);

      const { data: firmData, error: firmErr } = await supabase
        .from("firms")
        .select("*")
        .eq("profile_id", data.user.id)
        .maybeSingle();

      if (firmErr || !firmData) {
        setGeneralError("Could not load firm data.");
      } else {
        setFirmId(firmData.id);
        setCompanyName(firmData.company_name || "");
        setCompanyType(firmData.company_type || COMPANY_TYPES[0]);
        setDistrict(firmData.district || BD_DISTRICTS[0] || "Dhaka");
        setWebsite(firmData.website || "");
        setCompanyEmail(firmData.company_email || data.user.email || "");
        setContactName(firmData.contact_person_name || "");
        setContactRole(firmData.contact_person_role || "");
        setYearFounded(firmData.year_founded ? String(firmData.year_founded) : "");
        setDescription(firmData.description || "");
      }
      setLoading(false);
    });
  }, []);

  function validate() {
    const errors = {};
    const currentYear = new Date().getFullYear();

    if (!companyName.trim() || companyName.trim().length < 3 || companyName.trim().length > 80) {
      errors.companyName = "Company name must be between 3 and 80 characters.";
    }

    const cleanEmail = companyEmail.trim().toLowerCase();
    if (!cleanEmail) {
      errors.companyEmail = "Company email is required.";
    } else {
      const emailDomain = cleanEmail.split("@")[1]?.toLowerCase();
      if (!emailDomain || !cleanEmail.includes("@") || cleanEmail.split("@")[0].length === 0) {
        errors.companyEmail = "Please enter a valid email address.";
      } else if (DISALLOWED_EMAIL_DOMAINS.includes(emailDomain)) {
        errors.companyEmail = "Free email providers (Gmail, Yahoo, Hotmail, Outlook) are not allowed. Please use your official company domain email.";
      }
    }

    let parsedHost = "";
    if (website.trim()) {
      try {
        const urlStr = website.trim().startsWith("http") ? website.trim() : `https://${website.trim()}`;
        const parsed = new URL(urlStr);
        if (!parsed.hostname || !parsed.hostname.includes(".")) {
          errors.website = "Please enter a valid URL (e.g. https://yourcompany.com).";
        } else {
          parsedHost = parsed.hostname.replace(/^www\./, "").toLowerCase();
        }
      } catch (e) {
        errors.website = "Please enter a valid website URL (e.g. https://yourcompany.com).";
      }
    }

    if (website.trim() && parsedHost && !errors.companyEmail) {
      const emailDomain = cleanEmail.split("@")[1]?.toLowerCase();
      if (emailDomain && !emailDomain.endsWith(parsedHost) && !parsedHost.endsWith(emailDomain)) {
        errors.companyEmail = `Company email domain (@${emailDomain}) must match your website domain (${parsedHost}).`;
      }
    }

    if (!contactName.trim() || contactName.trim().length < 2) {
      errors.contactName = "Contact person name is required.";
    }
    if (!contactRole.trim() || contactRole.trim().length < 2) {
      errors.contactRole = "Contact person role is required.";
    }

    if (yearFounded) {
      const yr = parseInt(yearFounded, 10);
      if (isNaN(yr) || yr < 1900 || yr > currentYear) {
        errors.yearFounded = `Year founded must be between 1900 and ${currentYear}.`;
      }
    }

    if (description && description.length > 500) {
      errors.description = "Description cannot exceed 500 characters.";
    }

    return errors;
  }

  async function handleSave(e) {
    e.preventDefault();
    setGeneralError("");
    setSavedSuccess(false);

    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});

    setSaving(true);

    const cleanWebsite = website.trim()
      ? website.trim().startsWith("http")
        ? website.trim()
        : `https://${website.trim()}`
      : "";

    const updates = {
      company_name: companyName.trim(),
      company_type: companyType,
      district,
      website: cleanWebsite,
      company_email: companyEmail.trim().toLowerCase(),
      contact_person_name: contactName.trim(),
      contact_person_role: contactRole.trim(),
      year_founded: yearFounded ? parseInt(yearFounded, 10) : null,
      description: description.trim(),
    };

    const { error: updateErr } = await supabase
      .from("firms")
      .update(updates)
      .eq("profile_id", user.id);

    if (updateErr) {
      setGeneralError(updateErr.message || "Could not save company profile.");
      setSaving(false);
      return;
    }

    // Sync company name to display_name in profiles
    await supabase
      .from("profiles")
      .update({ display_name: companyName.trim() })
      .eq("id", user.id);

    setSaving(false);
    setSavedSuccess(true);
    setTimeout(() => {
      router.push("/firm");
      router.refresh();
    }, 800);
  }

  if (loading) {
    return <div className="max-w-3xl mx-auto px-5 py-16 text-inksoft">Loading company details…</div>;
  }

  return (
    <div className="max-w-2xl mx-auto px-5 md:px-8 py-10 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-[24px] text-ink">
            Edit Company Profile
          </h1>
          <p className="text-[13.5px] text-inksoft mt-1">
            Keep your architecture studio details and official contacts up to date.
          </p>
        </div>
        <Link href="/firm" className={btnGhost}>
          Cancel
        </Link>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-[6px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-[13.5px] flex items-center gap-2">
          <Icon name="check" size={16} /> Changes saved successfully! Redirecting…
        </div>
      )}

      {generalError && (
        <div className="p-3.5 rounded-[6px] bg-red-500/10 border border-red-500/30 text-red-500 text-[13.5px]">
          {generalError}
        </div>
      )}

      <form onSubmit={handleSave} className="border border-line rounded-[8px] bg-surface p-6 sm:p-8 space-y-5">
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
            className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
              fieldErrors.companyName ? "border-red-500" : "border-line"
            }`}
          />
          {fieldErrors.companyName && (
            <p className="text-[12px] text-red-500 mt-1">{fieldErrors.companyName}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            value={companyEmail}
            onChange={(e) => setCompanyEmail(e.target.value)}
            className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
              fieldErrors.companyEmail ? "border-red-500" : "border-line"
            }`}
          />
          {fieldErrors.companyEmail && (
            <p className="text-[12px] text-red-500 mt-1">{fieldErrors.companyEmail}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
              className={`w-full h-10 px-3 rounded-[4px] border text-[13.5px] text-ink bg-paper outline-none focus:border-accent ${
                fieldErrors.contactRole ? "border-red-500" : "border-line"
              }`}
            />
            {fieldErrors.contactRole && (
              <p className="text-[12px] text-red-500 mt-1">{fieldErrors.contactRole}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 500))}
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

        <div className="pt-3 border-t border-line flex items-center justify-end gap-3">
          <Link href="/firm" className={btnGhost}>
            Cancel
          </Link>
          <button type="submit" disabled={saving} className={btnPrimary}>
            <Icon name="check" size={16} /> {saving ? "Saving…" : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
