import { expect, test } from "@playwright/test";

const MAILPIT_API = process.env.MAILPIT_API_URL ?? "http://localhost:8025";

async function fetchOtp(email: string, afterIso: string): Promise<string> {
  const afterTs = new Date(afterIso).getTime();
  for (let attempt = 0; attempt < 25; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const res = await fetch(`${MAILPIT_API}/api/v1/messages?limit=15`);
    if (!res.ok) continue;
    const data = (await res.json()) as {
      messages?: Array<{ Created?: string; Subject?: string; To?: Array<{ Address?: string }> }>;
    };
    const match = (data.messages ?? []).find((msg) => {
      const createdTs = msg.Created ? new Date(msg.Created).getTime() : 0;
      return (
        msg.To?.some((t) => t.Address === email) &&
        createdTs >= afterTs - 2000 &&
        typeof msg.Subject === "string" &&
        msg.Subject.includes("Kart verification OTP")
      );
    });
    const code = match?.Subject?.match(/\b(\d{6})\b/)?.[1];
    if (code) return code;
  }
  throw new Error(`Timed out waiting for OTP email for ${email}`);
}

test("Passkey WebAuthn biometric registration and passwordless login", async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
    },
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Login", exact: true }).click();

  const startIso = new Date().toISOString();
  await page.getByPlaceholder("you@example.com").fill("customer@kart.local");
  await page.getByRole("button", { name: "Request OTP", exact: true }).click();

  const otp = await fetchOtp("customer@kart.local", startIso);
  await page.getByPlaceholder("123456").fill(otp);
  await page.getByRole("button", { name: "Verify & Login", exact: true }).click();
  await expect(page.locator("header").getByText(/Aarav Sharma|customer/i)).toBeVisible();

  await page.goto("/account");
  await expect(page.getByText(/Active Devices/i)).toBeVisible();

  const keyName = `Playwright Biometric ${Date.now()}`;
  await page.getByPlaceholder("Device nickname").fill(keyName);
  await page.getByRole("button", { name: /\+ Add Passkey/i }).click();
  await expect(page.getByText(keyName, { exact: true })).toBeVisible();

  // Logout and re-login purely via WebAuthn Passkey
  await page
    .locator("header")
    .getByRole("button", { name: /Aarav Sharma|customer/i })
    .click();
  await page.getByRole("button", { name: /Logout/i }).click();
  await expect(page.getByRole("button", { name: "Login", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Login", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill("customer@kart.local");
  await page.getByRole("button", { name: /Sign in with Passkey/i }).click();

  await expect(page.locator("header").getByText(/Aarav Sharma|customer/i)).toBeVisible();
});
