import { expect, test } from "@playwright/test";

const MAILPIT_API = process.env.MAILPIT_API_URL ?? "http://localhost:8025";

async function fetchLatestOtpFromMailpit(email: string, afterIso: string): Promise<string> {
  const afterTs = new Date(afterIso).getTime();

  for (let attempt = 0; attempt < 25; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const res = await fetch(`${MAILPIT_API}/api/v1/messages?limit=15`);
    if (!res.ok) continue;
    const data = (await res.json()) as {
      messages?: Array<{
        Created?: string;
        Subject?: string;
        To?: Array<{ Address?: string }>;
      }>;
    };

    const match = (data.messages ?? []).find((msg) => {
      const createdTs = msg.Created ? new Date(msg.Created).getTime() : 0;
      const toMatch = msg.To?.some((t) => t.Address === email);
      return (
        toMatch &&
        createdTs >= afterTs - 2000 &&
        typeof msg.Subject === "string" &&
        msg.Subject.includes("Kart verification OTP")
      );
    });

    const otpMatch = match?.Subject?.match(/\b(\d{6})\b/);
    if (otpMatch?.[1]) {
      return otpMatch[1];
    }
  }

  throw new Error(`Timed out waiting for OTP email in Mailpit for ${email}`);
}

test("full customer purchase journey: Search -> PDP -> Pincode -> Cart -> OTP Login -> Checkout -> Cancel", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("Kart").first()).toBeVisible();

  // 1. Search from header
  const searchInput = page.getByPlaceholder("Search for products, brands and more").first();
  await searchInput.fill("iPhone");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/\/search\?q=iPhone/i);

  // 2. Open first Product Detail Page
  const firstProductLink = page.locator("a[href^='/p/']").first();
  await expect(firstProductLink).toBeVisible();
  await firstProductLink.click();
  await expect(page).toHaveURL(/\/p\//);

  // 3. Check pincode serviceability
  const pinInput = page.getByPlaceholder("Enter Delivery Pincode");
  await pinInput.fill("560001");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByText(/Delivery by/i)).toBeVisible();

  // 4. Buy Now -> /cart -> Place Order -> /checkout
  await page.getByRole("button", { name: /Buy Now/i }).click();
  await expect(page).toHaveURL(/\/cart/);

  await page.getByRole("link", { name: /Place Order/i }).click();
  await expect(page).toHaveURL(/\/checkout/);

  // 5. OTP Login via Mailpit
  const requestStartIso = new Date().toISOString();
  await page.getByRole("button", { name: /Continue with OTP Login/i }).click();
  await page.getByPlaceholder("you@example.com").fill("customer@kart.local");
  await page.getByRole("button", { name: "Request OTP", exact: true }).click();

  const otp = await fetchLatestOtpFromMailpit("customer@kart.local", requestStartIso);
  await page.getByPlaceholder("123456").fill(otp);
  await page.getByRole("button", { name: "Verify & Login", exact: true }).click();

  // 6. Complete 4-step Checkout (COD)
  await page.getByRole("button", { name: "Deliver Here", exact: true }).click();
  await page.getByRole("button", { name: "Continue to Payment", exact: true }).click();

  await page.getByText("Cash on Delivery", { exact: true }).click();
  await page.getByRole("button", { name: "Confirm Order", exact: true }).click();

  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+/i);
  await expect(page.getByText("Order Confirmed", { exact: true })).toBeVisible();

  // 7. Cancel the E2E test order so inventory remains unchanged
  await page.getByRole("button", { name: /Cancel Order/i }).click();
  await expect(page.getByText(/This order was cancelled/i)).toBeVisible();
});
