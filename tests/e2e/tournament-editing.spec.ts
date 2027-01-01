import { eq } from "drizzle-orm";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";
import { authenticate, test as base, expect } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";
import {
  createPublishedTournament,
  createTournamentRuleset,
} from "./tournament-helpers";

type EditingFixtures = {
  adminId: string;
  published: Awaited<ReturnType<typeof createPublishedTournament>>;
};

// Only initialize the fixtures requested by each test.
const test = base.extend<EditingFixtures>({
  adminId: async ({ page, createAccount }, use) => {
    const administrator = await createAccount({ role: "admin" });

    await authenticate(page, administrator);
    await use(administrator.id);
  },

  published: async ({ database, adminId }, use) => {
    const ruleset = await createTournamentRuleset(database);

    const tournament = await createPublishedTournament(database, {
      actorId: adminId,
      rulesetId: ruleset.id,
    });

    await use(tournament);
  },
});

test("edits a draft immediately without recording public history", async ({
  page,
  database,
  adminId,
}) => {
  const ruleset = await createTournamentRuleset(database);

  const [draft] = await database
    .insert(tournaments)
    .values({ name: "Planning draft" })
    .returning();

  await page.goto(`/tournaments/${draft.id}`);

  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit tournament" }).click();

  const save = page.getByRole("button", { name: "Save changes" });

  await expect(save).toBeDisabled();

  await expect(page.getByLabel("Tournament name")).toHaveValue(
    "Planning draft",
  );

  await page.getByLabel("Tournament name").fill("Winter Classic");
  await page.getByLabel(/^Date\b/).fill("2099-01-16");
  await page.getByLabel("Start time").fill("18:00");

  await page
    .getByRole("combobox", { name: "Ruleset" })
    .selectOption(ruleset.id);

  await save.click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${draft.id}/?$`));

  await expect(
    page.getByRole("heading", { name: "Winter Classic" }),
  ).toBeVisible();

  await expect(page.getByText("Draft", { exact: true })).toBeVisible();

  const [stored] = await database.select().from(tournaments);

  expect(stored).toMatchObject({
    id: draft.id,
    name: "Winter Classic",
    rulesetId: ruleset.id,
    scheduledAt: new Date("2099-01-17T02:00:00Z"),
    version: 2,
    status: "draft",
  });

  expect(await database.select().from(tournamentHistory)).toEqual([]);

  // The administrator fixture supplies the authenticated session.
  expect(adminId).toBeTruthy();
});

test("reviews published changes before saving and records the reason", async ({
  page,
  database,
  published,
  adminId,
}) => {
  await page.goto(`/tournaments/${published.id}`);

  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit tournament" }).click();

  const review = page.getByRole("button", { name: "Review changes" });

  await expect(review).toBeDisabled();

  await expect(page.getByLabel("Tournament name")).toHaveValue(
    "Winter Classic",
  );

  await expect(page.getByLabel("Start time")).toHaveValue("18:00");

  await page.getByLabel("Tournament name").fill("Spring Classic");
  await page.getByLabel("Description").fill("Doors open at 5 PM.");

  await review.click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Tournament name");
  await expect(dialog).toContainText("Winter Classic");
  await expect(dialog).toContainText("Spring Classic");
  await expect(dialog).toContainText("Tournament description");
  await expect(dialog).toContainText("Doors open at 5 PM.");

  // Reviewing a change must not modify the tournament.
  const [before] = await database.select().from(tournaments);

  expect(before.name).toBe("Winter Classic");
  expect(before.version).toBe(published.version);

  expect(await database.select().from(tournamentHistory)).toHaveLength(1);

  await dialog.getByLabel("Reason for change").fill("Updated event details");

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  await expect(
    page.getByRole("heading", { name: "Spring Classic" }),
  ).toBeVisible();

  const [after] = await database.select().from(tournaments);

  expect(after).toMatchObject({
    name: "Spring Classic",
    description: "Doors open at 5 PM.",
    version: published.version + 1,
    status: "scheduled",
  });

  const history = await database.select().from(tournamentHistory);

  expect(history).toHaveLength(2);

  expect(history.find((entry) => entry.action === "updated")).toMatchObject({
    actorId: adminId,
    reason: "Updated event details",
  });

  await page.getByText("Change history (2)").click();

  await expect(page.getByText("Updated event details")).toBeVisible();
});

test("cancelling a review preserves unsaved changes and restores focus", async ({
  page,
  database,
  published,
}) => {
  await page.goto(`/tournaments/${published.id}/edit`);

  const name = page.getByLabel("Tournament name");
  const review = page.getByRole("button", { name: "Review changes" });

  await name.fill("Spring Classic");
  await review.click();

  const dialog = page.getByRole("alertdialog");

  await dialog.getByLabel("Reason for change").fill("Discard this reason");

  await dialog.getByRole("button", { name: "Cancel" }).click();

  await expect(dialog).toBeHidden();
  await expect(review).toBeFocused();
  await expect(name).toHaveValue("Spring Classic");

  const [stored] = await database.select().from(tournaments);

  expect(stored.name).toBe("Winter Classic");
  expect(stored.version).toBe(published.version);

  expect(await database.select().from(tournamentHistory)).toHaveLength(1);

  await review.click();

  await expect(dialog.getByLabel("Reason for change")).toHaveValue("");

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  await expect(
    page.getByRole("heading", { name: "Spring Classic" }),
  ).toBeVisible();

  const [entry] = await database
    .select()
    .from(tournamentHistory)
    .where(eq(tournamentHistory.action, "updated"));

  expect(entry.reason).toBeNull();
});

test("reviews the effective configuration when replacing a ruleset", async ({
  page,
  database,
  published,
}) => {
  const [replacement] = await database
    .insert(rulesets)
    .values({
      name: "Freeroll",
      minimumPlayers: 8,
      playerCapacity: 24,
      waitlistCapacity: 0,
      buyInAmount: 0,
      buyInVipContribution: 0,
      buyInChips: 15000,
      rebuyLimit: 0,
    })
    .returning();

  await page.goto(`/tournaments/${published.id}/edit`);

  await page
    .getByRole("combobox", { name: "Ruleset" })
    .selectOption(replacement.id);

  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toContainText("Standard tournament rules");
  await expect(dialog).toContainText("Freeroll");
  await expect(dialog).toContainText("$50");
  await expect(dialog).toContainText("$0");
  await expect(dialog).toContainText("15,000 chips");
  await expect(dialog).toContainText("Player capacity");

  await expect(dialog).not.toContainText("VIP contribution");
  await expect(dialog).not.toContainText("Season limit");

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  const [stored] = await database.select().from(tournaments);

  expect(stored.rulesetId).toBe(replacement.id);
  expect(stored.version).toBe(published.version + 1);
});

test("requires a complete schedule when editing a published tournament", async ({
  page,
  database,
  published,
}) => {
  await page.goto(`/tournaments/${published.id}/edit`);

  const date = page.getByLabel(/^Date\b/);
  const time = page.getByLabel("Start time");

  await date.fill("");
  await time.fill("");

  await page.getByRole("button", { name: "Review changes" }).click();

  await expect(page.getByText("Enter a tournament date")).toBeVisible();
  await expect(page.getByText("Enter a start time")).toBeVisible();
  await expect(date).toBeFocused();

  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  const [stored] = await database.select().from(tournaments);

  expect(stored.scheduledAt).toEqual(published.scheduledAt);
  expect(stored.version).toBe(published.version);
});

test("combines scheduling warnings and configuration changes in one review", async ({
  page,
  database,
  published,
}) => {
  await database.insert(tournaments).values({
    name: "Conflicting tournament",
    status: "scheduled",
    scheduledAt: new Date("2020-01-18T02:00:00Z"),
    rulesetId: published.rulesetId,
  });

  await page.goto(`/tournaments/${published.id}/edit`);

  await page.getByLabel("Tournament name").fill("Earlier Classic");
  await page.getByLabel(/^Date\b/).fill("2020-01-17");

  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toHaveCount(1);
  await expect(dialog).toContainText("The proposed start time is in the past.");
  await expect(dialog).toContainText(
    "Another tournament is scheduled on the same day.",
  );
  await expect(dialog).toContainText("Scheduled time");
  await expect(dialog).toContainText("Earlier Classic");

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  const [stored] = await database
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, published.id));

  expect(stored.name).toBe("Earlier Classic");
  expect(stored.scheduledAt).toEqual(new Date("2020-01-18T02:00:00Z"));
});

test("allows postponed tournament edits without changing the schedule", async ({
  page,
  database,
  published,
  adminId,
}) => {
  const { transitionTournament } = await import(
    "#/features/tournaments/lifecycle.server"
  );

  const result = await transitionTournament(
    {
      id: published.id,
      version: published.version,
      action: "postpone",
      reason: "Snowstorm",
    },
    adminId,
  );

  expect(result.status).toBe("transitioned");

  await page.goto(`/tournaments/${published.id}/edit`);

  await expect(page.getByText(/Previously scheduled for/)).toBeVisible();
  await expect(page.getByText(/Use the Reschedule action/)).toBeVisible();

  await expect(page.getByLabel(/^Date\b/)).toHaveCount(0);
  await expect(page.getByLabel("Start time")).toHaveCount(0);

  await page.getByLabel("Description").fill("New date coming soon.");

  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).not.toContainText("Scheduled time");

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  const [stored] = await database.select().from(tournaments);

  expect(stored).toMatchObject({
    description: "New date coming soon.",
    status: "postponed",
    scheduledAt: published.scheduledAt,
  });
});

test("prevents editing cancelled tournaments through direct navigation", async ({
  page,
  published,
  adminId,
}) => {
  const { transitionTournament } = await import(
    "#/features/tournaments/lifecycle.server"
  );

  const result = await transitionTournament(
    {
      id: published.id,
      version: published.version,
      action: "cancel",
      reason: null,
    },
    adminId,
  );

  expect(result.status).toBe("transitioned");

  await page.goto(`/tournaments/${published.id}`);

  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "Delete tournament" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Edit tournament" }),
  ).toHaveCount(0);

  await page.goto(`/tournaments/${published.id}/edit`);

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  await expect(
    page.getByText(/This tournament has been cancelled/),
  ).toBeVisible();
});

test("preserves a stale edit and returns focus to the reload button", async ({
  page,
  database,
  published,
}) => {
  await page.goto(`/tournaments/${published.id}/edit`);

  const name = page.getByLabel("Tournament name");

  await name.fill("Unsaved tournament name");
  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");
  const apply = dialog.getByRole("button", {
    name: "Apply tournament changes",
  });

  await expect(dialog).toBeVisible();

  // Simulate an edit committed while the confirmation dialog is open.
  await database
    .update(tournaments)
    .set({
      name: "Saved elsewhere",
      version: published.version + 1,
    })
    .where(eq(tournaments.id, published.id));

  await apply.click();

  await expect(dialog.getByRole("alert")).toContainText(
    "This tournament has changed",
  );

  await expect(apply).toBeDisabled();

  await dialog.getByRole("button", { name: "Cancel" }).click();

  const reload = page.getByRole("button", { name: "Reload tournament" });

  await expect(reload).toBeFocused();
  await expect(name).toHaveValue("Unsaved tournament name");

  await expect(
    page.getByRole("button", { name: "Review changes" }),
  ).toBeDisabled();

  const [stored] = await database.select().from(tournaments);

  expect(stored.name).toBe("Saved elsewhere");

  await reload.click();

  await expect(name).toHaveValue("Saved elsewhere");
});

test("refreshes newly applicable scheduling warnings without losing the reason", async ({
  page,
  database,
  published,
}) => {
  await page.goto(`/tournaments/${published.id}/edit`);

  await page.getByLabel(/^Date\b/).fill("2099-02-14");

  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");
  const reason = dialog.getByLabel("Reason for change");
  const apply = dialog.getByRole("button", {
    name: "Apply tournament changes",
  });

  await expect(dialog).toBeVisible();

  await expect(dialog).not.toContainText(
    "Another tournament is scheduled on the same day.",
  );

  await reason.fill("Venue scheduling change");

  await database.insert(tournaments).values({
    name: "Newly scheduled game",
    status: "scheduled",
    scheduledAt: new Date("2099-02-15T02:00:00Z"),
    rulesetId: published.rulesetId,
  });

  await apply.click();

  await expect(dialog.getByRole("alert")).toContainText(
    "The ruleset or scheduling warnings have changed",
  );

  await expect(dialog).toContainText(
    "Another tournament is scheduled on the same day.",
  );

  await expect(reason).toHaveValue("Venue scheduling change");

  expect(await database.select().from(tournamentHistory)).toHaveLength(1);

  await apply.click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${published.id}/?$`));

  const [entry] = await database
    .select()
    .from(tournamentHistory)
    .where(eq(tournamentHistory.action, "updated"));

  expect(entry.reason).toBe("Venue scheduling change");
});

