import { timingSafeEqual } from "node:crypto";
import type { MemoryNotificationTransport } from "./notifications.ts";

function isAuthorizedE2eRequest(request: Request): boolean {
  if (process.env.DRAWSHEET_E2E_TEST_MODE !== "1") {
    return false;
  }

  const expectedSecret = process.env.DRAWSHEET_E2E_TEST_SECRET;
  if (!expectedSecret || expectedSecret.length < 16) {
    return false;
  }

  const providedSecret = request.headers.get("x-e2e-test-secret");
  if (!providedSecret) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  const providedBuf = Buffer.from(providedSecret, "utf8");
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Handles requests to the E2E-only notification inspection sink.
 * Returns 404 unless both DRAWSHEET_E2E_TEST_MODE=1 and a matching secret header are present.
 */
export async function handleE2eNotificationsRequest(
  request: Request,
  transport: MemoryNotificationTransport,
): Promise<Response> {
  if (!isAuthorizedE2eRequest(request)) {
    return new Response("Not found", { status: 404 });
  }

  if (request.method === "GET") {
    const url = new URL(request.url);
    const toFilter = url.searchParams.get("to")?.trim().toLowerCase() ?? "";
    const typeFilter = url.searchParams.get("type")?.trim() ?? "";

    const messages = transport.messages.filter((msg) => {
      if (toFilter && msg.to.toLowerCase() !== toFilter) {
        return false;
      }
      if (typeFilter && msg.type !== typeFilter) {
        return false;
      }
      return true;
    });

    return Response.json({ messages });
  }

  if (request.method === "DELETE") {
    transport.clear();
    return Response.json({ cleared: true });
  }

  return new Response("Method not allowed", { status: 405 });
}
