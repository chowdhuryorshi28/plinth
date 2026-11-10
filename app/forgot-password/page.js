"use client";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SecondaryButton, IconArrowLeft, IconCheck } from "../../components/ui";

export default function ForgotPasswordPage() {
  const supabase = createClient();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);

    // Always use the production URL so the reset link goes to the live site,
    // not localhost (window.location.origin returns localhost in local dev).
    const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    const siteUrl = rawSiteUrl ? rawSiteUrl.replace(/\/+$/, '') : window.location.origin;
    const redirectUrl = `${siteUrl}/auth/callback?next=/reset-password`;
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: redirectUrl,
    });

    setLoading(false);

    if (resetError) {
      setError(resetError.message);
      return;
    }

    setSubmitted(true);
  };

  return (
    <div className="max-w-md mx-auto px-5 py-14">
      <Link href="/login" className="inline-flex items-center gap-1.5 text-[13px] text-inksoft hover:text-ink mb-6">
        <IconArrowLeft size={14} /> Back to log in
      </Link>

      <div className="mb-8">
        <h1 className="font-display font-extrabold text-[26px] text-ink mb-2">Forgot password?</h1>
        <p className="text-[14px] text-inksoft leading-relaxed">
          Enter the email associated with your Plinth account, and we&apos;ll send you a link to reset your password.
        </p>
      </div>

      {submitted ? (
        <div className="border border-emerald-500/30 rounded-[8px] bg-emerald-500/5 p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-600 font-display font-bold text-[16px]">
            <span className="w-7 h-7 rounded-full bg-emerald-500/15 flex items-center justify-center">
              <IconCheck size={16} />
            </span>
            <span>Check your email</span>
          </div>

          <p className="text-[13.5px] text-inksoft leading-relaxed">
            We sent a password reset link to <strong className="text-ink">{email}</strong>.
            Please open the email and click the link to choose a new password.
          </p>

          <p className="text-[12px] text-inksoft/80">
            If you don&apos;t see the email within a couple of minutes, check your spam or junk folder.
          </p>

          <div className="pt-2 flex flex-col gap-2">
            <SecondaryButton onClick={() => setSubmitted(false)} className="w-full">
              Try another email or resend
            </SecondaryButton>
            <Link
              href="/login"
              className="text-center text-[13px] text-accent hover:underline py-1.5"
            >
              Return to log in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="border border-line rounded-[8px] bg-surface p-6 space-y-5">
          <div>
            <label htmlFor="email" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              Account Email
            </label>
            <input
              id="email"
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none"
            />
          </div>

          {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

          <PrimaryButton type="submit" disabled={loading} className="w-full">
            {loading ? "Sending reset link…" : "Send password reset link"}
          </PrimaryButton>

          <div className="pt-2 border-t border-line text-center">
            <p className="text-[13px] text-inksoft">
              Remember your password?{" "}
              <Link href="/login" className="text-accent font-medium hover:underline">
                Log in
              </Link>
            </p>
          </div>
        </form>
      )}
    </div>
  );
}

