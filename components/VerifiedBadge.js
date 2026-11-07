export default function VerifiedBadge({ verified }) {
  if (!verified) return null;
  return (
    <span
      className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-accent text-accent whitespace-nowrap"
      title="This person has confirmed their email address"
    >
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      Email verified
    </span>
  );
}