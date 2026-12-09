import assert from "node:assert/strict";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { SignJWT } from "jose";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import {
  addresses,
  cartItems,
  carts,
  inventory,
  orders,
  productVariants,
  users,
} from "../db/schema/index.js";
import { computeWebhookSignature } from "../modules/payments/payments.service.js";
import { buildServer } from "../server.js";

const accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

async function signTestJwt(userId: string, email: string) {
  return new SignJWT({ email, role: "CUSTOMER" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(accessKey);
}

async function main() {
  const app = await buildServer();
  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];

  const targetVariant = await db.query.productVariants.findFirst({
    where: eq(productVariants.sku, "NTH2A-WHT-256"),
  });
  assert(targetVariant, "Seeded variant NTH2A-WHT-256 must exist");

  // Ensure starting stock = 1, reserved = 0
  await db
    .update(inventory)
    .set({ availableQty: 1, reservedQty: 0 })
    .where(eq(inventory.variantId, targetVariant.id));

  try {
    // 1. Prepare 10 independent shoppers each with NTH2A-WHT-256 in their cart
    const shoppers: Array<{ userId: string; token: string; addressId: string }> = [];
    for (let i = 0; i < 10; i++) {
      const email = `race-${i}-${Date.now()}@kart.local`;
      const [u] = await db
        .insert(users)
        .values({ email, name: `Racer ${i}`, role: "CUSTOMER" })
        .returning();
      createdUserIds.push(u!.id);

      const [addr] = await db
        .insert(addresses)
        .values({
          userId: u!.id,
          fullName: `Racer ${i}`,
          phone: `+91980000000${i}`,
          pincode: "560001",
          line1: "100 Test Street",
          city: "Bengaluru",
          state: "Karnataka",
          addressType: "HOME",
          isDefault: true,
        })
        .returning();

      const [cart] = await db.insert(carts).values({ userId: u!.id }).returning();
      await db.insert(cartItems).values({
        cartId: cart!.id,
        variantId: targetVariant.id,
        quantity: 1,
        savedForLater: false,
      });

      const token = await signTestJwt(u!.id, email);
      shoppers.push({ userId: u!.id, token, addressId: addr!.id });
    }

    // 2. Fire 10 simultaneous checkout requests!
    const keys = shoppers.map(() => `race-key-${crypto.randomUUID()}`);
    const results = await Promise.all(
      shoppers.map((s, idx) =>
        app.inject({
          method: "POST",
          url: "/api/v1/checkout",
          headers: {
            authorization: `Bearer ${s.token}`,
            "idempotency-key": keys[idx]!,
          },
          payload: {
            addressId: s.addressId,
            paymentMethod: "MOCK_UPI",
          },
        })
      )
    );

    const successes = results.filter((r) => r.statusCode === 201);
    const conflicts = results.filter((r) => r.statusCode === 409);

    console.info(
      `[test:concurrency] 10 parallel checkouts -> 201 Created: ${successes.length}, 409 Conflict: ${conflicts.length}`
    );
    assert.equal(successes.length, 1, "Exactly 1 checkout must win stock=1");
    assert.equal(conflicts.length, 9, "Exactly 9 checkouts must get 409 Conflict");

    const winnerIdx = results.findIndex((r) => r.statusCode === 201);
    const winnerBody = JSON.parse(successes[0]!.body) as {
      orderId: string;
      paymentId: string;
      orderNumber: string;
      totalPaise: number;
    };
    createdOrderIds.push(winnerBody.orderId);

    const invAfterLock = await db.query.inventory.findFirst({
      where: eq(inventory.variantId, targetVariant.id),
    });
    assert.equal(invAfterLock?.availableQty, 0);
    assert.equal(invAfterLock?.reservedQty, 1);

    // 3. Idempotency-Key Replay Test
    const replayRes = await app.inject({
      method: "POST",
      url: "/api/v1/checkout",
      headers: {
        authorization: `Bearer ${shoppers[winnerIdx]!.token}`,
        "idempotency-key": keys[winnerIdx]!,
      },
      payload: {
        addressId: shoppers[winnerIdx]!.addressId,
        paymentMethod: "MOCK_UPI",
      },
    });
    assert.equal(replayRes.statusCode, 200);
    const replayBody = JSON.parse(replayRes.body) as { orderId: string; idempotentReplay: boolean };
    assert.equal(replayBody.orderId, winnerBody.orderId);
    assert.equal(replayBody.idempotentReplay, true);
    console.info("[test:concurrency] Idempotency replay verified (200, same orderId)");

    // 4. Tampered HMAC Webhook -> 401
    const webhookPayload = {
      paymentId: winnerBody.paymentId,
      gatewayOrderId: `gw_${winnerBody.orderNumber}`,
      gatewayPaymentId: `pay_${crypto.randomUUID().slice(0, 8)}`,
      status: "SUCCESS" as const,
      amountPaise: winnerBody.totalPaise,
    };

    const badWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: { "x-kart-signature": "tampered_invalid_signature" },
      payload: webhookPayload,
    });
    assert.equal(badWebhook.statusCode, 401);
    console.info("[test:concurrency] Tampered webhook blocked (401 Unauthorized)");

    // 5. Valid Signed Webhook -> CONFIRMED + Duplicate Replay -> idempotent: true
    const sig = computeWebhookSignature(JSON.stringify(webhookPayload));
    const okWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: { "x-kart-signature": sig },
      payload: webhookPayload,
    });
    assert.equal(okWebhook.statusCode, 200);
    const okBody = JSON.parse(okWebhook.body) as { orderStatus: string; idempotent: boolean };
    assert.equal(okBody.orderStatus, "CONFIRMED");
    assert.equal(okBody.idempotent, false);

    const dupWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: { "x-kart-signature": sig },
      payload: webhookPayload,
    });
    assert.equal(dupWebhook.statusCode, 200);
    const dupBody = JSON.parse(dupWebhook.body) as { idempotent: boolean };
    assert.equal(dupBody.idempotent, true);
    console.info("[test:concurrency] Valid HMAC webhook + duplicate webhook idempotency verified");
  } finally {
    // Clean up test orders, users, and restore stock=1 on NTH2A-WHT-256
    for (const orderId of createdOrderIds) {
      await db.delete(orders).where(eq(orders.id, orderId));
    }
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await db
      .update(inventory)
      .set({ availableQty: 1, reservedQty: 0 })
      .where(eq(inventory.variantId, targetVariant.id));

    await app.close();
  }
}

main().catch((err) => {
  console.error("[test:concurrency] FAILED:", err);
  process.exit(1);
});
