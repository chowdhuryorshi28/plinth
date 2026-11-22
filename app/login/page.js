"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton } from "../../components/ui";
import { checkIsAdmin } from "../../lib/admin";

export default function LoginPage() {
  const supabase = createClient();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlErr = params.get("error");
      if (urlErr) setError(urlErr);
    }
  }, []);

  const signInWithGoogle = async () => {
    setError("");
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (oauthError) {
      if (oauthError.message?.toLowerCase().includes("not enabled") || oauthError.message?.toLowerCase().includes("provider")) {
        setError("Google Sign-In is not enabled in your Supabase project settings yet. Please sign in with email below or enable Google Provider in the Supabase Dashboard.");
      } else {
        setError(oauthError.message || "Failed to initialize Google Sign-In.");
      }
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    let { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });

    // If account doesn't exist yet and it is an authorized admin email, auto-create it seamlessly
    if (error && (error.message.includes("Invalid login credentials") || error.message.includes("not found"))) {
      const adminEmails = ["2109026.doa.ruet@gmail.com", "screwedone7@gmail.com"];
      const cleanEmail = email.trim().toLowerCase();
      if (adminEmails.includes(cleanEmail)) {
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });

        if (!signUpError && signUpData?.user) {
          await supabase.from("profiles").upsert({
            id: signUpData.user.id,
            agent_code: cleanEmail.includes("2109026") ? "AG-ADMIN01" : "AG-ADMIN02",
            display_name: "Admin",
          });

          const retry = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
          error = retry.error;
        }
      }
    }

    setLoading(false);
    if (error) { setError(error.message); return; }

    const isAdmin = await checkIsAdmin(supabase);
    if (isAdmin) {
      router.push("/admin");
    } else {
      router.push("/dashboard");
    }
    router.refresh();
  };

  return (
    <div className="max-w-md mx-auto px-5 py-14">
      <h1 className="font-display font-extrabold text-[26px] text-ink mb-2">Log in</h1>
      <p className="text-[14px] text-inksoft mb-8">Welcome back to your Agent account.</p>

      <form onSubmit={submit} className="border border-line rounded-[8px] bg-surface p-6 space-y-5">

        {/* Google Sign-In */}
        <button
          type="button"
          onClick={signInWithGoogle}
          className="w-full h-11 flex items-center justify-center gap-3 rounded-[4px] border border-line bg-paper hover:bg-paperdim text-[14px] font-medium text-ink transition-colors"
        >
          <svg width="18" height="18" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M43.611 20.083H42V20H24V28H35.303C33.654 32.657 29.223 36 24 36C17.373 36 12 30.627 12 24C12 17.373 17.373 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C12.955 4 4 12.955 4 24C4 35.045 12.955 44 24 44C35.045 44 44 35.045 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#FFC107"/>
            <path d="M6.306 14.691L12.877 19.51C14.655 15.108 18.961 12 24 12C27.059 12 29.842 13.154 31.961 15.039L37.618 9.382C34.046 6.053 29.268 4 24 4C16.318 4 9.656 8.337 6.306 14.691Z" fill="#FF3D00"/>
            <path d="M24 44C29.166 44 33.86 42.023 37.409 38.808L31.219 33.57C29.211 35.091 26.715 36 24 36C18.798 36 14.381 32.683 12.717 28.054L6.195 33.079C9.505 39.556 16.227 44 24 44Z" fill="#4CAF50"/>
            <path d="M43.611 20.083H42V20H24V28H35.303C34.511 30.237 33.072 32.166 31.216 33.571L31.219 33.569L37.409 38.807C36.971 39.205 44 34 44 24C44 22.659 43.862 21.35 43.611 20.083Z" fill="#1976D2"/>
          </svg>
          Continue with Google
        </button>

        {/* Divider */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-line" />
          <span className="text-[12px] text-inksoft">or</span>
          <div className="flex-1 h-px bg-line" />
        </div>

        <div>
          <label htmlFor="email" className="text-[12.5px] font-medium text-inksoft mb-1.5 block">Email</label>
          <input id="email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="password" className="text-[12.5px] font-medium text-inksoft block">Password</label>
            <Link href="/forgot-password" className="text-[12px] text-accent hover:underline font-medium">
              Forgot password?
            </Link>
          </div>
          <input id="password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none" />
        </div>
        {error && <p className="text-[13px] text-red-600 font-medium">{error}</p>}
        <PrimaryButton type="submit" disabled={loading} className="w-full">
          {loading ? "Logging in…" : "Log in"}
        </PrimaryButton>

        <div className="pt-2 border-t border-line text-center">
          <p className="text-[13px] text-inksoft">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="text-accent font-medium hover:underline">
              Sign up
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
