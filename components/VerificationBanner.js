"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "../lib/supabase/client";
import { IconShieldCheck } from "./ui";

export default function VerificationBanner() {
  const supabase = createClient();
  const [profile, setProfile] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (!data?.user) return;
      supabase
        .from("profiles")
        .select("verification_status, verification_rejection_reason, account_type")
        .eq("id", data.user.id)
        .single()
        .then(({ data: prof }) => {
          if (prof) setProfile(prof);
        });
    });
  }, []);

  if (!profile || dismissed || profile.account_type === "firm") return null;

  const status = profile.verification_status || "unverified";
  if (status === "verified") return null;

  return (
    <div className={`border-b text-[13px] px-4 py-2.5 transition-colors ${
      status === "rejected"
        ? "bg-red-500/10 border-red-500/20 text-red-700"
        : status === "pending"
        ? "bg-amber-500/10 border-amber-500/20 text-amber-800"
        : "bg-accent/10 border-accent/20 text-ink"
    }`}>
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          {status === "pending" ? (
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
          ) : (
            <IconShieldCheck size={16} className={status === "rejected" ? "text-red-600 shrink-0" : "text-accent shrink-0"} />
          )}

          <span>
            {status === "unverified" && (
              <>
                <strong>Identity Verification:</strong> Upload your National ID or Student ID card in your profile to verify your account and unlock unlimited projects.
              </>
            )}
            {status === "pending" && (
              <>
                <strong>Verification Under Review:</strong> Your National ID / Student ID card is currently being inspected by admin.
              </>
            )}
            {status === "rejected" && (
              <>
                <strong>Verification Rejected:</strong> {profile.verification_rejection_reason ? `"${profile.verification_rejection_reason}"` : "Please review your documents and submit again."}
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/profile#nid-verification-section"
            className={`font-semibold underline text-[12.5px] hover:opacity-80 ${
              status === "rejected" ? "text-red-700" : status === "pending" ? "text-amber-800" : "text-accent"
            }`}
          >
            {status === "unverified" ? "Verify Identity →" : status === "pending" ? "View Status →" : "Re-submit ID →"}
          </Link>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss banner"
            className="text-inksoft hover:text-ink text-[16px] leading-none px-1"
          >
            &times;
          </button>
        </div>
      </div>
    </div>
  );
}

