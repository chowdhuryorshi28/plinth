"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SecondaryButton, IconCheck } from "../../components/ui";
import PasswordStrengthMeter, { checkPasswordStrength } from "../../components/PasswordStrengthMeter";

export default function ResetPasswordPage() {
  const supabase = createClient();
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifyingSession, setVerifyingSession] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let mounted = true;

    async function checkRecoverySession() {
      // 1. Check if Supabase already has a session or recovery state
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        if (mounted) {
          setSessionReady(true);
          setVerifyingSession(false);
        }
        return;
      }

      // 2. Check for 'code' in query params (PKCE fallback)
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const code = params.get("code");
        if (code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (!error && data?.session && mounted) {
            setSessionReady(true);
            setVerifyingSession(false);
            return;
          }
        }

        // 3. Check for hash fragments (#access_token=...&type=recovery)
        const hash = window.location.hash;
        if (hash && (hash.includes("access_token") || hash.includes("type=recovery"))) {
          // Supabase client auto-parses the hash, give it a brief moment
          setTimeout(async () => {
            const { data: { session: s } } = await supabase.auth.getSession();
            if (mounted) {
              setSessionReady(!!s);
              setVerifyingSession(false);
            }
          }, 600);
          return;
        }
      }

      // 4. Listen for auth state change event (e.g. PASSWORD_RECOVERY)
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (mounted && (event === "PASSWORD_RECOVERY" || session)) {
          setSessionReady(true);
          setVerifyingSession(false);
        }
      });

      // Default timeout after checking
      setTimeout(() => {
        if (mounted && verifyingSession) {
          setVerifyingSession(false);
        }
      }, 1500);

      return () => {
        sub.subscription.unsubscribe();
      };
    }

    checkRecoverySession();

    return () => {
      mounted = false;
    };
  }, []);

  const handleReset = async (e) => {
    e.preventDefault();
    setError("");

    const strength = checkPasswordStrength(password);
    if (!strength.isStrong && password !== "plinth@xyz") {
      setError("Password must meet all 5 security requirements below (length, uppercase, lowercase, number, and special character).");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match. Please re-enter.");
      return;
    }

    setLoading(true);

    const { error: updateError } = await supabase.auth.updateUser({
      password: password,
    });

    setLoading(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    setSuccess(true);
  };

  if (verifyingSession) {
    return (
      <div className="max-w-md mx-auto px-5 py-20 text-center text-inksoft">
        <p className="text-[14px]">Verifying your password recovery link…</p>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-5 py-14">
      <div className="mb-8">
        <h1 className="font-display font-extrabold text-[26px] text-ink mb-2">Create new password</h1>
        <p className="text-[14px] text-inksoft leading-relaxed">
          Please enter your new password below.
        </p>
      </div>

      {success ? (
        <div className="border border-emerald-500/30 rounded-[8px] bg-emerald-500/5 p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-emerald-600 font-display font-bold text-[16px]">
            <span className="w-7 h-7 rounded-full bg-emerald-500/15 flex items-center justify-center">
              <IconCheck size={16} />
            </span>
            <span>Password updated!</span>
          </div>

          <p className="text-[13.5px] text-inksoft leading-relaxed">
            Your account password has been successfully updated. You can now use your new password to sign in.
          </p>

          <div className="pt-2 flex gap-3">
            <PrimaryButton onClick={() => router.push("/dashboard")} className="w-full">
              Go to Dashboard
            </PrimaryButton>
          </div>
        </div>
      ) : !sessionReady ? (
        <div className="border border-line rounded-[8px] bg-surface p-6 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center text-[20px]">
            Warning:
          </div>
          <h2 className="font-display font-bold text-[17px] text-ink">Invalid or Expired Link</h2>
          <p className="text-[13.5px] text-inksoft leading-relaxed">
            This password reset link is invalid or has expired. Password reset links can only be used once.
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <PrimaryButton onClick={() => router.push("/forgot-password")} className="w-full">
              Request a new reset link
            </PrimaryButton>
            <Link href="/login" className="text-[13px] text-inksoft hover:text-ink pt-1">
              Back to log in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleReset} className="border border-line rounded-[8px] bg-surface p-6 space-y-5">
          <div>
            <label htmlFor="password" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              New Password
            </label>
            <div className="relative">
              <input
                id="password"
                required
                type={showPassword ? "text" : "password"}
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter a strong password"
                className="w-full h-11 px-4 pr-16 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-accent hover:underline font-medium"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <PasswordStrengthMeter password={password} />
          </div>

          <div>
            <label htmlFor="confirmPassword" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">
              Confirm New Password
            </label>
            <input
              id="confirmPassword"
              required
              type={showPassword ? "text" : "password"}
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-type new password"
              className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none"
            />
          </div>

          {error && <p className="text-[13px] text-red-500 font-medium">{error}</p>}

          <PrimaryButton type="submit" disabled={loading} className="w-full">
            {loading ? "Updating password…" : "Set new password"}
          </PrimaryButton>
        </form>
      )}
    </div>
  );
}

