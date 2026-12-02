import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";

export const ok = (data: unknown, init?: ResponseInit) => NextResponse.json(data, init);
export const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function ipKey() {
  const h = await headers();
  return (h.get("x-forwarded-for") || h.get("x-real-ip") || "local").split(",")[0].trim();
}

export async function body<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export const isB58 = (s: unknown, min = 32, max = 44): s is string => typeof s === "string" && s.length >= min && s.length <= max && /^[1-9A-HJ-NP-Za-km-z]+$/.test(s);
