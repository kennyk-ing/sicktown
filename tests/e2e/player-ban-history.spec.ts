import { auditLogs, players } from "#/db/schema";
import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

test("restricts player ban history to administrators", async ({
  page,
  request,
  requestFor,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const director = await createAccount({ role: "tournamentDirector" });

  // Disciplinary history belongs to the player, even without an account.
  const [player] = await database
    .insert(players)
    .values({
      firstName: "John",
      lastName: "Smith",
      bannedAt: new Date(),
    })
    .returning();

  const reason = "Confidential league decision";

  await database.insert(auditLogs).values({
    actorId: administrator.id,
    targetPlayerId: player.id,
    action: "playerBanned",
    reason,
  });

  await authenticate(page, administrator);
  await page.goto("/players");

  await expect(
    page.getByRole("searchbox", { name: "Search players" }),
  ).toBeEnabled();

  // Capture the real history request separately from the other
  // server functions used by the player detail page.
  const historyRequest = waitForServerFunction(
    page,
    "GET",
    async (_, response) =>
      response.ok() && (await response.text()).includes(reason),
  );

  await page.getByRole("link", { name: /John Smith/ }).click();

  const response = await historyRequest;

  await expect(
    page.getByRole("heading", { name: "League eligibility" }),
  ).toBeVisible();

  await expect(page.getByText(/Banned since/)).toBeVisible();

  const summary = page.getByText("Ban history (1)", { exact: true });
  const confidentialReason = page.getByText(reason, { exact: true });

  await expect(summary).toBeVisible();
  await expect(confidentialReason).toBeHidden();

  // Exercise the disclosure using the keyboard.
  await summary.focus();
  await summary.press("Space");

  await expect(confidentialReason).toBeVisible();
  await expect(
    page.getByText("Banned by Test User", { exact: true }),
  ).toBeVisible();

  await summary.press("Space");
  await expect(confidentialReason).toBeHidden();

  // Hiding administrative controls alone must never grant access
  // to confidential history through the underlying server function.
  const original = response.request();

  const anonymous = await replayServerFunction(request, original);
  expect(anonymous.status()).toBe(401);

  const directorRequest = await requestFor(director);
  const forbidden = await replayServerFunction(directorRequest, original);

  expect(forbidden.status()).toBe(403);
  expect(await forbidden.text()).not.toContain(reason);
});
