import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { rulesets, tournaments } from "#/db/schema";
import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";
import {
  createPublishedTournament,
  createTournamentRuleset,
} from "./tournament-helpers";

test("shows an empty tournament listing without unnecessary sections", async ({
  page,
  createAccount,
}) => {
  const account = await createAccount({ role: "admin" });

  await authenticate(page, account);
  await page.goto("/tournaments");

  await expect(
    page.getByRole("heading", { name: "Tournaments", exact: true }),
  ).toBeVisible();

  await expect(page.getByText("No upcoming tournaments")).toBeVisible();

  for (const name of ["Scheduled", "Postponed", "Drafts"]) {
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  }

  await expect(page.getByText(/Cancelled tournaments/)).toHaveCount(0);
});

test("opens the tournament listing through mobile navigation", async ({
  page,
  createAccount,
}) => {
  const player = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Mobile",
      lastName: "Player",
    },
  });

  await authenticate(page, player);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  await page.getByRole("button", { name: "Open navigation" }).click();

  const navigation = page.getByRole("navigation", {
    name: "Main navigation",
  });

  await navigation.getByRole("link", { name: "Tournaments" }).click();

  await expect(page).toHaveURL(/\/tournaments\/?$/);

  await expect(
    page.getByRole("heading", { name: "Tournaments", exact: true }),
  ).toBeVisible();

  await expect(navigation).toBeHidden();
});

test("groups tournaments by status and orders each section", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const ruleset = await createTournamentRuleset(database);

  await database.insert(tournaments).values([
    {
      name: "Later game",
      status: "scheduled",
      scheduledAt: new Date("2099-03-21T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Earlier game",
      status: "scheduled",
      scheduledAt: new Date("2099-01-17T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Older postponement",
      status: "postponed",
      scheduledAt: new Date("2098-11-01T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Recent postponement",
      status: "postponed",
      scheduledAt: new Date("2098-12-01T02:00:00Z"),
      rulesetId: ruleset.id,
    },
    {
      name: "Undated draft",
      status: "draft",
    },
    {
      name: "Dated draft",
      status: "draft",
      scheduledAt: new Date("2099-05-01T02:00:00Z"),
    },
  ]);

  await authenticate(page, administrator);
  await page.goto("/tournaments");

  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Scheduled",
    "Postponed",
    "Drafts",
  ]);

  const scheduled = page.getByRole("region", { name: "Scheduled" });
  const postponed = page.getByRole("region", { name: "Postponed" });
  const drafts = page.getByRole("region", { name: "Drafts" });

  await expect(scheduled.getByRole("link")).toHaveText([
    /Earlier game/,
    /Later game/,
  ]);

  await expect(postponed.getByRole("link")).toHaveText([
    /Recent postponement/,
    /Older postponement/,
  ]);

  await expect(drafts.getByRole("link")).toHaveText([
    /Dated draft/,
    /Undated draft/,
  ]);

  await expect(
    scheduled.getByRole("link", { name: /Earlier game/ }),
  ).toContainText("$50");

  await expect(
    drafts.getByRole("link", { name: /Undated draft/ }),
  ).toContainText("Date not set");

  await expect(page.getByText(/Cancelled tournaments/)).toHaveCount(0);
});

