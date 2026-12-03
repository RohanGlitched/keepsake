import { ogCard } from "@/lib/og";

export const alt = "Keepsake: give a slice of something real";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  return ogCard({ eyebrow: "", title: "Give a slice of something real", sub: "The S&P 500, gold or Bitcoin as a gift link, opened in their own currency." });
}
