import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { auth } from "#/auth/auth.server";

// Reuse the application's authentication configuration while keeping
// privileged testing utilities out of the application server.
const testAuth = betterAuth({
  ...auth.options,
  plugins: [testUtils(), ...auth.options.plugins],
});

export async function getTestAuth() {
  const context = await testAuth.$context;

  return context.test;
}
