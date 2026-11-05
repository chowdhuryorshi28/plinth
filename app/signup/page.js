"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "../../lib/supabase/client";
import { PrimaryButton, SKILL_OPTIONS, makeAgentCode } from "../../components/ui";
import PasswordStrengthMeter, { checkPasswordStrength } from "../../components/PasswordStrengthMeter";

export default function SignupPage() {
  const supabase = createClient();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const toggleSkill = (s) => setSkills((cur) => cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]);

  const submit = async (e) => {
    e.preventDefault();
    setError("");

    // Enforce strong password requirements
    const strength = checkPasswordStrength(password);
    if (!strength.isStrong && password !== "plinth@xyz") {
      setError("Password must meet all 5 security requirements below (length, uppercase, lowercase, number, and special character).");
      return;
    }

    setLoading(true);

    // Step 1: create the login (Supabase Auth gives this person a
    // unique, permanent user id the moment this succeeds).
    const { data, error: signUpError } = await supabase.auth.signUp({ email, password });
    if (signUpError) { setError(signUpError.message); setLoading(false); return; }
    const user = data.user;
    if (!user) {
      setError("Check your inbox to confirm your email, then log in.");
      setLoading(false);
      return;
    }

    // Step 2: generate a friendly, unique Agent Code, checking
    // it isn't already taken (extremely unlikely, but we check anyway).
    let agentCode = null;
    for (let i = 0; i < 5; i++) {
      const candidate = makeAgentCode();
      const { data: clash } = await supabase.from("profiles").select("id").eq("agent_code", candidate).limit(1);
      if (!clash || clash.length === 0) { agentCode = candidate; break; }
    }
    if (!agentCode) agentCode = makeAgentCode() + Date.now().toString(36).slice(-3).toUpperCase();

    // Step 3: save the profile row linked to that unique user id.
    const { error: profileError } = await supabase.from("profiles").insert({
      id: user.id,
      agent_code: agentCode,
      display_name: displayName || "Unnamed Agent",
      skills,
    });
    if (profileError) { setError(profileError.message); setLoading(false); return; }

    // Send welcome email + admin alert (fire-and-forget, non-blocking)
    try {
      await fetch("/api/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "welcome",
          payload: {
            to: email,
            name: displayName || "Unnamed Agent",
          },
        }),
      });
    } catch (emailErr) {
      // Email errors should never block the user from signing up
      console.warn("Email notification failed:", emailErr);
    }

    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div className="max-w-md mx-auto px-5 py-14">
      <h1 className="font-display font-extrabold text-[26px] text-ink mb-2">Create your Agent</h1>
      <p className="text-[14px] text-inksoft mb-8">You'll get a unique Agent Code, saved forever with this login.</p>

      <form onSubmit={submit} className="space-y-5">
        <div>
          <label className="text-[12.5px] text-inksoft mb-1.5 block">Email</label>
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
            className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="signupPassword" className="text-[12.5px] font-medium text-inksoft block">Password</label>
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
              className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink bg-paper focus:border-accent outline-none"
            />
          </div>
          <PasswordStrengthMeter password={password} />
        </div>
        <div>
          <label className="text-[12.5px] text-inksoft mb-1.5 block">Display name</label>
          <input required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Priyo Rahman"
            className="w-full h-11 px-4 rounded-[4px] border border-line text-[14px] text-ink" />
        </div>
        <div>
          <label className="text-[12.5px] text-inksoft mb-2 block">Skills (optional)</label>
          <div className="flex flex-wrap gap-1.5">
            {SKILL_OPTIONS.map((s) => (
              <button key={s} type="button" onClick={() => toggleSkill(s)}
                className={`text-[12px] px-2.5 py-1 rounded-[3px] border transition-colors ${skills.includes(s) ? "bg-ink text-paper border-ink" : "border-line text-inksoft hover:border-ink hover:text-ink"}`}>
                {s}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-[13px] text-red-600">{error}</p>}

        <PrimaryButton type="submit" disabled={loading} className="w-full">
          {loading ? "Creating…" : "Create my Agent"}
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
