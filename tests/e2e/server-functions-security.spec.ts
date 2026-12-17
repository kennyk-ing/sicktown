import { eq } from "drizzle-orm";
import { user } from "#/db/auth-schema";
import { players } from "#/db/schema";
import { expect, signIn, signInRequest, test } from "./fixtures";
import {
  replayServerFunction,
  waitForServerFunction,
} from "./server-functions";

for (const identity of ["anonymous", "unlinked user", "linked user"] as const) {
  test(`rejects player mutations from ${identity}`, async ({
    page,
    request,
    database,
    createAccount,
  }) => {
    const administrator = await createAccount({ role: "admin" });

    await signIn(page, administrator);

    // Capture an authorized creation request.
    await page.goto("/players/new");

    const email = "john@example.test";

    await page.getByLabel("First Name").fill("John");
    await page.getByLabel("Last Name").fill("Smith");
    await page.getByLabel("Email address").fill(email);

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

    // Remove the provisioned account so an email conflict
    // cannot conceal a missing authorization check.
    const [createdAccount] = await database
      .select()
      .from(user)
      .where(eq(user.email, email));

    if (!createdAccount) {
      throw new Error("Expected provisioned account to exist");
    }

    await database
      .update(players)
      .set({ firstName: "John", userId: null })
      .where(eq(players.userId, createdAccount.id));

    await database.delete(user).where(eq(user.id, createdAccount.id));

    // Establish an independent requester identity.
    if (identity !== "anonymous") {
      const account = await createAccount({
        role: "user",
        linkedPlayer:
          identity === "linked user"
            ? { firstName: "Linked", lastName: "Player" }
            : undefined,
      });

      await signInRequest(request, account);
    }

    const expectedStatus = identity === "anonymous" ? 401 : 403;

    const before = await database.select().from(players).orderBy(players.id);

    const usersBefore = await database.select().from(user).orderBy(user.id);

    // Replay the mutations without administrator privileges.
    for (const original of [
      createResponse.request(),
      updateResponse.request(),
    ]) {
      const response = await replayServerFunction(request, original);

      expect(response.status()).toBe(expectedStatus);
    }

    expect(await database.select().from(players).orderBy(players.id)).toEqual(
      before,
    );

    expect(await database.select().from(user).orderBy(user.id)).toEqual(
      usersBefore,
    );
  });
}

for (const [role, allowed] of [
  ["leagueAdmin", true],
  ["tournamentDirector", false],
  ["scorekeeper", false],
] as const) {
  test(`enforces player update permissions for ${role}`, async ({
    page,
    request,
    database,
    createAccount,
  }) => {
    const administrator = await createAccount({ role: "admin" });

    const account = await createAccount({
      role,
      linkedPlayer: { firstName: "Test", lastName: "Player" },
    });

    const [player] = await database
      .insert(players)
      .values({ firstName: "John", lastName: "Smith" })
      .returning();

    await signIn(page, administrator);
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

    await signInRequest(request, account);

    const response = await replayServerFunction(request, original.request());

    expect(response.status()).toBe(allowed ? 200 : 403);

    const [storedPlayer] = await database
      .select()
      .from(players)
      .where(eq(players.id, player.id));

    expect(storedPlayer.firstName).toBe(allowed ? "Jonathan" : "John");
  });
}

test("enforces league access on player reads", async ({
  page,
  request,
  database,
  createAccount,
  seedPlayers,
}) => {
  const account = await createAccount({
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

  await signIn(page, account);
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

  // Authenticated requests without a player association.
  const unlinkedAccount = await createAccount({ role: "user" });

  await signInRequest(request, unlinkedAccount);

  for (const original of reads) {
    const response = await replayServerFunction(request, original);

    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain("RosterTarget");
  }

  // Revoke league access without terminating the existing session.
  await database
    .update(players)
    .set({ userId: null })
    .where(eq(players.userId, account.id));

  const session = await page.request.get("/api/auth/get-session");

  await expect(session).toBeOK();

  expect(await session.json()).toMatchObject({
    user: { id: account.id },
  });

  for (const original of reads) {
    const response = await replayServerFunction(page.request, original);

    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain("RosterTarget");
  }

  await page.reload();

  await expect(page).toHaveURL(/\/access-denied$/);
});

test("rejects cross-origin player mutations", async ({
  page,
  database,
  createAccount,
}) => {
  const administrator = await createAccount({ role: "admin" });

  await signIn(page, administrator);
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
