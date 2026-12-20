import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const role of ["user", "scorekeeper", "tournamentDirector"] as const) {
  test(`does not expose account information to ${role}`, async ({
    page,
    createAccountWithoutPassword,
  }) => {
    const account = await createAccountWithoutPassword({
      role,
      linkedPlayer: {
        firstName: "John",
        lastName: "Smith",
      },
    });

    const otherAccount = await createAccountWithoutPassword({
      role: "user",
      linkedPlayer: {
        firstName: "Jane",
        lastName: "Smith",
      },
    });

    await authenticate(page, account);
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
  requestFor,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({ role: "admin" });

  const viewer = await createAccountWithoutPassword({
    role: "user",
    linkedPlayer: {
      firstName: "John",
      lastName: "Smith",
    },
  });

  const target = await createAccountWithoutPassword({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Jane",
      lastName: "Smith",
    },
  });

  await authenticate(page, administrator);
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
  const viewerRequest = await requestFor(viewer);

  const forbidden = await replayServerFunction(viewerRequest, original);

  expect(forbidden.status()).toBe(403);
  expect(await forbidden.text()).not.toContain(target.email);
});
