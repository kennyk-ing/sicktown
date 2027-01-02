import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { admin } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { eq } from "drizzle-orm";
import * as authSchema from "#/db/auth-schema";
import { db } from "#/db/index.server";
import { players } from "#/db/schema";
import { env } from "#/env.server";
import { ac, roles } from "./permissions";

export const auth = betterAuth({
  appName: "Sicktown Poker",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,

  database: drizzleAdapter(db, {
    provider: "pg",
    schema: authSchema,
  }),

  // E2E tests repeatedly authenticate from the same address.
  rateLimit: env.e2e
    ? {
        customRules: {
          "/sign-in/email": {
            window: 10,
            max: 100,
          },
        },
      }
    : undefined,

  databaseHooks: {
    session: {
      create: {
        async before(session) {
          // Give the caller a predictable error. PostgreSQL also checks the
          // ban if it changes between this query and the session insert.
          const [player] = await db
            .select({ bannedAt: players.bannedAt })
            .from(players)
            .where(eq(players.userId, session.userId));

          if (player?.bannedAt) {
            throw new APIError("FORBIDDEN", {
              message: "Unable to sign in.",
            });
          }
        },
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: false,
    minPasswordLength: 15,
    revokeSessionsOnPasswordReset: true,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // 24 hours
    // Player bans revoke sessions by deleting their database rows.
    // Review that workflow before enabling cookie caching or secondary storage.
    cookieCache: {
      enabled: false,
    },
  },

  plugins: [
    admin({
      ac,
      roles,
    }),
    tanstackStartCookies(),
  ],
});
