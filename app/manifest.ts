import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Keepsake",
    short_name: "Keepsake",
    description: "Give a slice of the S&P 500, gold or Bitcoin as a gift link, opened in the recipient's own currency.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3f4f8",
    theme_color: "#2a47c9",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }, { src: "/apple-icon", sizes: "180x180", type: "image/png" }],
  };
}
