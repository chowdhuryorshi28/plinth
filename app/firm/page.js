"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { Avatar, initials } from "../../components/ui";
import { Icon, btnGhost, btnText } from "../../components/ProfileIcons";

export default function FirmDashboardPage() {
  const supabase = createClient();
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [firm, setFirm] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data?.user) {
        router.push("/login");
        return;
      }
      setUser(data.user);

      // Fetch profile
      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", data.user.id)
        .maybeSingle();

      setProfile(prof || null);

      // Self-heal erroneous NID pending status on profile if no NID record exists
      if (prof?.verification_status === "pending") {
        const { data: nidRec } = await supabase
          .from("profile_verifications")
          .select("id")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (!nidRec) {
          await supabase.from("profiles").update({ verification_status: "unverified" }).eq("id", data.user.id);
        }
      }

      // Fetch firm row
      const { data: firmData } = await supabase
        .from("firms")
        .select("*")
        .eq("profile_id", data.user.id)
        .maybeSingle();

      setFirm(firmData || null);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-16 text-inksoft">
        Loading firm dashboard…
      </div>
    );
  }

  if (!user || !firm) {
    return (
      <div className="max-w-xl mx-auto px-5 py-16 text-center space-y-5">
        <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/30 text-accent mx-auto flex items-center justify-center">
          <Icon name="doc" size={22} />
        </div>
        <div>
          <h2 className="font-display font-bold text-[22px] text-ink">Set up your Company Profile</h2>
          <p className="text-[13.5px] text-inksoft mt-1.5 leading-relaxed">
            Your account is registered as a Firm. Complete your studio information to submit your company for verification.
          </p>
        </div>
        <div>
          <Link
            href="/firm/edit"
            className="inline-flex items-center gap-2 bg-accent hover:bg-accent/90 text-white font-medium text-[13.5px] px-6 py-2.5 rounded-[4px] transition-colors"
          >
            <Icon name="pencil" size={15} /> Complete Company Profile
          </Link>
        </div>
      </div>
    );
  }

  const isVerified = firm.verification_status === "verified";
  const isRejected = firm.verification_status === "rejected";
  const isPending = !isVerified && !isRejected;

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 space-y-6">
      {/* Verification Status Banner */}
      {isPending && (
        <div className="p-4 rounded-[8px] bg-amber-500/10 border border-amber-500/25 text-amber-500 text-[13px] flex items-start gap-3">
          <div className="mt-0.5 shrink-0">
            <Icon name="shield" size={16} />
          </div>
          <div>
            <strong className="block font-semibold">Account Pending Verification</strong>
            <p className="text-[12.5px] text-inksoft mt-0.5">
              Your company profile has been submitted and is currently under review by our team.
              While pending, you can view your dashboard and edit company details. Posting projects, sending invitations, and contacting talent will be unlocked once approved.
            </p>
          </div>
        </div>
      )}

      {isRejected && (
        <div className="p-4 rounded-[8px] bg-red-500/10 border border-red-500/25 text-red-500 text-[13px] flex items-start gap-3">
          <div className="mt-0.5 shrink-0">
            <Icon name="shield" size={16} />
          </div>
          <div>
            <strong className="block font-semibold">Verification Not Approved</strong>
            <p className="text-[12.5px] text-inksoft mt-0.5">
              Reason: {firm.rejection_reason || "Company information could not be verified."}
            </p>
            <div className="mt-2">
              <Link href="/firm/edit" className="text-accent hover:underline font-medium text-[12.5px]">
                Update Company Profile &rarr;
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Company Header Card */}
      <section className="border border-line rounded-[14px] bg-surface p-6 md:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <Avatar
              tag={initials(firm.company_name)}
              size={64}
              src={profile?.avatar_url}
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-extrabold text-[22px] sm:text-[26px] text-ink">
                  {firm.company_name}
                </h1>
                {isVerified ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-0.5 rounded-full border border-emerald-500 text-emerald-500 bg-emerald-500/10">
                    <Icon name="check" size={12} /> Verified Firm
                  </span>
                ) : isRejected ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-0.5 rounded-full border border-red-500 text-red-500 bg-red-500/10">
                    Rejected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-0.5 rounded-full border border-amber-500 text-amber-500 bg-amber-500/10">
                    Pending Verification
                  </span>
                )}
              </div>
              <p className="text-[13px] text-accent font-medium">
                {firm.company_type} • {firm.district}
                {firm.year_founded ? ` • Est. ${firm.year_founded}` : ""}
              </p>
              <div className="text-[12px] text-inksoft font-mono flex items-center gap-4 pt-1 flex-wrap">
                <span>Contact: {firm.contact_person_name} ({firm.contact_person_role})</span>
                <span>•</span>
                <span>{firm.company_email}</span>
                {firm.website && (
                  <>
                    <span>•</span>
                    <a
                      href={firm.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent hover:underline break-all"
                    >
                      {firm.website.replace(/^https?:\/\//, "")}
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          <Link href="/firm/edit" className={btnGhost}>
            <Icon name="pencil" size={15} /> Edit company profile
          </Link>
        </div>

        {/* Company Description */}
        {firm.description ? (
          <div className="border-t border-line pt-4 text-[13.5px] text-inksoft leading-relaxed">
            <p className="whitespace-pre-wrap">{firm.description}</p>
          </div>
        ) : (
          <div className="border-t border-line pt-4 text-[13px] text-inksoft flex items-center justify-between">
            <span>No company description added yet.</span>
            <Link href="/firm/edit" className={btnText}>
              <Icon name="plus" size={14} /> Add description
            </Link>
          </div>
        )}
      </section>

      {/* Two "Coming Soon" Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Talent Search Card */}
        <div className="border border-line rounded-[14px] bg-surface p-7 space-y-4">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent">
              <Icon name="bulb" size={18} />
            </div>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-inksoft">
              Coming soon
            </span>
          </div>
          <div>
            <h3 className="font-display font-bold text-[18px] text-ink mb-1.5">
              Talent Search
            </h3>
            <p className="text-[13.5px] text-inksoft leading-relaxed">
              Directly search and filter architecture graduates, 3D visualizers, CAD draftsmen, and specialist consultants across Bangladesh by verified skills and portfolios.
            </p>
          </div>
        </div>

        {/* Shortlist Card */}
        <div className="border border-line rounded-[14px] bg-surface p-7 space-y-4">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-full bg-paperdim border border-line flex items-center justify-center text-accent">
              <Icon name="star" size={18} />
            </div>
            <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded-[4px] bg-paperdim border border-line text-inksoft">
              Coming soon
            </span>
          </div>
          <div>
            <h3 className="font-display font-bold text-[18px] text-ink mb-1.5">
              Shortlist
            </h3>
            <p className="text-[13.5px] text-inksoft leading-relaxed">
              Save top candidate profiles, organize specialized design teams for specific project types, and review past collaboration feedback in one unified workspace.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
