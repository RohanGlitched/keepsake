import { NextResponse, type NextRequest } from "next/server";
import { fiatForCountry, isFiat } from "@/lib/fiat";

// Pages that depend on the viewer (currency, country, ?basket=) are static/ISR pages under
// app/v/[vc]/..., one cached copy per "fiat.COUNTRY[.basket]" key. This proxy only picks the key
// and rewrites to it, so the public URLs stay /, /send, /g/…, and the CDN answers instead of a function.
const VIEWER = /^\/(?:$|send$|try$|me$|time-machine$|pricing$|pot\/[^/]+$|g\/[^/]+$|card\/[^/]+$)/;

export function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  if (!VIEWER.test(pathname)) return NextResponse.next();
  const country = (req.headers.get("x-vercel-ip-country") || req.cookies.get("keepsake.cc")?.value || "IN").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || "IN";
  const q = (searchParams.get("cur") || "").toLowerCase();
  const c = req.cookies.get("keepsake.cur")?.value?.toLowerCase() || "";
  // On a gift page the currency is the recipient country the sender chose, unless the viewer picked one themselves.
  // "auto" tells the page to resolve it from the gift; the IP country is only the fallback.
  const explicit = (q && isFiat(q) && q) || (c && isFiat(c) && c) || "";
  const fiat = explicit || (/^\/(?:g|card)\//.test(pathname) ? "auto" : fiatForCountry(country));
  const basket = pathname === "/send" ? (searchParams.get("basket") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 24) : "";
  const url = req.nextUrl.clone();
  url.pathname = `/v/${fiat}.${country}${basket ? `.${basket}` : ""}${pathname === "/" ? "" : pathname}`;
  url.search = "";
  return NextResponse.rewrite(url);
}

export const config = { matcher: ["/", "/send", "/try", "/me", "/time-machine", "/pricing", "/pot/:slug", "/g/:id", "/card/:id"] };
