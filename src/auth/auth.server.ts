import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { admin } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import * as authSchema from "#/db/auth-schema";
import { db } from "#/db/index.server";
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
    cookieCache: {
      enabled: false,
    },
    additionalFields: {
      leagueAdminElevated: {
        type: "boolean",
        required: true,
        defaultValue: false,
        input: false,
      },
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
