import { createFileRoute } from "@tanstack/react-router";
import { auth } from "#/auth/auth.server";

const allowedEndpoints = new Set([
  "GET /api/auth/get-session",
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-out",
]);

function handleAuthRequest(request: Request) {
  const { pathname } = new URL(request.url);

  if (!allowedEndpoints.has(`${request.method} ${pathname}`)) {
    return new Response("Not Found", { status: 404 });
  }

  return auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthRequest(request),
      POST: ({ request }) => handleAuthRequest(request),
    },
  },
});
