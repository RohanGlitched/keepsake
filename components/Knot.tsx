import { MarkGlyph } from "./Pass";
// The Keepsake mark: an engraved price line on a blue tile. Kept under the old name so existing imports work.
export default function Knot({ size = 28, title }: { size?: number; title?: string }) {
  return (
    <span className="mark" style={{ width: size, height: size, borderRadius: size * 0.32, color: "#fff" }} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <MarkGlyph />
    </span>
  );
}
