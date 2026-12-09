import { createClient } from "@supabase/supabase-js";
import { SITE_URL } from "../lib/site";

export const revalidate = 3600;

export default async function sitemap() {
  const now = new Date();

  const staticRoutes = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${SITE_URL}/agents`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/showcase`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE_URL}/post`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${SITE_URL}/helpline`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_URL}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${SITE_URL}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
  ];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return staticRoutes;
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    const [projectsRes, gigsRes, profilesRes] = await Promise.all([
      supabase
        .from("projects")
        .select("id, created_at")
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("gigs")
        .select("id, created_at")
        .neq("status", "deleted")
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("profiles")
        .select("id, created_at")
        .is("suspended_at", null)
        .in("account_type", ["student", "firm"])
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

    const dynamicRoutes = [];

    for (const p of projectsRes.data || []) {
      dynamicRoutes.push({
        url: `${SITE_URL}/projects/${p.id}`,
        lastModified: p.created_at ? new Date(p.created_at) : now,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    for (const g of gigsRes.data || []) {
      dynamicRoutes.push({
        url: `${SITE_URL}/services/${g.id}`,
        lastModified: g.created_at ? new Date(g.created_at) : now,
        changeFrequency: "weekly",
        priority: 0.7,
      });
    }

    for (const a of profilesRes.data || []) {
      dynamicRoutes.push({
        url: `${SITE_URL}/agents/${a.id}`,
        lastModified: a.created_at ? new Date(a.created_at) : now,
        changeFrequency: "weekly",
        priority: 0.6,
      });
    }

    return [...staticRoutes, ...dynamicRoutes];
  } catch {
    return staticRoutes;
  }
}
