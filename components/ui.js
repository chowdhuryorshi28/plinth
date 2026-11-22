"use client";

// Small shared building blocks used across every page.
// Keeping these in one file makes it easy to tweak the whole
// look of the app (colors, spacing) from one place.

export const SKILL_OPTIONS = [
  // CAD & Modeling
  "AutoCAD", "Rhino", "SketchUp", "Revit", "ArchiCAD", "Vectorworks", "Civil 3D",
  // Rendering
  "Lumion", "D5 Render", "V-Ray", "Enscape", "Twinmotion", "Corona Renderer", "KeyShot",
  // 2D / Graphics
  "Photoshop", "Illustrator", "InDesign", "Procreate", "CorelDRAW",
  // 3D / Fabrication
  "3ds Max", "Blender", "Grasshopper", "Dynamo", "3D Printing", "Laser Cutting",
  // Analysis & GIS
  "QGIS", "ArcGIS", "Ladybug Tools", "EnergyPlus",
  // Physical
  "Model Making", "Hand Drafting",
  // Other
  "Other",
];

export const CATEGORIES = [
  "All", "3D Rendering", "CAD Drafting", "3D Modeling", "Photoshop",
  "Visualization", "Presentation", "Model Making", "Site Analysis",
  "Research", "Other",
];

export const money = (n) => "৳" + Number(n || 0).toLocaleString("en-US");

export function initials(name) {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function makeAgentCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
  let s = "";
  for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return "AG-" + s;
}

export function Avatar({ tag, size = 36, src }) {
  const hue = (tag.charCodeAt(0) * 37 + (tag.charCodeAt(1) || 0) * 17) % 360;
  if (src) {
    return (
      <img
        src={src}
        alt={tag}
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="rounded-full object-cover shrink-0 border border-line"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, background: `hsl(${hue} 45% 93%)`, color: `hsl(${hue} 40% 32%)` }}
      className="rounded-full flex items-center justify-center font-display font-bold shrink-0"
    >
      <span style={{ fontSize: size * 0.36 }}>{tag}</span>
    </div>
  );
}
export function OnlineDot({ online, label = "Active now" }) {
  if (!online) return null;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
      {label}
    </span>
  );
}
export function Pill({ children, tone = "default", className = "" }) {
  const tones = {
    default: "bg-paperdim text-inksoft border-line",
    accent: "bg-accentsoft text-accentink border-accent/30",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono px-2 py-1 rounded-[3px] border ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function PrimaryButton({ children, onClick, className = "", type = "button", disabled }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 bg-ink text-paper hover:bg-accent hover:text-white font-medium text-[14px] px-5 py-2.5 rounded-[8px] transition-colors disabled:opacity-40 disabled:pointer-events-none ${className}`}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, onClick, className = "", disabled }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 bg-transparent text-ink border border-line hover:border-accent hover:text-accent font-medium text-[14px] px-5 py-2.5 rounded-[4px] transition-colors disabled:opacity-40 disabled:pointer-events-none ${className}`}>
      {children}
    </button>
  );
}

export function Icon({ children, size = 18, strokeWidth = 1.6, className = "" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className}
      aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}
export const IconSearch = (p) => <Icon {...p}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></Icon>;
export const IconArrowLeft = (p) => <Icon {...p}><path d="M19 12H5" /><path d="M11 18l-6-6 6-6" /></Icon>;
export const IconArrowRight = (p) => <Icon {...p}><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></Icon>;
export const IconPlus = (p) => <Icon {...p}><path d="M12 5v14" /><path d="M5 12h14" /></Icon>;
export const IconCheck = (p) => <Icon {...p}><path d="M20 6 9 17l-5-5" /></Icon>;
export const StatusBadge = ({ status }) => {
  const map = {
    open: { label: "Open", cls: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" },
    in_progress: { label: "In Progress", cls: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
    completed: { label: "Completed", cls: "bg-inksoft/10 text-inksoft border-inksoft/20" },
    direct: { label: "Direct (In-Chat)", cls: "bg-accent/10 text-accent border-accent/20" },
  };
  const s = map[status] || map.open;
  return (
    <span className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full border ${s.cls}`}>
      {s.label}
    </span>
  );
};
export const IconBriefcase = (p) => <Icon {...p}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></Icon>;
export const IconStar = ({ size = 16, className = "text-[var(--amber,#D7A354)]", ...props }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={`shrink-0 ${className}`}
    aria-hidden="true"
    focusable="false"
    {...props}
  >
    <path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 17l-5.4 3 1.2-6L3.3 9.8l6.1-.7z" />
  </svg>
);
export const IconDot = (p) => <Icon {...p}><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" /></Icon>;
export const IconMenu = (p) => <Icon {...p}><path d="M3 6h18" /><path d="M3 12h18" /><path d="M3 18h18" /></Icon>;
export const IconX = (p) => <Icon {...p}><path d="M18 6 6 18" /><path d="M6 6l12 12" /></Icon>;
export const IconBell = (p) => <Icon {...p}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></Icon>;
export const IconChat = (p) => (
  <Icon {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </Icon>
);

export const IconShieldCheck = (p) => (
  <Icon {...p}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path d="m9 12 2 2 4-4" />
  </Icon>
);

export function VerifiedBadge({ size = 14, showLabel = true, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full ${className}`}
      title="NID Verified Account"
    >
      <IconShieldCheck size={size} className="text-emerald-500 shrink-0" />
      {showLabel && <span>Verified</span>}
    </span>
  );
}

export function VerificationStatusBadge({ status, className = "" }) {
  const map = {
    verified: { label: "Verified", cls: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20", icon: true },
    pending: { label: "Pending Review", cls: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
    rejected: { label: "Rejected", cls: "bg-red-500/10 text-red-600 border-red-500/20" },
    unverified: { label: "Unverified", cls: "bg-paperdim text-inksoft border-line" },
  };
  const s = map[status] || map.unverified;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${s.cls} ${className}`}>
      {s.icon && <IconShieldCheck size={12} className="text-emerald-500 shrink-0" />}
      <span>{s.label}</span>
    </span>
  );
}
