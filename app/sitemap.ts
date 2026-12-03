import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://keepsake-seven-nu.vercel.app";
const PATHS = ["/", "/time-machine", "/send", "/try", "/pricing", "/safety", "/about", "/pot/new", "/g/sample", "/docs", "/docs/method", "/docs/data", "/docs/where", "/docs/program", "/docs/api", "/docs/check", "/docs/practice", "/docs/limits", "/docs/glossary", "/docs/changelog", "/status"];

export default function sitemap(): MetadataRoute.Sitemap {
  return PATHS.map((p) => ({ url: SITE + p, changeFrequency: p === "/" ? "daily" : "weekly", priority: p === "/" ? 1 : p === "/time-machine" ? 0.9 : 0.6 }));
}
