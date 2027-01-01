import { eq } from "drizzle-orm";
import { rulesets, tournamentHistory, tournaments } from "#/db/schema";
import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";
import { createTournamentRuleset } from "./tournament-helpers";

test.describe("tournament creation", () => {
  test.beforeEach(async ({ page, createAccount }) => {
    const administrator = await createAccount({ role: "admin" });

    await authenticate(page, administrator);
  });

  test("creates a completely empty private draft", async ({
    page,
    database,
  }) => {
    await page.goto("/tournaments");

    await page.getByRole("link", { name: "Create tournament" }).click();

    await expect(page).toHaveURL(/\/tournaments\/new\/?$/);

    await expect(
      page.getByRole("heading", { name: "Create tournament" }),
    ).toBeVisible();

    await expect(page.getByLabel("Tournament name")).toHaveValue("");
    await expect(page.getByLabel("Description")).toHaveValue("");
    await expect(page.getByLabel("Date", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Start time")).toHaveValue("");
    await expect(page.getByRole("combobox", { name: "Ruleset" })).toHaveValue(
      "",
    );

    await expect(
      page.getByText(/No eligible rulesets are available/),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(
      page.getByRole("heading", { name: "Unnamed tournament" }),
    ).toBeVisible();

    await expect(
      page.getByText("This draft is visible only to administrators."),
    ).toBeVisible();

    await expect(page.getByText("No ruleset assigned.")).toBeVisible();

    const drafts = await database.select().from(tournaments);

    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      name: null,
      description: null,
      scheduledAt: null,
      rulesetId: null,
      status: "draft",
      version: 1,
    });

    expect(await database.select().from(tournamentHistory)).toEqual([]);

    await page.getByRole("link", { name: "Back to tournaments" }).click();

    await expect(
      page.getByRole("link", { name: /Unnamed tournament/ }),
    ).toBeVisible();
  });

  test("creates a configured draft after reviewing the standalone rules", async ({
    page,
    database,
  }) => {
    const ruleset = await createTournamentRuleset(database);

    await page.goto("/tournaments/new");

    const selection = page.getByRole("combobox", { name: "Ruleset" });

    // A single eligible ruleset must not be selected automatically.
    await expect(selection).toHaveValue("");

    await page.getByLabel("Tournament name").fill("  Winter Classic  ");
    await page.getByLabel("Description").fill("Doors open at 5 PM.");
    await page.getByLabel("Date", { exact: true }).fill("2099-01-16");
    await page.getByLabel("Start time").fill("18:00");

    await selection.selectOption(ruleset.id);

    await expect(page.getByText("$50", { exact: true }).first()).toBeVisible();

    await expect(
      page.getByText("10,000", { exact: true }).first(),
    ).toBeVisible();

    await expect(
      page.getByText("Player capacity", { exact: true }).first(),
    ).toBeVisible();

    await expect(page.getByText("Standard rebuy")).toBeHidden();

    await page.getByText("View full rules").click();

    await expect(page.getByText("Standard rebuy")).toBeVisible();
    await expect(page.getByText("Royalty Rebuy")).toBeVisible();
    await expect(page.getByText("Early arrival")).toBeVisible();

    await expect(page.getByText(/VIP contribution/i)).toHaveCount(0);
    await expect(page.getByText(/Season limit/i)).toHaveCount(0);

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(
      page.getByRole("heading", { name: "Winter Classic" }),
    ).toBeVisible();

    await expect(page.getByText("Doors open at 5 PM.")).toBeVisible();
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();

    const stored = await database.select().from(tournaments);

    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      name: "Winter Classic",
      description: "Doors open at 5 PM.",
      scheduledAt: new Date("2099-01-17T02:00:00Z"),
      rulesetId: ruleset.id,
      status: "draft",
      version: 1,
    });

    expect(await database.select().from(tournamentHistory)).toEqual([]);
  });

  test("removes the preview when the ruleset selection is cleared", async ({
    page,
    database,
  }) => {
    const ruleset = await createTournamentRuleset(database);

    await page.goto("/tournaments/new");

    const selection = page.getByRole("combobox", { name: "Ruleset" });

    await selection.selectOption(ruleset.id);

    await expect(page.getByText("View full rules")).toBeVisible();

    await selection.selectOption("");

    await expect(page.getByText("View full rules")).toHaveCount(0);

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(page.getByText("No ruleset assigned.")).toBeVisible();

    const [draft] = await database.select().from(tournaments);

    expect(draft.rulesetId).toBeNull();
  });

  test("allows correction of an incomplete schedule without losing other fields", async ({
    page,
    database,
  }) => {
    await page.goto("/tournaments/new");

    const name = page.getByLabel("Tournament name");
    const date = page.getByLabel("Date", { exact: true });
    const time = page.getByLabel("Start time");
    const submit = page.getByRole("button", { name: "Create draft" });

    await name.fill("Friday Night Poker");
    await date.fill("2099-01-16");

    await submit.click();

    await expect(
      page.getByText("Enter a start time or clear the date"),
    ).toBeVisible();

    await expect(time).toBeFocused();
    await expect(name).toHaveValue("Friday Night Poker");
    await expect(date).toHaveValue("2099-01-16");

    expect(await database.select().from(tournaments)).toEqual([]);

    await time.fill("19:30");
    await submit.click();

    await expect(
      page.getByRole("heading", { name: "Friday Night Poker" }),
    ).toBeVisible();

    const [draft] = await database.select().from(tournaments);

    expect(draft.scheduledAt).toEqual(new Date("2099-01-17T03:30:00Z"));
  });

  test("rejects a nonexistent daylight saving time", async ({
    page,
    database,
  }) => {
    await page.goto("/tournaments/new");

    await page.getByLabel("Date", { exact: true }).fill("2027-03-14");
    await page.getByLabel("Start time").fill("02:30");

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(
      page.getByText(/skipped or repeated during a daylight saving change/),
    ).toBeVisible();

    expect(await database.select().from(tournaments)).toEqual([]);
  });

  test("allows cancellation without creating a draft", async ({
    page,
    database,
  }) => {
    await page.goto("/tournaments/new");

    await page.getByLabel("Tournament name").fill("Discarded tournament");

    await page.getByRole("link", { name: "Cancel", exact: true }).click();

    await expect(page).toHaveURL(/\/tournaments\/?$/);

    expect(await database.select().from(tournaments)).toEqual([]);
  });

  test("preserves the draft when a selected ruleset is retired", async ({
    page,
    database,
  }) => {
    const ruleset = await createTournamentRuleset(database);

    await page.goto("/tournaments/new");

    const name = page.getByLabel("Tournament name");
    const selection = page.getByRole("combobox", { name: "Ruleset" });

    await name.fill("Winter Classic");
    await selection.selectOption(ruleset.id);

    // The ruleset becomes unavailable while the administrator is editing.
    await database
      .update(rulesets)
      .set({ retiredAt: new Date() })
      .where(eq(rulesets.id, ruleset.id));

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(
      page.getByText(/The selected ruleset has been retired/),
    ).toBeVisible();

    await expect(name).toHaveValue("Winter Classic");

    expect(await database.select().from(tournaments)).toEqual([]);

    await selection.selectOption("");

    await page.getByRole("button", { name: "Create draft" }).click();

    await expect(
      page.getByRole("heading", { name: "Winter Classic" }),
    ).toBeVisible();

    const [draft] = await database.select().from(tournaments);

    expect(draft.rulesetId).toBeNull();
  });
});

