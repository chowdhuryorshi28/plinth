/**
 * Canonical site configuration shared across SEO metadata, robots.txt, and sitemap.xml.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://plinthbd.com"
).replace(/\/+$/, "");

export const SITE_NAME = "Plinth";
export const DEFAULT_TITLE =
  "Plinth — Architecture Community and Project Marketplace in Bangladesh";
export const DEFAULT_DESCRIPTION =
  "Plinth is an architecture community and project marketplace in Bangladesh. Connect with verified architects, interior designers, students, and studios — post projects, showcase portfolios, and hire with escrow protection.";
