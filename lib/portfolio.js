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

export function storageUrl(supabase, path) {
  if (!path) return "";
  return supabase.storage.from("project-files").getPublicUrl(path).data.publicUrl;
}

// Old portfolios have one image (image_path); newer ones have a list of pages.
export function getPages(item) {
  const full =
    Array.isArray(item?.image_paths) && item.image_paths.length
      ? item.image_paths
      : item?.image_path
        ? [item.image_path]
        : [];
  const thumbs =
    Array.isArray(item?.thumb_paths) && item.thumb_paths.length === full.length ? item.thumb_paths : full;
  return full.map((path, i) => ({ path, thumb: thumbs[i] || path }));
}