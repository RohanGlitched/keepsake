import { actionHeaders, actionOptions } from "@/lib/actions";

// Solana Actions discovery file: maps site URLs to Action API paths so a pot or gift link posted on X unfurls as a Blink.
export const dynamic = "force-static";
export const OPTIONS = actionOptions;

export async function GET() {
  return new Response(
    JSON.stringify({
      rules: [
        { pathPattern: "/pot/new", apiPath: "/pot/new" },
        { pathPattern: "/pot/*", apiPath: "/api/actions/pot/*" },
        { pathPattern: "/g/*", apiPath: "/api/actions/gift/*" },
        { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
      ],
    }),
    { headers: actionHeaders({ "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }) },
  );
}
