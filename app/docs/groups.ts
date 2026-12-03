export const DOC_GROUPS: { h: string; items: { href: string; label: string; desc: string }[] }[] = [
  { h: "Start", items: [{ href: "/docs", label: "Overview", desc: "What is in the docs and where to begin." }] },
  {
    h: "How it works",
    items: [
      { href: "/docs/method", label: "Method", desc: "How every number is made, and how a token is chosen." },
      { href: "/docs/data", label: "Data sources", desc: "The exact Coingecko calls, caching, limits and live counts." },
      { href: "/docs/where", label: "Where it works", desc: "Which countries can hold which gifts." },
    ],
  },
  {
    h: "Build and check",
    items: [
      { href: "/docs/program", label: "The gift program", desc: "The Solana program: accounts, instructions, tests." },
      { href: "/docs/api", label: "Actions and API", desc: "Blinks, Solana Pay and the JSON endpoints." },
      { href: "/docs/check", label: "Check a token", desc: "Paste an address and see if it is the real one." },
    ],
  },
  {
    h: "Reference",
    items: [
      { href: "/docs/practice", label: "Practice mode", desc: "What is real today and what is a stand-in." },
      { href: "/docs/limits", label: "Limits", desc: "What is not finished or not guaranteed." },
      { href: "/docs/glossary", label: "Glossary", desc: "Every technical word, in plain English." },
      { href: "/docs/changelog", label: "Changelog", desc: "What changed and when." },
    ],
  },
];

