"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton } from "../../components/ui";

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

    const { data: authData } = await supabase.auth.getUser();
    if (authData?.user) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("account_type")
        .eq("id", authData.user.id)
        .maybeSingle();

      if (prof?.account_type === "firm") {
        router.push("/profile");
        router.refresh();
        return;
      }
    }

    router.push("/admin");
    router.refresh();
  };

  return (
    <div className="max-w-md mx-auto px-5 py-14">
      <h1 className="font-display font-extrabold text-[26px] text-ink mb-2">Log in</h1>
      <p className="text-[14px] text-inksoft mb-8">Welcome back to your Agent account.</p>

      <form onSubmit={submit} className="border border-line rounded-[8px] bg-surface p-6 space-y-5">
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
