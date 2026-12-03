"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Old links pointed at sections of one long page (/docs#limits). Send them to the section's own page.
const MAP: Record<string, string> = {
  how: "/#how", safety: "/safety", check: "/docs/check", data: "/docs/data", method: "/docs/method", program: "/docs/program",
  api: "/docs/api", eligibility: "/docs/where", practice: "/docs/practice", limits: "/docs/limits", glossary: "/docs/glossary", changelog: "/docs/changelog",
};
export default function HashRedirect() {
  const r = useRouter();
  useEffect(() => {
    const to = MAP[location.hash.slice(1)];
    if (to) r.replace(to);
  }, [r]);
  return null;
}
