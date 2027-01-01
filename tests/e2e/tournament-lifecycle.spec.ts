import type { APIRequestContext, Page } from "@playwright/test";
import { tournamentHistory, tournaments } from "#/db/schema";
import { authenticate, test as base, expect } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";
import {
  createPublishedTournament,
  createTournamentRuleset,
} from "./tournament-helpers";

type Fixtures = {
  admin: { id: string; email: string };
  director: { id: string; email: string };
  published: Awaited<ReturnType<typeof createPublishedTournament>>;
};

const test = base.extend<Fixtures>({
  admin: async ({ createAccount }, use) => {
    await use(await createAccount({ role: "admin" }));
  },

  director: async ({ createAccount }, use) => {
    await use(
      await createAccount({
        role: "tournamentDirector",
        linkedPlayer: {
          firstName: "Tournament",
          lastName: "Director",
        },
      }),
    );
  },

  published: async ({ database, admin }, use) => {
    const ruleset = await createTournamentRuleset(database);

    await use(
      await createPublishedTournament(database, {
        actorId: admin.id,
        rulesetId: ruleset.id,
      }),
    );
  },
});

async function openAction(page: Page, name: string) {
  await page.getByRole("button", { name: "Actions", exact: true }).click();

  await page.getByRole("menuitem", { name, exact: true }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  return dialog;
}

// Reuse the browser's real submission to check both authentication and
// authorization without repeating the workflow under different accounts.
async function confirmAction(
  page: Page,
  button: string,
  id: string,
  request: APIRequestContext,
  forbidden: APIRequestContext,
) {
  const response = waitForServerFunction(
    page,
    "POST",
    (original) => original.postData()?.includes(id) === true,
  );

  await page
    .getByRole("alertdialog")
    .getByRole("button", {
      name: button,
      exact: true,
    })
    .click();

  const result = await response;

  expect(result.ok()).toBe(true);

  await expect(page.getByRole("alertdialog")).toBeHidden();

  const anonymous = await replayServerFunction(request, result.request());

  expect(anonymous.status()).toBe(401);

  const denied = await replayServerFunction(forbidden, result.request());

  expect(denied.status()).toBe(403);
}

test("explains missing publication requirements and keeps the draft private", async ({
  page,
  database,
  admin,
}) => {
  const [draft] = await database
    .insert(tournaments)
    .values({ name: "Planning draft" })
    .returning();

  await authenticate(page, admin);
  await page.goto(`/tournaments/${draft.id}`);

  const dialog = await openAction(page, "Publish tournament");

  await expect(dialog).toContainText("a schedule and a ruleset");

  await expect(
    dialog.getByRole("button", { name: "Publish tournament" }),
  ).toHaveCount(0);

  await dialog.getByRole("button", { name: "Close" }).click();

  await expect(
    page.getByRole("button", { name: "Actions", exact: true }),
  ).toBeFocused();

  await expect(page.getByText("Draft", { exact: true })).toBeVisible();

  expect(await database.select().from(tournamentHistory)).toHaveLength(0);
});

test("reviews a same-day warning before publishing and preserves the reason", async ({
  page,
  database,
  admin,
  director,
  published,
  request,
  requestFor,
}) => {
  const [draft] = await database
    .insert(tournaments)
    .values({
      name: "Second game",
      scheduledAt: published.scheduledAt,
      rulesetId: published.rulesetId,
    })
    .returning();

  await authenticate(page, admin);
  await page.goto(`/tournaments/${draft.id}`);

  const dialog = await openAction(page, "Publish tournament");
  const reason = dialog.getByLabel("Reason (optional)");

  await reason.fill("Second table available");

  await dialog.getByRole("button", { name: "Publish tournament" }).click();

  await expect(dialog.getByRole("alert")).toContainText("same day");

  await expect(reason).toHaveValue("Second table available");

  await confirmAction(
    page,
    "Publish anyway",
    draft.id,
    request,
    await requestFor(director),
  );

  await expect(page.getByText("Scheduled", { exact: true })).toBeVisible();

  await page.getByText("Change history (1)", { exact: true }).click();

  await expect(
    page.getByText("Second table available", { exact: true }),
  ).toBeVisible();
});

test("allows a director to postpone and moves focus when Actions disappears", async ({
  page,
  published,
  director,
  createAccount,
  request,
  requestFor,
}) => {
  const player = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Regular",
      lastName: "Player",
    },
  });

  await authenticate(page, director);
  await page.goto(`/tournaments/${published.id}`);

  const dialog = await openAction(page, "Postpone tournament");

  await dialog.getByLabel("Reason (optional)").fill("Venue unavailable");

  await confirmAction(
    page,
    "Postpone tournament",
    published.id,
    request,
    await requestFor(player),
  );

  await expect(page.getByText("Postponed", { exact: true })).toBeVisible();

  await expect(
    page.getByRole("button", { name: "Actions", exact: true }),
  ).toHaveCount(0);

  await expect(
    page.getByRole("heading", { name: "Winter Classic" }),
  ).toBeFocused();

  await page.getByText("Change history (2)", { exact: true }).click();

  await expect(
    page.getByText("Venue unavailable", { exact: true }),
  ).toBeVisible();
});

