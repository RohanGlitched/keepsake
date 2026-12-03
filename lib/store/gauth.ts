import "server-only";
import { execSync } from "node:child_process";

// Google access token with no keys anywhere:
//  - on Vercel: the function's OIDC token exchanged at Google's STS (workload identity federation,
//    GCS_WIF_AUDIENCE); service-account keys are forbidden by org policy;
//  - on a worker VM: the metadata server;
//  - on a laptop: the gcloud login.
let token: { value: string; exp: number } | null = null;
let inflight: Promise<string> | null = null;

async function vercelOidcToken(): Promise<string | null> {
  try {
    const mod = (await import("@vercel/oidc").catch(() => null)) as { getVercelOidcToken?: () => Promise<string> } | null;
    if (mod?.getVercelOidcToken) return await mod.getVercelOidcToken();
  } catch {}
  return process.env.VERCEL_OIDC_TOKEN || null;
}

async function fetchToken(): Promise<string> {
  const aud = process.env.GCS_WIF_AUDIENCE;
  if (process.env.VERCEL && aud) {
    const oidc = await vercelOidcToken();
    if (oidc) {
      const r = await fetch("https://sts.googleapis.com/v1/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
          audience: aud,
          scope: "https://www.googleapis.com/auth/cloud-platform",
          requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
          subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
          subjectToken: oidc,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!r.ok) throw new Error(`Google federation: HTTP ${r.status}`);
      const j = (await r.json()) as { access_token: string; expires_in: number };
      token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
      return token.value;
    }
  }
  if (!process.env.VERCEL) {
    try {
      const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(600) });
      if (r.ok) {
        const j = (await r.json()) as { access_token: string; expires_in: number };
        token = { value: j.access_token, exp: Date.now() / 1000 + j.expires_in };
        return token.value;
      }
    } catch {}
    for (const cmd of ["gcloud auth print-access-token", "gcloud auth application-default print-access-token"]) {
      try {
        const t = execSync(cmd, { stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 }).toString().trim();
        if (t.length > 20) {
          token = { value: t, exp: Date.now() / 1000 + 40 * 60 };
          return t;
        }
      } catch {}
    }
  }
  throw new Error("No Google Cloud credentials available.");
}

export async function googleToken(): Promise<string> {
  if (token && token.exp - 120 > Date.now() / 1000) return token.value;
  return (inflight ??= fetchToken().finally(() => { inflight = null; }));
}
