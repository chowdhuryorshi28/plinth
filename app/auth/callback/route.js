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
      return NextResponse.redirect(`${baseUrl}${next}`);
    }
    console.error("Exchange code error:", error);
  }

  // If code exchange failed or no code provided, redirect to reset-password anyway
  // because Supabase client-side may read the URL hash (#access_token=...)
  return NextResponse.redirect(`${baseUrl}${next}`);
}