test("prevents tournament directors from creating tournaments", async ({
  page,
  createAccount,
}) => {
  const director = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Tournament",
      lastName: "Director",
    },
  });

  await authenticate(page, director);
  await page.goto("/tournaments");

  await expect(
    page.getByRole("link", { name: "Create tournament" }),
  ).toHaveCount(0);

  await page.goto("/tournaments/new");

  await expect(page).toHaveURL(/\/access-denied\/?$/);
});

test("protects eligible ruleset reads and tournament creation on the server", async ({
  page,
  database,
  createAccount,
  request,
  requestFor,
}) => {
  const administrator = await createAccount({ role: "admin" });

  const director = await createAccount({
    role: "tournamentDirector",
    linkedPlayer: {
      firstName: "Tournament",
      lastName: "Director",
    },
  });

  const directorRequest = await requestFor(director);

  await createTournamentRuleset(database);

  await authenticate(page, administrator);
  await page.goto("/tournaments");

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  const eligibleRulesets = waitForServerFunction(
    page,
    "GET",
    async (_, response) => {
      if (!response.ok()) return false;

      return (await response.text()).includes("Standard tournament rules");
    },
  );

  await page.getByRole("link", { name: "Create tournament" }).click();

  const rulesetResponse = await eligibleRulesets;

  await page.getByLabel("Tournament name").fill("Protected tournament");

  const creation = waitForServerFunction(
    page,
    "POST",
    (original) =>
      original.postData()?.includes("Protected tournament") === true,
  );

  await page.getByRole("button", { name: "Create draft" }).click();

  const creationResponse = await creation;

  expect(creationResponse.ok()).toBe(true);

  await expect(
    page.getByRole("heading", { name: "Protected tournament" }),
  ).toBeVisible();

  // Replay legitimate application requests without the administrator's
  // session to verify authorization independently of the route guard.
  for (const original of [
    rulesetResponse.request(),
    creationResponse.request(),
  ]) {
    const anonymous = await replayServerFunction(request, original);

    expect(anonymous.status()).toBe(401);

    const forbidden = await replayServerFunction(directorRequest, original);

    expect(forbidden.status()).toBe(403);
  }

  // Neither unauthorized request may create an additional tournament.
  expect(await database.select().from(tournaments)).toHaveLength(1);
});
