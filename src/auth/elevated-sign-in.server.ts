import { eq } from "drizzle-orm";
import { z } from "zod";
import { session } from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { auth } from "./auth.server";
import { enableElevation } from "./elevation.server";
import { elevatedSignInSchema } from "./schemas";

const signInResponseSchema = z.object({
  token: z.string().min(1),
});

export async function elevatedSignIn(request: Request) {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return new Response("Unsupported Media Type", { status: 415 });
  }

  const input = elevatedSignInSchema.safeParse(
    await request.json().catch(() => null),
  );

  if (!input.success) {
    return new Response("Bad Request", { status: 400 });
  }

  const { email, password, reason } = input.data;

  const headers = new Headers(request.headers);

  // The forwarded body excludes the audit reason, so its length changes.
  headers.delete("content-length");

  // Use Better Auth's HTTP handler to preserve its origin checks
  // and sign-in rate limiting.
  const response = await auth.handler(
    new Request(new URL("/api/auth/sign-in/email", request.url), {
      method: "POST",
      headers,
      // Elevated sessions should use nonpersistent cookies and skip
      // Better Auth's normal rolling renewal.
      body: JSON.stringify({
        email,
        password,
        rememberMe: false,
      }),
    }),
  );

  if (!response.ok) {
    return response;
  }

  const signIn = signInResponseSchema.safeParse(
    await response.json().catch(() => null),
  );

  if (!signIn.success) {
    return new Response("Internal Server Error", { status: 500 });
  }
  const { token } = signIn.data;
  let enabled = false;

  try {
    // Use the token returned by Better Auth so an existing browser
    // session can never be selected for elevation.
    const [newSession] = await db
      .select({
        id: session.id,
        userId: session.userId,
      })
      .from(session)
      .where(eq(session.token, token))
      .catch(() => {
        // Drizzle includes query parameters in its errors.
        // Never allow a session token to appear in application logs.
        throw new Error("Failed to retrieve the new session");
      });

    if (!newSession) {
      return new Response("Unauthorized", { status: 401 });
    }

    const result = await enableElevation({
      userId: newSession.userId,
      sessionId: newSession.id,
      reason,
    });

    if (result.status !== "enabled") {
      return new Response("Forbidden", { status: 403 });
    }

    enabled = true;

    const responseHeaders = new Headers({
      "Cache-Control": "no-store",
    });

    // Release Better Auth's signed cookies only after elevation
    // and its audit entry have been committed.
    for (const cookie of response.headers.getSetCookie()) {
      responseHeaders.append("Set-Cookie", cookie);
    }

    return Response.json(
      { expiresAt: result.expiresAt },
      { headers: responseHeaders },
    );
  } finally {
    // Authentication creates a session before we check authorization.
    // Remove it if elevation fails, even if the lookup itself failed.
    if (!enabled) {
      await db
        .delete(session)
        .where(eq(session.token, token))
        .catch(() => {
          throw new Error("Failed to discard the new session");
        });
    }
  }
}
