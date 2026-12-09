import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { identityDb, inventoryDb, ordersDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { inventory, orderItems, orders, payments, users } from "../../db/schema/index.js";
import { buildServer } from "../../server.js";
import { signAccessJwt } from "../auth/jwks.js";

async function signJwt(userId: string, email: string, role: "CUSTOMER" | "SELLER") {
  return signAccessJwt({ email, role }, userId, crypto.randomUUID(), "15m");
}

describe("wishlist and returns/refunds flow integration", () => {
  let app: FastifyInstance;
  let customerId = "";
  let customerToken = "";
  let sellerToken = "";
  let variantId = "";
  let originalStock = 0;
  let createdOrderId = "";

  beforeAll(async () => {
    app = await buildServer();

    const customer = await identityDb.query.users.findFirst({
      where: eq(users.email, "customer@kart.local"),
    });
    const sellerUser = await identityDb.query.users.findFirst({
      where: eq(users.email, "seller@kart.local"),
    });
    const { productVariants } = await getMongoCollections();
    const variant = await productVariants.findOne({ sku: "IPH16-BLK-128" });

    expect(customer).toBeDefined();
    expect(sellerUser).toBeDefined();
    expect(variant).toBeDefined();

    customerId = customer!.id;
    variantId = variant!._id;
    customerToken = await signJwt(customer!.id, customer!.email, "CUSTOMER");
    sellerToken = await signJwt(sellerUser!.id, sellerUser!.email, "SELLER");

    const inv = await inventoryDb.query.inventory.findFirst({
      where: eq(inventory.variantId, variantId),
    });
    originalStock = inv!.availableQty;
  });

  afterAll(async () => {
    if (createdOrderId) {
      await ordersDb.delete(orders).where(eq(orders.id, createdOrderId));
    }
    await inventoryDb
      .update(inventory)
      .set({ availableQty: originalStock })
      .where(eq(inventory.variantId, variantId));
    await app.close();
  });

  it("toggles wishlist items in MongoDB cleanly", async () => {
    const addRes = await app.inject({
      method: "POST",
      url: "/api/v1/wishlist/toggle",
      headers: { Authorization: `Bearer ${customerToken}` },
      payload: { variantId },
    });
    expect(addRes.statusCode).toBe(200);
    expect(addRes.json<{ wishlisted: boolean }>().wishlisted).toBe(true);

    const listRes = await app.inject({
      method: "GET",
      url: "/api/v1/wishlist",
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json<{ variantIds: string[] }>().variantIds).toContain(variantId);

    const removeRes = await app.inject({
      method: "POST",
      url: "/api/v1/wishlist/toggle",
      headers: { Authorization: `Bearer ${customerToken}` },
      payload: { variantId },
    });
    expect(removeRes.statusCode).toBe(200);
    expect(removeRes.json<{ wishlisted: boolean }>().wishlisted).toBe(false);
  });

  it("transitions DELIVERED -> RETURN_REQUESTED -> REFUNDED and restores inventory", async () => {
    const sellerRow = await identityDb.query.sellers.findFirst();
    const orderNumber = `ODTEST${Date.now().toString().slice(-8)}`;

    const [ord] = await ordersDb
      .insert(orders)
      .values({
        orderNumber,
        userId: customerId,
        addressSnapshot: { fullName: "Test Buyer", pincode: "560001", city: "Bengaluru" },
        subtotalPaise: 7990000,
        discountPaise: 990100,
        deliveryFeePaise: 0,
        totalPaise: 6999900,
        status: "DELIVERED",
        idempotencyKey: `ret-test-${crypto.randomUUID()}`,
      })
      .returning();
    createdOrderId = ord!.id;

    const [item] = await ordersDb
      .insert(orderItems)
      .values({
        orderId: ord!.id,
        variantId,
        sellerId: sellerRow!.id,
        titleSnapshot: "Apple iPhone 16 (Black, 128 GB)",
        attributesSnapshot: { Color: "Black" },
        unitPricePaise: 6999900,
        quantity: 2,
        status: "DELIVERED",
      })
      .returning();

    await ordersDb.insert(payments).values({
      orderId: ord!.id,
      gateway: "MOCK_UPI",
      status: "SUCCESS",
      amountPaise: 6999900,
    });

    const retRes = await app.inject({
      method: "POST",
      url: `/api/v1/orders/${ord!.id}/return`,
      headers: { Authorization: `Bearer ${customerToken}` },
      payload: { reason: "Screen tint issue noticed after unboxing" },
    });
    expect(retRes.statusCode).toBe(200);
    expect(retRes.json<{ order: { status: string } }>().order.status).toBe("RETURN_REQUESTED");

    const refRes = await app.inject({
      method: "POST",
      url: `/api/v1/seller/orders/${item!.id}/refund`,
      headers: { Authorization: `Bearer ${sellerToken}` },
      payload: { action: "APPROVE" },
    });
    expect(refRes.statusCode).toBe(200);
    expect(refRes.json<{ orderStatus: string }>().orderStatus).toBe("REFUNDED");

    const invAfter = await inventoryDb.query.inventory.findFirst({
      where: eq(inventory.variantId, variantId),
    });
    expect(invAfter!.availableQty).toBe(originalStock + 2);
  });
});
