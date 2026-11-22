import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  const rawBase = process.env.NEXT_PUBLIC_SITE_URL || (forwardedHost ? `${forwardedProto}://${forwardedHost}` : origin);
  const baseUrl = rawBase ? rawBase.replace(/\/+$/, "") : origin;
  const code = searchParams.get("code");
  const next = searchParams.get("next") || "/reset-password";
  const error_description = searchParams.get("error_description");

  if (error_description) {
    return NextResponse.redirect(`${baseUrl}/login?error=${encodeURIComponent(error_description)}`);
  }

  if (code) {
    const cookieStore = cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          get(name) {
            return cookieStore.get(name)?.value;
          },
          set(name, value, options) {
            cookieStore.set({ name, value, ...options });
          },
          remove(name, options) {
            cookieStore.set({ name, value: "", ...options });
          },
        },
      }
    );

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // If this is a Google OAuth sign-in (next defaults to /reset-password only for password flows)
      // Detect OAuth flows by checking if 'next' param is absent (we pass it explicitly for password resets)
      const isOAuthFlow = !searchParams.get("next");
      if (isOAuthFlow) {
        // Check if profile exists; if not or if onboarding is pending, redirect to onboarding
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from("profiles")
            .select("id, account_type")
            .eq("id", user.id)
            .maybeSingle();

          if (!profile || profile.account_type === "pending_onboarding") {
            if (!profile) {
              const agentCode =
                "AG-" + Math.random().toString(36).substring(2, 8).toUpperCase();
              await supabase.from("profiles").insert({
                id: user.id,
                display_name:
                  user.user_metadata?.full_name ||
                  user.email?.split("@")[0] ||
                  "User",
                agent_code: agentCode,
                account_type: "pending_onboarding",
                verification_status: "unverified",
              });
            }
            return NextResponse.redirect(`${baseUrl}/onboarding`);
          }
        }
        return NextResponse.redirect(`${baseUrl}/dashboard`);
      }
      return NextResponse.redirect(`${baseUrl}${next}`);
    }
    console.error("Exchange code error:", error);
  }

  // If code exchange failed or no code provided, redirect to reset-password anyway
  // because Supabase client-side may read the URL hash (#access_token=...)
  return NextResponse.redirect(`${baseUrl}${next}`);
}

