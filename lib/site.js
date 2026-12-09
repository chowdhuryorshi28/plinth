/**
 * Canonical site configuration shared across SEO metadata, robots.txt, and sitemap.xml.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://plinthbd.com"
).replace(/\/+$/, "");

export const SITE_NAME = "Plinth";
export const DEFAULT_TITLE = "Plinth — Architecture Project Marketplace";
export const DEFAULT_DESCRIPTION =
  "Connect with verified architects, interior designers, and architecture firms in Bangladesh. Post projects, browse portfolios, and hire with escrow protection on Plinth.";
