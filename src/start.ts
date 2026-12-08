import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";

export const SECURITY_RESPONSE_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["Cache-Control", "private, no-store"],
  ["Referrer-Policy", "no-referrer"],
  ["X-Frame-Options", "DENY"],
  ["Content-Security-Policy", "frame-ancestors 'none'"],
  ["X-Content-Type-Options", "nosniff"],
];

export function applySecurityHeaders(response: Response): Response {
  try {
    for (const [name, value] of SECURITY_RESPONSE_HEADERS) {
      response.headers.set(name, value);
    }
    return response;
  } catch {
    const headers = new Headers(response.headers);
    for (const [name, value] of SECURITY_RESPONSE_HEADERS) {
      headers.set(name, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

const securityHeadersMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  result.response = applySecurityHeaders(result.response);
  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, securityHeadersMiddleware],
}));