test("prevents tournament directors from editing tournaments", async ({
  page,
  database,
  createAccount,
}) => {
  const director = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Tournament",
      lastName: "Director",
    },
  });

  const administrator = await createAccount({ role: "admin" });
  const ruleset = await createTournamentRuleset(database);

  const tournament = await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
  });

  await authenticate(page, director);
  await page.goto(`/tournaments/${tournament.id}`);

  await page.getByRole("button", { name: "Actions", exact: true }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText(["Postpone tournament"]);

  await page.goto(`/tournaments/${tournament.id}/edit`);

  await expect(page).toHaveURL(/\/access-denied\/?$/);
});

test("protects editor reads and updates on the server", async ({
  page,
  database,
  request,
  requestFor,
  createAccount,
  published,
}) => {
  const director = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Tournament",
      lastName: "Director",
    },
  });

  const directorRequest = await requestFor(director);

  await page.goto(`/tournaments/${published.id}`);

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  // The editor receives the underlying tournament record, including
  // its assigned ruleset ID.
  const editorRead = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;

    const body = await response.text();

    return body.includes(published.id) && body.includes("Winter Classic");
  });

  await page.getByRole("button", { name: "Actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Edit tournament" }).click();

  const editorResponse = await editorRead;

  await page.getByLabel("Tournament name").fill("Protected edit");

  await page.getByRole("button", { name: "Review changes" }).click();

  const dialog = page.getByRole("alertdialog");

  await expect(dialog).toBeVisible();

  const update = waitForServerFunction(
    page,
    "POST",
    (original) => original.postData()?.includes("Protected edit") === true,
  );

  await dialog
    .getByRole("button", { name: "Apply tournament changes" })
    .click();

  const updateResponse = await update;

  expect(updateResponse.ok()).toBe(true);

  await expect(
    page.getByRole("heading", { name: "Protected edit" }),
  ).toBeVisible();

  for (const original of [editorResponse.request(), updateResponse.request()]) {
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    const forbidden = await replayServerFunction(directorRequest, original);

    expect(forbidden.status()).toBe(403);
  }

  const [stored] = await database.select().from(tournaments);

  expect(stored.name).toBe("Protected edit");
  expect(stored.version).toBe(published.version + 1);
  expect(await database.select().from(tournamentHistory)).toHaveLength(2);
});
