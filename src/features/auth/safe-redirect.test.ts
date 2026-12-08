import { describe, expect, it } from "vite-plus/test";
import { applySecurityHeaders } from "#/start.ts";
import { safeRedirectPath } from "./safe-redirect.ts";

describe("safeRedirectPath", () => {
  it("accepts safe relative paths with query strings and fragments", () => {
    expect(safeRedirectPath("/")).toBe("/");
    expect(safeRedirectPath("/invites/organizer/abc-123")).toBe("/invites/organizer/abc-123");
    expect(safeRedirectPath("/leagues/l1/seasons?tab=days#top")).toBe(
      "/leagues/l1/seasons?tab=days#top",
    );
  });

  it("rejects protocol-relative URLs, backslashes, external origins, and control characters", () => {
    expect(safeRedirectPath(undefined)).toBeUndefined();
    expect(safeRedirectPath("")).toBeUndefined();
    expect(safeRedirectPath("https://evil.example/phish")).toBeUndefined();
    expect(safeRedirectPath("//evil.example")).toBeUndefined();
    expect(safeRedirectPath(String.raw`/\evil.example`)).toBeUndefined();
    expect(safeRedirectPath("/\t/evil.example")).toBeUndefined();
    expect(safeRedirectPath("/foo\r\nX-Injected: 1")).toBeUndefined();
    expect(safeRedirectPath("javascript:alert(1)")).toBeUndefined();
  });
});

describe("applySecurityHeaders", () => {
  it("sets strict cache, referrer, framing, and nosniff headers", () => {
    const res = applySecurityHeaders(new Response("ok", { status: 200 }));
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
    expect(res.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
