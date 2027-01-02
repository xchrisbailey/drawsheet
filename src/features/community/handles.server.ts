import { createHmac, timingSafeEqual } from "node:crypto";
import { opaqueHandleSecret } from "#/server/env.ts";

/** Computes a server-keyed HMAC handle so client-facing IDs cannot be derived offline. */
export function createOpaqueHandle(
  purpose: string,
  parts: ReadonlyArray<string>,
  secret: string = opaqueHandleSecret(),
): string {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["drawsheet", purpose, ...parts]))
    .digest("base64url");
}

export function opaqueHandlesEqual(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, providedBuf);
}
