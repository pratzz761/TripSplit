import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test("signed-out visitor opens public home and demo without credentials", async ({ page }) => {
  await mkdir("docs/screenshots", { recursive: true });
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /plan together/i })).toBeVisible();
  if (test.info().project.name === "desktop") await page.screenshot({ path: "docs/screenshots/public-home-desktop.png", fullPage: true, animations: "disabled" });

  await page.goto("/demo");
  await expect(page.getByText("DEMO · READ ONLY")).toBeVisible();
  await expect(page.getByText(/none of these entries belong to a signed-in member/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rajasthan Trip" })).toBeVisible();
  await expect(page.getByText(/mode pending/i)).toHaveCount(0);
  const screenshot = test.info().project.name === "mobile" ? "docs/screenshots/rajasthan-demo-mobile.png" : "docs/screenshots/rajasthan-demo-desktop.png";
  await page.screenshot({ path: screenshot, fullPage: true, animations: "disabled" });
});

test("Create Trip preserves its auth destination; unavailable invite validation does not force login", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /create a trip/i }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Ftrips%2Fnew$/);

  await page.goto("/join");
  await page.getByLabel("Code").fill("Rajasthan-Code_42");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole("alert")).toContainText(/Supabase is not configured/i);
  await expect(page.getByRole("heading", { name: "Bring your invite." })).toBeVisible();
});

test("private routes require sign-in and reject an external return path", async ({ page }) => {
  await page.goto("/trips/123e4567-e89b-42d3-a456-426614174000/route");
  await expect(page).toHaveURL(/\/login\?next=%2Ftrips%2F123e4567-e89b-42d3-a456-426614174000%2Froute$/);

  await page.goto("/login?next=https%3A%2F%2Fevil.example");
  await expect(page).toHaveURL(/\/login\?next=https%3A%2F%2Fevil.example$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.locator("a[href^='https://evil.example']")).toHaveCount(0);
});

test("mobile layout has no horizontal overflow and navigation closes on Escape", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Mobile-only check");
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("dialog", { name: "Mobile navigation" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Mobile navigation" })).toHaveCount(0);
});
