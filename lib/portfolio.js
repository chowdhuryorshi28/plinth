export const PORTFOLIO_CATEGORIES = [
  "Architectural Design",
  "3D Rendering",
  "CAD Drafting",
  "Interior Design",
  "Urban Design",
  "Landscape",
  "Thesis",
  "Physical Model",
  "Other",
];

export const MAX_PORTFOLIOS = 3;
export const MAX_PAGES = 12;
export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB limit for PDF uploads

export function storageUrl(supabase, path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return supabase.storage.from("project-files").getPublicUrl(path).data.publicUrl;
}

export function isPdfItem(item) {
  if (!item) return false;
  if (item.file_type === "pdf") return true;
  if (item.pdf_path) return true;
  if (typeof item.image_path === "string" && item.image_path.toLowerCase().endsWith(".pdf")) return true;
  return false;
}

// Old portfolios have one image (image_path); newer ones have a list of pages.
// Also supports fallback to thumb or thumb_paths so showcase cards never fail to open.
export function getPages(item) {
  if (!item) return [];

  let full =
    Array.isArray(item.image_paths) && item.image_paths.length
      ? item.image_paths
      : item.image_path
        ? [item.image_path]
        : [];

  // Fallback: if no image_paths / image_path, look at thumb_paths or thumb
  if (full.length === 0) {
    if (Array.isArray(item.thumb_paths) && item.thumb_paths.length) {
      full = item.thumb_paths;
    } else if (item.thumb) {
      full = [item.thumb];
    }
  }

  const thumbs =
    Array.isArray(item.thumb_paths) && item.thumb_paths.length === full.length
      ? item.thumb_paths
      : full;

  return full.map((path, i) => ({ path, thumb: thumbs[i] || path }));
}
