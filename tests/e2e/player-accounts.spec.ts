import { expect, signIn, signInRequest, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const role of ["user", "scorekeeper", "tournamentDirector"] as const) {
  test(`does not expose account information to ${role}`, async ({
    page,
    createAccount,
  }) => {
    const account = await createAccount({
      role,
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    const otherAccount = await createAccount({
      role: "user",
      linkedPlayer: {
        firstName: "Jane",
        lastName: "Smith",
      },
    });

    await signIn(page, account);
    await page.goto("/players");

    await page.getByRole("link", { name: /Jane Smith/ }).click();

    await expect(
      page.getByRole("heading", { name: "Jane Smith", exact: true }),
    ).toBeVisible();

    await expect(
      page.getByRole("heading", { name: "User account", exact: true }),
    ).toHaveCount(0);

    await expect(
      page.getByText(otherAccount.email, { exact: true }),
    ).toHaveCount(0);
  });
}

test("restricts account information to administrators", async ({
  page,
  request,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const viewer = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const target = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  await signIn(page, administrator);
  await page.goto("/players");

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  // Capture an authorized account lookup.
  const lookup = waitForServerFunction(
    page,
    "GET",
    async (_, response) =>
      response.ok() && (await response.text()).includes(target.email),
  );

  await page.getByRole("link", { name: /Jane Smith/ }).click();

  const original = (await lookup).request();

  await expect(page.getByText(target.email, { exact: true })).toBeVisible();

  await expect(page.getByText("Role", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Tournament director", { exact: true }),
  ).toBeVisible();

  // Anonymous access.
  const anonymous = await replayServerFunction(request, original);

  expect(anonymous.status()).toBe(401);
  expect(await anonymous.text()).not.toContain(target.email);

  // Authenticated access without administrator privileges.
  await signInRequest(request, viewer);

  const forbidden = await replayServerFunction(request, original);

  expect(forbidden.status()).toBe(403);
  expect(await forbidden.text()).not.toContain(target.email);
});
