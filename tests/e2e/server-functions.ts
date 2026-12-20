import type {
  APIRequestContext,
  Page,
  Request,
  Response,
} from "@playwright/test";
import { loadTestEnv } from "../load-env";

/**
 * Captures a real server-function response from the running application.
 *
 * Using application-generated requests avoids hardcoding server-function
 * IDs or manually reproducing TanStack Start's serialization format.
 */
export function waitForServerFunction(
  page: Page,
  method: "GET" | "POST",
  matches: (request: Request, response: Response) => boolean | Promise<boolean>,
) {
  return page.waitForResponse((response) => {
    const request = response.request();

    // TanStack Start identifies RPC requests using x-tsr-serverfn.
    // This is an internal protocol detail that may change between releases.
    return (
      request.method() === method &&
      request.headers()["x-tsr-serverfn"] === "true" &&
      matches(request, response)
    );
  });
}

/**
 * Replays a captured server-function request under a different identity.
 *
 * This tests server-side authorization independently of client-side
 * route guards, navigation restrictions, and hidden UI controls.
 *
 * An alternate origin can be supplied to test CSRF protection.
 */
export async function replayServerFunction(
  request: APIRequestContext,
  original: Request,
  origin: string = loadTestEnv().BETTER_AUTH_URL,
) {
  const originalHeaders = original.headers();

  const headers: Record<string, string> = {
    origin,
  };

  // Preserve only the headers needed by the RPC transport.
  // Authentication must come from the supplied request context,
  // never from the original browser session.
  for (const name of ["content-type", "accept", "x-tsr-serverfn"]) {
    if (originalHeaders[name]) {
      headers[name] = originalHeaders[name];
    }
  }

  return request.fetch(original.url(), {
    method: original.method(),
    headers,
    data: original.postDataBuffer() ?? undefined,

    // Inspect the original response rather than following redirects
    // that could conceal an authorization failure.
    maxRedirects: 0,
  });
}
