import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { identityDb, inventoryDb, ordersDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { addresses, inventory, orders, users } from "../../db/schema/index.js";
import { valkey } from "../../lib/clients.js";
import { buildServer } from "../../server.js";
import { signAccessJwt } from "../auth/jwks.js";
import { cartRepository } from "../cart/cart.repository.js";
import { computeWebhookSignature } from "../payments/payments.service.js";

async function signTestJwt(
  userId: string,
  email: string,
  role: "CUSTOMER" | "SELLER" = "CUSTOMER"
) {
  return signAccessJwt({ email, role }, userId, crypto.randomUUID(), "15m");
}

describe("checkout concurrency, webhook idempotency & observability integration", () => {
  let app: FastifyInstance;
  const createdUserIds: string[] = [];
  const createdOrderIds: string[] = [];
  let targetVariantId = "";
  let originalAvailable = 0;
  let originalReserved = 0;

  beforeAll(async () => {
    app = await buildServer();

    const { productVariants } = await getMongoCollections();
    const variant = await productVariants.findOne({ sku: "NTH2A-WHT-256" });
    expect(variant).toBeDefined();
    targetVariantId = variant!._id;

    const inv = await inventoryDb.query.inventory.findFirst({
      where: eq(inventory.variantId, targetVariantId),
    });
    expect(inv).toBeDefined();
    originalAvailable = inv!.availableQty;
    originalReserved = inv!.reservedQty;
  });

  afterAll(async () => {
    for (const orderId of createdOrderIds) {
      await ordersDb.delete(orders).where(eq(orders.id, orderId));
    }
    for (const userId of createdUserIds) {
      await valkey.del(`kart:cart:${userId}`);
      await identityDb.delete(users).where(eq(users.id, userId));
    }
    if (targetVariantId) {
      await inventoryDb
        .update(inventory)
        .set({ availableQty: originalAvailable, reservedQty: originalReserved })
        .where(eq(inventory.variantId, targetVariantId));
    }
    await app.close();
  });

  it("exposes /metrics in Prometheus format and preserves x-request-id", async () => {
    const reqId = `vitest-${crypto.randomUUID()}`;
    const healthRes = await app.inject({
      method: "GET",
      url: "/health",
      headers: { "x-request-id": reqId },
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.headers["x-request-id"]).toBe(reqId);

    const metricsRes = await app.inject({ method: "GET", url: "/metrics" });
    expect(metricsRes.statusCode).toBe(200);
    expect(metricsRes.body).toContain("http_request_duration_seconds");
    expect(metricsRes.body).toContain("kart_bullmq_jobs");
  });

  it("allows exactly 1 winner out of 10 parallel checkouts on 1-stock SKU & enforces idempotency", async () => {
    await inventoryDb
      .update(inventory)
      .set({ availableQty: 1, reservedQty: 0 })
      .where(eq(inventory.variantId, targetVariantId));

    const racers: Array<{ userId: string; token: string; addressId: string }> = [];
    for (let i = 0; i < 10; i += 1) {
      const email = `vitest-race-${i}-${Date.now()}@kart.local`;
      const [u] = await identityDb
        .insert(users)
        .values({ email, name: `Vitest Racer ${i}`, role: "CUSTOMER" })
        .returning();
      createdUserIds.push(u!.id);

      const [addr] = await identityDb
        .insert(addresses)
        .values({
          userId: u!.id,
          fullName: `Vitest Racer ${i}`,
          phone: `+91980000001${i}`,
          pincode: "560001",
          line1: "100 Test Road",
          city: "Bengaluru",
          state: "Karnataka",
          addressType: "HOME",
          isDefault: true,
        })
        .returning();

      await cartRepository.insertCartItem(u!.id, targetVariantId, 1);

      const token = await signTestJwt(u!.id, email, "CUSTOMER");
      racers.push({ userId: u!.id, token, addressId: addr!.id });
    }

    const keys = racers.map(() => `vitest-race-${crypto.randomUUID()}`);
    const responses = await Promise.all(
      racers.map((r, idx) =>
        app.inject({
          method: "POST",
          url: "/api/v1/checkout",
          headers: {
            Authorization: `Bearer ${r.token}`,
            "Idempotency-Key": keys[idx]!,
          },
          payload: {
            addressId: r.addressId,
            paymentMethod: "MOCK_UPI",
          },
        })
      )
    );

    const winners = responses.filter((res) => res.statusCode === 201);
    const conflicts = responses.filter((res) => res.statusCode === 409);

    expect(winners).toHaveLength(1);
    expect(conflicts).toHaveLength(9);

    const winIdx = responses.findIndex((res) => res.statusCode === 201);
    const winnerBody = winners[0]!.json<{
      orderId: string;
      paymentId: string;
      orderNumber: string;
      totalPaise: number;
    }>();
    createdOrderIds.push(winnerBody.orderId);

    // Same Idempotency-Key replays cached 200 without re-deducting inventory
    const replay = await app.inject({
      method: "POST",
      url: "/api/v1/checkout",
      headers: {
        Authorization: `Bearer ${racers[winIdx]!.token}`,
        "Idempotency-Key": keys[winIdx]!,
      },
      payload: {
        addressId: racers[winIdx]!.addressId,
        paymentMethod: "MOCK_UPI",
      },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json<{ orderId: string }>().orderId).toBe(winnerBody.orderId);

    // Webhook signature rejection & idempotent replay
    const webhookPayload = JSON.stringify({
      paymentId: winnerBody.paymentId,
      gatewayOrderId: `gw_${winnerBody.orderNumber}`,
      gatewayPaymentId: `gw_vitest_${crypto.randomUUID().slice(0, 8)}`,
      status: "SUCCESS",
      amountPaise: winnerBody.totalPaise,
    });

    const badWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: {
        "Content-Type": "application/json",
        "x-kart-signature": "tampered",
      },
      payload: webhookPayload,
    });
    expect(badWebhook.statusCode).toBe(401);

    const validSig = computeWebhookSignature(webhookPayload);
    const okWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: {
        "Content-Type": "application/json",
        "x-kart-signature": validSig,
      },
      payload: webhookPayload,
    });
    expect(okWebhook.statusCode).toBe(200);

    const dupWebhook = await app.inject({
      method: "POST",
      url: "/api/v1/payments/webhook",
      headers: {
        "Content-Type": "application/json",
        "x-kart-signature": validSig,
      },
      payload: webhookPayload,
    });
    expect(dupWebhook.statusCode).toBe(200);
    expect(dupWebhook.json<{ idempotent: boolean }>().idempotent).toBe(true);
  });

  it("blocks cross-seller SKU modification (IDOR prevention -> 403)", async () => {
    const sellerB = await identityDb.query.users.findFirst({
      where: eq(users.email, "supercomnet@kart.local"),
    });
    const { productVariants } = await getMongoCollections();
    const sellerAVariant = await productVariants.findOne({ sku: "IPH16-BLK-128" });
    expect(sellerB).toBeDefined();
    expect(sellerAVariant).toBeDefined();

    const sellerBToken = await signTestJwt(sellerB!.id, sellerB!.email, "SELLER");
    const res = await app.inject({
      method: "PATCH",
      url: `/api/v1/seller/variants/${sellerAVariant!._id}`,
      headers: { Authorization: `Bearer ${sellerBToken}` },
      payload: { sellingPricePaise: 100 },
    });

    expect(res.statusCode).toBe(403);
  });
});
