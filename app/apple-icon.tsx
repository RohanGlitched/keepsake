import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", backgroundImage: "linear-gradient(135deg, #2a47c9, #6e90ff)" }}>
        <svg width="110" height="110" viewBox="0 0 64 64" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 44l14-16 10 10 16-20" /></svg>
      </div>
    ),
    size,
  );
}