test("allows administrators to inspect incomplete drafts", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const [draft] = await database
    .insert(tournaments)
    .values({
      name: "Private tournament",
    })
    .returning();

  await authenticate(page, administrator);
  await page.goto("/tournaments");

  await page.getByRole("link", { name: /Private tournament/ }).click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${draft.id}/?$`));

  await expect(
    page.getByRole("heading", { name: "Private tournament" }),
  ).toBeVisible();

  await expect(
    page.getByText("This draft is visible only to administrators."),
  ).toBeVisible();

  await expect(page.getByText("Date not set")).toBeVisible();
  await expect(page.getByText("No ruleset assigned.")).toBeVisible();
  await expect(page.getByText(/Change history/)).toHaveCount(0);
});

test("hides private drafts from players and protects direct navigation", async ({
  page,
  database,
  createAccount,
}) => {
  const player = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Regular",
      lastName: "Player",
    },
  });

  const [draft] = await database
    .insert(tournaments)
    .values({
      name: "Confidential tournament",
    })
    .returning();

  await authenticate(page, player);
  await page.goto("/tournaments");

  await expect(page.getByText("Confidential tournament")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Drafts" })).toHaveCount(0);

  await expect(page.getByText("No upcoming tournaments")).toBeVisible();

  // An inaccessible draft must behave like a missing tournament.
  for (const id of [draft.id, randomUUID(), "invalid"]) {
    await page.goto(`/tournaments/${id}`);

    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();

    await expect(page.getByText("Confidential tournament")).toHaveCount(0);
  }
});

test("displays standalone tournament rules without season settings", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const player = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Regular",
      lastName: "Player",
    },
  });

  const ruleset = await createTournamentRuleset(database);

  const tournament = await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
    description: "Please arrive fifteen minutes early.",
  });

  await authenticate(page, player);
  await page.goto("/tournaments");

  const link = page.getByRole("link", { name: /Winter Classic/ });

  await expect(link).toContainText("$50");
  await expect(link).not.toContainText("Please arrive");

  await link.click();

  await expect(page).toHaveURL(new RegExp(`/tournaments/${tournament.id}/?$`));

  await expect(
    page.getByRole("heading", { name: "Winter Classic" }),
  ).toBeVisible();

  await expect(
    page.getByText("Please arrive fifteen minutes early."),
  ).toBeVisible();

  await expect(page.getByText("Standard tournament rules")).toBeVisible();
  await expect(page.getByText("$50", { exact: true })).toBeVisible();
  await expect(page.getByText("10,000", { exact: true })).toBeVisible();

  await expect(page.getByText("Standard rebuy")).toBeVisible();
  await expect(page.getByText("Royalty Rebuy")).toBeVisible();

  await expect(page.getByText("Counts toward the rebuy limit")).toBeVisible();

  await expect(page.getByText("Exempt from the rebuy limit")).toBeVisible();

  await expect(page.getByText("Extra chips")).toBeVisible();
  await expect(page.getByText("Early arrival")).toBeVisible();
  await expect(page.getByText("12–19")).toBeVisible();
  await expect(page.getByText("20+")).toBeVisible();

  await expect(page.getByText(/VIP contribution/i)).toHaveCount(0);
  await expect(page.getByText(/Season limit/i)).toHaveCount(0);

  await page.getByRole("link", { name: "Back to tournaments" }).click();

  await expect(page).toHaveURL(/\/tournaments\/?$/);
});

test("identifies unnamed tournaments by their scheduled date", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const ruleset = await createTournamentRuleset(database);

  await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
    name: null,
  });

  await authenticate(page, administrator);
  await page.goto("/tournaments");

  const link = page.getByRole("link", { name: /Jan 16, 2099/ });

  await expect(link).toBeVisible();
  await expect(link).not.toContainText("Unnamed tournament");

  await link.click();

  await expect(
    page.getByRole("heading", { level: 1, name: /Jan 16, 2099/ }),
  ).toBeVisible();
});

test("collapses cancelled tournaments and preserves their historical buy-in", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const ruleset = await createTournamentRuleset(database);

  const tournament = await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
    name: "Cancelled Classic",
  });

  const { transitionTournament } = await import(
    "#/features/tournaments/lifecycle.server"
  );

  const result = await transitionTournament(
    {
      id: tournament.id,
      version: tournament.version,
      action: "cancel",
      reason: "Venue unavailable",
    },
    administrator.id,
  );

  expect(result.status).toBe("transitioned");

  // A later ruleset edit must not change historical tournament details.
  await database
    .update(rulesets)
    .set({ buyInAmount: 75 })
    .where(eq(rulesets.id, ruleset.id));

  await authenticate(page, administrator);
  await page.goto("/tournaments");

  await expect(page.getByText("No upcoming tournaments")).toBeVisible();

  const summary = page.getByText("Cancelled tournaments (1)", {
    exact: true,
  });

  const cancelled = page.getByText("Cancelled Classic", { exact: true });

  await expect(summary).toBeVisible();
  await expect(cancelled).toBeHidden();

  // The collapsed section must also be operable by keyboard.
  await summary.focus();
  await page.keyboard.press("Enter");

  await expect(cancelled).toBeVisible();

  const link = page.getByRole("link", { name: /Cancelled Classic/ });

  await expect(link).toContainText("$50");
  await expect(link).not.toContainText("$75");

  await link.click();

  await expect(
    page.getByText(/This tournament has been cancelled/),
  ).toBeVisible();

  await expect(page.getByText("$50", { exact: true })).toBeVisible();
  await expect(page.getByText("$75", { exact: true })).toHaveCount(0);

  await page.getByText(/Change history/).click();

  await expect(page.getByText("Venue unavailable")).toBeVisible();
});

test("shows players the previous and current values in change history", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const player = await createAccount({
    role: "user",
    linkedPlayer: {
      firstName: "Regular",
      lastName: "Player",
    },
  });

  const ruleset = await createTournamentRuleset(database);

  const tournament = await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
    name: "Original tournament name",
  });

  const { updateTournament } = await import(
    "#/features/tournaments/service.server"
  );

  const result = await updateTournament(
    {
      id: tournament.id,
      version: tournament.version,
      name: "Updated tournament name",
      description: tournament.description,
      scheduledAt: tournament.scheduledAt,
      rulesetId: ruleset.id,
      reason: "Corrected the tournament name",
      confirmation: {
        rulesetId: ruleset.id,
        rulesetVersion: 1,
        inPast: false,
        sameDay: false,
      },
    },
    administrator.id,
  );

  expect(result.status).toBe("updated");

  await authenticate(page, player);
  await page.goto(`/tournaments/${tournament.id}`);

  await expect(
    page.getByRole("heading", { name: "Updated tournament name" }),
  ).toBeVisible();

  const summary = page.getByText("Change history (2)", { exact: true });

  await expect(summary).toBeVisible();

  await expect(page.getByText("Corrected the tournament name")).toBeHidden();

  await summary.click();

  await expect(page.getByText("Corrected the tournament name")).toBeVisible();

  await expect(page.getByText("Original tournament name")).toBeVisible();

  await expect(page.getByText("Previous", { exact: true })).toBeVisible();
  await expect(page.getByText("New", { exact: true })).toBeVisible();

  await expect(
    page.getByRole("heading", { level: 3, name: /^Tournament / }),
  ).toHaveText(["Tournament updated", "Tournament published"]);
});

test("requires authentication for tournament listing and detail requests", async ({
  page,
  request,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });
  const ruleset = await createTournamentRuleset(database);

  await createPublishedTournament(database, {
    actorId: administrator.id,
    rulesetId: ruleset.id,
    name: "ReadTarget",
    description: "PrivateDetailDescription",
  });

  await authenticate(page, administrator);
  await page.goto("/");

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  const listing = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;

    const body = await response.text();

    return (
      body.includes("ReadTarget") && !body.includes("PrivateDetailDescription")
    );
  });

  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Tournaments" })
    .click();

  const listingResponse = await listing;

  const detail = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;

    return (await response.text()).includes("PrivateDetailDescription");
  });

  await page.getByRole("link", { name: /ReadTarget/ }).click();

  const detailResponse = await detail;

  await expect(page.getByRole("heading", { name: "ReadTarget" })).toBeVisible();

  for (const original of [
    listingResponse.request(),
    detailResponse.request(),
  ]) {
    const response = await replayServerFunction(request, original);

    expect(response.status()).toBe(401);
    expect(await response.text()).not.toContain("ReadTarget");
  }
});
