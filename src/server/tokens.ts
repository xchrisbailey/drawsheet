import { createHash } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function buildPlayerMagicPath(token: string): string {
  return `/p/${encodeURIComponent(token)}`;
}

export function buildPlayerMagicUrl(token: string | null, baseURL: string): string | null {
  if (!token) {
    return null;
  }
  const normalizedBase = baseURL.replace(/\/+$/, "");
  return `${normalizedBase}${buildPlayerMagicPath(token)}`;
}
