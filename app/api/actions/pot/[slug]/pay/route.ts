import QRCode from "qrcode";
import { store } from "@/lib/store";
import { actionError, actionHeaders, actionJson, actionOptions, cleanAmount, dialToUrl, potActionUrl, siteOf, solanaPayUrl, solanaActionUrl } from "@/lib/actions";

export const dynamic = "force-dynamic";
export const OPTIONS = actionOptions;

// Solana Pay QR data for a pot's chip-in (a transaction request: the wallet GETs the link for label + icon, then POSTs its account).
//   GET .../pay?amount=25            -> JSON {solanaPay, actionUrl, blinkUrl, dialTo, qrSvg}
//   GET .../pay?amount=25&format=svg -> the QR as image/svg+xml (scan it with a Solana Pay wallet set to devnet)
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const u = new URL(req.url);
  const pot = await store.getPot(slug);
  if (!pot) return actionError("No pot here.", 404);
  const amount = u.searchParams.get("amount") ? cleanAmount(u.searchParams.get("amount")) : undefined;
  if (amount === null) return actionError("Chip in $1 to $100 during the beta.");
  const site = siteOf(req);
  const actionUrl = potActionUrl(site, slug, { amount });
  const solanaPay = solanaPayUrl(actionUrl);
  const svg = await QRCode.toString(solanaPay, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  if (u.searchParams.get("format") === "svg") return new Response(svg, { headers: actionHeaders({ "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=300" }) });
  return actionJson({ cluster: "devnet", solanaPay, actionUrl, blinkUrl: solanaActionUrl(actionUrl), dialTo: dialToUrl(actionUrl), qrSvg: svg });
}
