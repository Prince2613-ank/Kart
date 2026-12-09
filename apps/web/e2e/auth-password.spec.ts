import { expect, test } from "@playwright/test";

test("Email + Password sign-up, account password update, logout, and password login", async ({
  page,
}) => {
  const uniqueEmail = `e2e.pwd.${Date.now()}@kart.local`;

  await page.goto("/");
  await page.getByRole("button", { name: "Login", exact: true }).click();

  // 1. Register new account with Email + Password
  await page.getByRole("button", { name: "Sign Up", exact: true }).click();
  await page.getByPlaceholder("Aarav Sharma").fill("Priya Verma");
  await page.getByPlaceholder("you@example.com").fill(uniqueEmail);
  await page.getByPlaceholder("Create a strong password").fill("KartPass#123");
  await page.getByRole("button", { name: "Create Account", exact: true }).click();

  await expect(page.locator("header").getByText("Priya Verma")).toBeVisible();

  // 2. Navigate to /account and update password
  await page.goto("/account");
  await expect(page.getByText(/Password & Security/i)).toBeVisible();
  await expect(page.getByText("Password Set")).toBeVisible();

  await page.getByPlaceholder("Current password").fill("KartPass#123");
  await page.getByPlaceholder("New password (min 8 chars)").fill("KartPass#999");
  await page.getByRole("button", { name: "Update", exact: true }).click();
  await expect(page.getByText("Password updated successfully")).toBeVisible();

  // 3. Logout and sign back in via Password tab using updated password
  await page
    .locator("header")
    .getByRole("button", { name: /Priya Verma/i })
    .click();
  await page.getByRole("button", { name: /Logout/i }).click();
  await expect(page.getByRole("button", { name: "Login", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.getByRole("button", { name: "Password", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill(uniqueEmail);
  await page.getByPlaceholder("Enter your password").fill("KartPass#999");
  await page.getByRole("button", { name: "Sign in with Password", exact: true }).click();

  await expect(page.locator("header").getByText("Priya Verma")).toBeVisible();
});
