import { eq } from "drizzle-orm";
import { players } from "#/db/schema";
import { authenticate, expect, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const identity of ["anonymous", "unlinked user", "linked user"] as const) {
  test(`rejects player mutations from ${identity}`, async ({
    page,
    request,
    requestFor,
    database,
    createAccountWithoutPassword,
  }) => {
    const administrator = await createAccountWithoutPassword({ role: "admin" });

    await authenticate(page, administrator);

    // Capture an authorized creation request.
    await page.goto("/players/new");

    await page.getByLabel("First Name").fill("John");
    await page.getByLabel("Last Name").fill("Smith");

    const creation = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes("John") === true,
    );

    await page.getByRole("button", { name: "Create player" }).click();

    const createResponse = await creation;

    expect(createResponse.ok()).toBe(true);
    await expect(page).toHaveURL(/\/players\/?$/);

    // Capture an authorized update request.
    await page.getByRole("link", { name: /John Smith/ }).click();
    await page.getByRole("link", { name: "Edit player" }).click();

    await page.getByLabel("First Name").fill("Jonathan");

    const update = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes("Jonathan") === true,
    );

    await page.getByRole("button", { name: "Save changes" }).click();

    const updateResponse = await update;

    expect(updateResponse.ok()).toBe(true);

    await expect(
      page.getByRole("heading", { name: "Jonathan Smith" }),
    ).toBeVisible();

    // Restore the original name so an unauthorized update is detectable.
    await database
      .update(players)
      .set({ firstName: "John" })
      .where(eq(players.firstName, "Jonathan"));

    // Keep the anonymous request context separate from authenticated users.
    let requester = request;

    if (identity !== "anonymous") {
      const account = await createAccountWithoutPassword({
        role: "user",
        linkedPlayer:
          identity === "linked user"
            ? { firstName: "Linked", lastName: "Player" }
            : undefined,
      });

      requester = await requestFor(account);
    }

    const expectedStatus = identity === "anonymous" ? 401 : 403;

    const before = await database.select().from(players).orderBy(players.id);

    // Replay the mutations without administrator privileges.
    for (const original of [
      createResponse.request(),
      updateResponse.request(),
    ]) {
      const response = await replayServerFunction(requester, original);

      expect(response.status()).toBe(expectedStatus);
    }

    expect(await database.select().from(players).orderBy(players.id)).toEqual(
      before,
    );
  });
}

for (const [role, allowed] of [
  ["admin", true],
  ["tournamentDirector", false],
  ["scorekeeper", false],
] as const) {
  test(`enforces player update permissions for ${role}`, async ({
    page,
    requestFor,
    database,
    createAccountWithoutPassword,
  }) => {
    const administrator = await createAccountWithoutPassword({ role: "admin" });

    const account = await createAccountWithoutPassword({
      role,
      linkedPlayer: { firstName: "Test", lastName: "Player" },
    });

    const [player] = await database
      .insert(players)
      .values({ firstName: "John", lastName: "Smith" })
      .returning();

    await authenticate(page, administrator);
    await page.goto(`/players/${player.id}/edit`);

    await page.getByLabel("First Name").fill("Jonathan");

    const update = waitForServerFunction(
      page,
      "POST",
      (request) => request.postData()?.includes("Jonathan") === true,
    );

    await page.getByRole("button", { name: "Save changes" }).click();

    const original = await update;

    expect(original.ok()).toBe(true);

    // Restore the original name before replaying the request.
    await database
      .update(players)
      .set({ firstName: "John" })
      .where(eq(players.id, player.id));

    const request = await requestFor(account);

    const response = await replayServerFunction(request, original.request());

    expect(response.status()).toBe(allowed ? 200 : 403);

    const [storedPlayer] = await database
      .select()
      .from(players)
      .where(eq(players.id, player.id));

    expect(storedPlayer.firstName).toBe(allowed ? "Jonathan" : "John");
  });
}

test("requires authentication for player reads", async ({
  page,
  request,
  createAccountWithoutPassword,
  seedPlayers,
}) => {
  const account = await createAccountWithoutPassword({
    role: "user",
    linkedPlayer: {
      firstName: "Linked",
      lastName: "Player",
    },
  });

  await seedPlayers([
    { firstName: "RosterTarget", lastName: "Player" },
    { firstName: "RosterOther", lastName: "Player" },
  ]);

  await authenticate(page, account);
  await page.goto("/");

  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeEnabled();

  // Capture a roster read, distinguishing it from session requests.
  const roster = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;

    const body = await response.text();

    return body.includes("RosterTarget") && body.includes("RosterOther");
  });

  await page.getByRole("link", { name: "View players" }).click();

  const rosterResponse = await roster;

  // Capture an individual player read rather than another roster read.
  const detail = waitForServerFunction(page, "GET", async (_, response) => {
    if (!response.ok()) return false;

    const body = await response.text();

    return body.includes("RosterTarget") && !body.includes("RosterOther");
  });

  await page.getByRole("link", { name: /RosterTarget Player/ }).click();

  const detailResponse = await detail;

  await expect(
    page.getByRole("heading", { name: "RosterTarget Player" }),
  ).toBeVisible();

  const reads = [rosterResponse.request(), detailResponse.request()];

  // Anonymous requests.
  for (const original of reads) {
    const response = await replayServerFunction(request, original);

    expect(response.status()).toBe(401);
    expect(await response.text()).not.toContain("RosterTarget");
  }
});

test("rejects cross-origin player mutations", async ({
  page,
  database,
  createAccountWithoutPassword,
}) => {
  const administrator = await createAccountWithoutPassword({ role: "admin" });

  await authenticate(page, administrator);
  await page.goto("/players/new");

  await page.getByLabel("First Name").fill("John");
  await page.getByLabel("Last Name").fill("Smith");

  // Establish a valid same-origin mutation.
  const creation = waitForServerFunction(
    page,
    "POST",
    (request) => request.postData()?.includes("John") === true,
  );

  await page.getByRole("button", { name: "Create player" }).click();

  const createResponse = await creation;

  expect(createResponse.ok()).toBe(true);
  await expect(page).toHaveURL(/\/players\/?$/);

  const before = await database.select().from(players).orderBy(players.id);

  // Retain administrator credentials but supply an untrusted origin.
  const response = await replayServerFunction(
    page.request,
    createResponse.request(),
    "https://untrusted.example.test",
  );

  expect(response.status()).toBe(403);

  expect(await database.select().from(players).orderBy(players.id)).toEqual(
    before,
  );
});
