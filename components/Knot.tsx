// The wordmark glyph: a ribbon knot whose two loops are a rise and a fall.
export default function Knot({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role={title ? "img" : "presentation"} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d="M15 15 C 10 5, 2 5, 3 12 C 4 18, 11 18, 15 16 Z" fill="var(--ribbon)" />
      <path d="M17 15 C 22 8, 30 9, 29 15 C 28 20, 21 19, 17 16 Z" fill="var(--ribbon-under)" />
      <path d="M14.5 17 L 10 28 L 13.5 27 L 15.2 30 L 16 18 Z" fill="var(--ribbon-under)" />
      <path d="M17.5 17 L 22 27 L 18.8 26.6 L 17.4 29.6 L 16 18 Z" fill="var(--ribbon)" />
      <rect x="13" y="12.5" width="6" height="6" rx="2" fill="var(--ribbon)" stroke="var(--ribbon-under)" strokeWidth="1" />
    </svg>
  );
}
