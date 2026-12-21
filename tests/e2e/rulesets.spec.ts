import { randomUUID } from "node:crypto";
import { authenticate, expect, test } from "./fixtures";

test.beforeEach(async ({ page, createAccount }) => {
  const account = await createAccount({ role: "admin" });

  await authenticate(page, account);
});

test("shows the not found page for invalid and missing rulesets", async ({
  page,
}) => {
  const notFound = page.getByRole("heading", { name: "Page not found" });

  await page.goto("/rulesets/invalid");
  await expect(notFound).toBeVisible();

  await page.goto(`/rulesets/${randomUUID()}`);
  await expect(notFound).toBeVisible();
});
