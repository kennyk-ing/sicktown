import { authenticate, expect, test } from "./fixtures";

test("redirects anonymous visitors to sign in", async ({ page }) => {
  for (const path of ["/", "/players", "/players/new"]) {
    await page.goto(path);

    await expect(page).toHaveURL(/\/login$/);

    await expect(
      page.getByRole("heading", { name: "Sign in", exact: true }),
    ).toBeVisible();
  }
});

test("signs in with valid credentials", async ({
  page,
  createAccountWithPassword,
}) => {
  const account = await createAccountWithPassword({ role: "admin" });

  await page.goto("/login");

  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/$/);

  await expect(
    page.getByRole("heading", {
      name: "Sicktown Poker",
      exact: true,
    }),
  ).toBeVisible();

  // Authentication persists across page reloads.
  await page.reload();

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeVisible();

  // Authenticated users cannot return to the login page.
  await page.goto("/login");

  await expect(page).toHaveURL(/\/$/);
});

test("rejects invalid credentials", async ({
  page,
  createAccountWithPassword,
}) => {
  const account = await createAccountWithPassword({ role: "admin" });

  await page.goto("/login");

  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill("incorrect-password");

  // Distinguish invalid credentials from unrelated authentication failures.
  const signInResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/auth/sign-in/email" &&
      response.request().method() === "POST",
  );

  await page.getByRole("button", { name: "Sign in" }).click();

  const response = await signInResponse;

  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({
    code: "INVALID_EMAIL_OR_PASSWORD",
  });

  await expect(
    page.getByRole("alert").filter({
      hasText: "Unable to sign in. Check your credentials and try again.",
    }),
  ).toBeVisible();

  await expect(page).toHaveURL(/\/login$/);

  // Failed authentication must not grant league access.
  await page.goto("/players");

  await expect(page).toHaveURL(/\/login$/);
});

test("signs out and invalidates the session", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  await authenticate(page, account);
  await page.goto("/");

  // Preserve a valid session for replay after signing out.
  const activeSession = await page.request.get("/api/auth/get-session");

  await expect(activeSession).toBeOK();

  expect(await activeSession.json()).toMatchObject({
    user: { id: account.id },
  });

  const originalCookies = await page.context().cookies();

  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page).toHaveURL(/\/login$/);

  // Protected routes remain inaccessible after signing out.
  await page.goto("/players");

  await expect(page).toHaveURL(/\/login$/);

  // Previously valid session cookies cannot restore access.
  await page.context().addCookies(originalCookies);

  const revokedSession = await page.request.get("/api/auth/get-session");

  await expect(revokedSession).toBeOK();
  expect(await revokedSession.json()).toBeNull();

  await page.goto("/players");

  await expect(page).toHaveURL(/\/login$/);
});