test("rechecks a changed schedule without clearing the rescheduling reason", async ({
  page,
  admin,
  director,
  published,
  request,
  requestFor,
}) => {
  const { transitionTournament } = await import(
    "#/features/tournaments/lifecycle.server"
  );

  const result = await transitionTournament(
    {
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: null,
    },
    admin.id,
  );

  expect(result.status).toBe("transitioned");

  await authenticate(page, admin);
  await page.goto(`/tournaments/${published.id}`);

  const dialog = await openAction(page, "Reschedule tournament");
  const date = dialog.getByLabel(/^Date\b/);

  const submit = dialog.getByRole("button", {
    name: "Reschedule tournament",
    exact: true,
  });

  const reason = dialog.getByLabel("Reason (optional)");

  // The fixture's UTC instant falls on the previous evening in Tacoma.
  await expect(date).toHaveValue("2099-01-16");

  await expect(dialog.getByLabel("Start time")).toHaveValue("18:00");

  await submit.click();

  await expect(dialog.getByRole("alert")).toContainText(
    "different date or start time",
  );

  await reason.fill("New venue confirmed");
  await date.fill("2020-01-17");
  await submit.click();

  await expect(
    dialog.getByRole("button", { name: "Reschedule anyway" }),
  ).toBeVisible();

  // Changing the proposed date must discard the previous confirmation.
  await date.fill("2020-01-18");

  await expect(dialog.getByRole("alert")).toHaveCount(0);

  await submit.click();

  await expect(dialog.getByRole("alert")).toContainText("in the past");

  await expect(reason).toHaveValue("New venue confirmed");

  await confirmAction(
    page,
    "Reschedule anyway",
    published.id,
    request,
    await requestFor(director),
  );

  await expect(page.getByText("Scheduled", { exact: true })).toBeVisible();

  await expect(page.locator("header time")).toHaveAttribute(
    "datetime",
    "2020-01-19T02:00:00.000Z",
  );

  await page.getByText("Change history (3)", { exact: true }).click();

  await expect(
    page.getByText("New venue confirmed", { exact: true }),
  ).toBeVisible();
});

test("keeps cancellation history until the administrator confirms deletion", async ({
  page,
  database,
  admin,
  director,
  published,
  request,
  requestFor,
}) => {
  const forbidden = await requestFor(director);

  await authenticate(page, admin);
  await page.goto(`/tournaments/${published.id}`);

  const cancel = await openAction(page, "Cancel tournament");

  await cancel.getByLabel("Reason (optional)").fill("Venue closed");

  await confirmAction(
    page,
    "Cancel tournament",
    published.id,
    request,
    forbidden,
  );

  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();

  await page.getByText("Change history (2)", { exact: true }).click();

  await expect(page.getByText("Venue closed", { exact: true })).toBeVisible();

  const deletion = await openAction(page, "Delete tournament");

  await expect(deletion).toContainText("entire change history");

  await page.keyboard.press("Escape");

  await expect(
    page.getByRole("button", { name: "Actions", exact: true }),
  ).toBeFocused();

  await expect(page.getByText("Venue closed", { exact: true })).toBeVisible();

  await openAction(page, "Delete tournament");

  await confirmAction(
    page,
    "Delete tournament",
    published.id,
    request,
    forbidden,
  );

  await expect(page).toHaveURL(/\/tournaments\/?$/);

  await expect(page.getByText("No upcoming tournaments")).toBeVisible();

  expect(await database.select().from(tournaments)).toHaveLength(0);
  expect(await database.select().from(tournamentHistory)).toHaveLength(0);
});
